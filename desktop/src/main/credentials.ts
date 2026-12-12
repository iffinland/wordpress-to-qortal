import { execFile, spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const SERVICE = 'org.iffinland.qortal-migration-studio';

interface SecretRecord {
  auth: Record<string, unknown>;
  updatedAt: string;
}

/** Encrypts credential files: Electron safeStorage on Windows (DPAPI), MacKeychainStorage on macOS. */
export interface SafeStorageLike {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(plainText: string): Promise<Buffer>;
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export interface CredentialStoreOptions {
  platform?: NodeJS.Platform;
  /** Used on Windows and macOS. */
  safeStorage?: SafeStorageLike | null;
  /** Folder for encrypted credential files on Windows and macOS. */
  directory?: string | null;
}

const PROJECT_FILE_ID = /^prj_[a-z0-9][a-z0-9-]{3,47}$/;

export class CredentialStore {
  private memory = new Map<string, SecretRecord>();
  private keyringAvailable = false;
  private backend = 'session-memory';
  private initialized = false;
  private encryptedFiles = false;
  private readonly platform: NodeJS.Platform;
  private readonly safeStorage: SafeStorageLike | null;
  private readonly directory: string | null;

  constructor(options: CredentialStoreOptions = {}) {
    this.platform = options.platform ?? process.platform;
    this.safeStorage = options.safeStorage ?? null;
    this.directory = options.directory ?? null;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    if (this.platform === 'win32' || this.platform === 'darwin') {
      // No secret-tool here. Windows encrypts with DPAPI for the signed-in user,
      // macOS with a key in the Keychain; without it, credentials stay in memory.
      try {
        if (this.safeStorage && this.directory && await this.safeStorage.isAsyncEncryptionAvailable()) {
          this.keyringAvailable = true;
          this.backend = this.platform === 'win32' ? 'windows-dpapi' : 'macos-keychain';
          this.encryptedFiles = true;
          return;
        }
      } catch {
        // fall through to session memory
      }
      this.keyringAvailable = false;
      this.backend = 'session-memory';
      return;
    }
    try {
      try {
        await execFileAsync('secret-tool', ['lookup', 'service', SERVICE, 'account', '__qms_readiness_probe__'], { timeout: 3000 });
      } catch (error) {
        const value = error as { code?: number; stderr?: string };
        // A working service returns 1 with no message when no matching secret exists.
        if (value.code !== 1 || String(value.stderr ?? '').trim()) throw error;
      }
      this.keyringAvailable = true;
      this.backend = 'libsecret';
    } catch {
      this.keyringAvailable = false;
      this.backend = 'session-memory';
    }
  }

  status(): { available: boolean; backend: string; persistentCredentials: boolean; sessionOnly: boolean; count: number } {
    return {
      available: this.keyringAvailable,
      backend: this.backend,
      persistentCredentials: this.keyringAvailable,
      sessionOnly: !this.keyringAvailable,
      count: this.memory.size
    };
  }

  async store(projectId: string, auth: Record<string, unknown>, remember: boolean): Promise<void> {
    await this.initialize();
    const record: SecretRecord = { auth, updatedAt: new Date().toISOString() };
    this.memory.set(projectId, record);
    if (!this.keyringAvailable) return;
    if (this.encryptedFiles) {
      if (!remember) await this.removeEncrypted(projectId);
      else await this.writeEncrypted(projectId, JSON.stringify(record));
      return;
    }
    if (!remember) {
      await this.secretTool(['clear', 'service', SERVICE, 'account', projectId]).catch(() => {});
      return;
    }
    await this.secretTool(['store', '--label', 'Qortal Migration Studio WordPress credentials', 'service', SERVICE, 'account', projectId], JSON.stringify(record));
  }

  async get(projectId: string): Promise<Record<string, unknown> | null> {
    await this.initialize();
    const inMemory = this.memory.get(projectId);
    if (inMemory) return inMemory.auth;
    if (!this.keyringAvailable) return null;
    try {
      const raw = this.encryptedFiles
        ? await this.readEncrypted(projectId)
        : await this.secretTool(['lookup', 'service', SERVICE, 'account', projectId]);
      const parsed = JSON.parse(raw) as SecretRecord;
      if (parsed && typeof parsed === 'object' && parsed.auth && typeof parsed.auth === 'object') {
        this.memory.set(projectId, parsed);
        return parsed.auth;
      }
    } catch {
      return null;
    }
    return null;
  }

  async forget(projectId: string): Promise<void> {
    this.memory.delete(projectId);
    if (!this.keyringAvailable) return;
    if (this.encryptedFiles) {
      await this.removeEncrypted(projectId);
      return;
    }
    await this.secretTool(['clear', 'service', SERVICE, 'account', projectId]).catch(() => {});
  }

  clearAll(): void {
    this.memory.clear();
  }

  private encryptedFile(projectId: string): string {
    if (!this.directory || !PROJECT_FILE_ID.test(projectId)) throw new Error('Invalid project id for credential storage.');
    return path.join(this.directory, projectId + '.bin');
  }

  private async writeEncrypted(projectId: string, plainText: string): Promise<void> {
    const file = this.encryptedFile(projectId);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = file + '.tmp';
    await writeFile(temporary, await this.safeStorage!.encryptStringAsync(plainText), { mode: 0o600 });
    await rename(temporary, file);
  }

  private async readEncrypted(projectId: string): Promise<string> {
    const { result, shouldReEncrypt } = await this.safeStorage!.decryptStringAsync(await readFile(this.encryptedFile(projectId)));
    // A rotated key: store the secret again under the current key.
    if (shouldReEncrypt) await this.writeEncrypted(projectId, result).catch(() => {});
    return result;
  }

  private async removeEncrypted(projectId: string): Promise<void> {
    await rm(this.encryptedFile(projectId), { force: true }).catch(() => {});
  }

  private secretTool(args: string[], input?: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn('secret-tool', args, { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => { stdout += String(chunk); });
      child.stderr.on('data', (chunk) => { stderr += String(chunk); });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Password storage did not respond. Continue without remembering the password.'));
      }, 10000);
      child.on('error', (error) => { clearTimeout(timer); reject(error); });
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(stdout.trim());
        else reject(new Error('secret-tool failed: ' + stderr.trim()));
      });
      if (input !== undefined) child.stdin.end(input);
      else child.stdin.end();
    });
  }
}

