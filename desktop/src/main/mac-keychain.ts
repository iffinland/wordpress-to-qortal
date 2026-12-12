import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import type { SafeStorageLike } from './credentials.js';

/**
 * Encrypts remembered credentials on macOS with a random key kept in the
 * user's Keychain.
 *
 * Electron safeStorage is not used here: its Keychain item is bound to the
 * app's code signature. This app has no Apple certificate, so every version has
 * another signature and macOS would ask for the Keychain password after each
 * update. The key is stored through the system's own `security` tool instead.
 * It is passed on stdin, never as a command argument, and is created only when
 * the user first asks to remember a password.
 */
const SECURITY = '/usr/bin/security';
const NOT_FOUND = 44;

export type RunSecurity = (args: string[], input?: string) => Promise<{ code: number | null; stdout: string }>;

const runSecurity: RunSecurity = (args, input) => new Promise((resolve, reject) => {
  const child = spawn(SECURITY, args, { stdio: ['pipe', 'pipe', 'ignore'] });
  let stdout = '';
  // A locked Keychain shows a system password prompt; leave time to answer it.
  const timer = setTimeout(() => {
    child.kill('SIGKILL');
    reject(new Error('The macOS Keychain did not respond. Continue without remembering the password.'));
  }, 60_000);
  child.stdout.on('data', (chunk) => { stdout += String(chunk); });
  child.on('error', (error) => { clearTimeout(timer); reject(error); });
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout }); });
  child.stdin.on('error', () => {});
  child.stdin.end(input ?? '');
});

export class MacKeychainStorage implements SafeStorageLike {
  private key: Promise<Buffer> | null = null;

  constructor(
    private readonly service = 'org.iffinland.qortal-migration-studio',
    private readonly run: RunSecurity = runSecurity,
    private readonly account = 'credential-key'
  ) {}

  /** Only checks that a default Keychain exists; reads nothing and never prompts. */
  async isAsyncEncryptionAvailable(): Promise<boolean> {
    const { code, stdout } = await this.run(['default-keychain']);
    return code === 0 && stdout.trim() !== '';
  }

  async encryptStringAsync(plainText: string): Promise<Buffer> {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', await this.getKey(true), iv);
    const body = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), body]);
  }

  async decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }> {
    if (encrypted[0] !== 1 || encrypted.length < 29) throw new Error('Unknown credential file format.');
    const decipher = createDecipheriv('aes-256-gcm', await this.getKey(false), encrypted.subarray(1, 13));
    decipher.setAuthTag(encrypted.subarray(13, 29));
    const result = Buffer.concat([decipher.update(encrypted.subarray(29)), decipher.final()]).toString('utf8');
    return { result, shouldReEncrypt: false };
  }

  private getKey(create: boolean): Promise<Buffer> {
    if (!this.key) {
      this.key = this.loadKey(create);
      this.key.catch(() => { this.key = null; });
    }
    return this.key;
  }

  private async loadKey(create: boolean): Promise<Buffer> {
    const existing = await this.lookup();
    if (existing) return existing;
    if (!create) throw new Error('The credential key is not in the Keychain.');
    const key = randomBytes(32);
    await this.run(['-i'], 'add-generic-password -a ' + this.account + ' -s ' + this.service + ' -w ' + key.toString('base64') + '\n');
    // `security -i` does not report a failed command; read the key back.
    const stored = await this.lookup();
    if (!stored?.equals(key)) throw new Error('The password could not be saved in the macOS Keychain.');
    return key;
  }

  private async lookup(): Promise<Buffer | null> {
    const { code, stdout } = await this.run(['find-generic-password', '-a', this.account, '-s', this.service, '-w']);
    if (code === NOT_FOUND) return null;
    const key = Buffer.from(stdout.trim(), 'base64');
    if (code !== 0 || key.length !== 32) throw new Error('The macOS Keychain refused access to the credential key.');
    return key;
  }
}
