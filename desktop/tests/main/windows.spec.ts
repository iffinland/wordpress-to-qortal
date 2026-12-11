import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CredentialStore, type SafeStorageLike } from '../../src/main/credentials.js';
import { defaultDataRoot, isFilesystemRoot, isInsideFolder, systemRoots } from '../../src/main/paths.js';
import { updatePlatform } from '../../src/main/updates.js';
import { parseRegistryDocument, pickArtifact } from '../../../lib/update/registry.js';
import { registryFixture } from '../../../test/update/support/registry-fixture.js';

vi.mock('electron', () => ({ app: { getPath: () => '/home/user/Documents', getAppPath: () => '/opt/qms/resources/app.asar' } }));

const root = path.resolve(__dirname, '../..');

/** Reversible stand-in for DPAPI: never stores the plain text. */
function fakeSafeStorage(available = true, shouldReEncrypt = false): SafeStorageLike & { writes: number } {
  const fake = {
    writes: 0,
    isAsyncEncryptionAvailable: async () => available,
    encryptStringAsync: async (text: string) => {
      fake.writes += 1;
      return Buffer.from('enc:' + Buffer.from(text, 'utf8').toString('base64'));
    },
    decryptStringAsync: async (data: Buffer) => ({
      result: Buffer.from(data.toString('utf8').slice(4), 'base64').toString('utf8'),
      shouldReEncrypt
    })
  };
  return fake;
}

describe('Windows credential storage', () => {
  let dir: string | null = null;
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); dir = null; });

  it('remembers credentials encrypted with safeStorage and never as plain text', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'qms-win-cred-'));
    const store = new CredentialStore({ platform: 'win32', safeStorage: fakeSafeStorage(), directory: dir });
    await store.initialize();
    expect(store.status()).toMatchObject({ available: true, backend: 'windows-dpapi', persistentCredentials: true });
    await store.store('prj_test', { mode: 'application_password', username: 'u', appPassword: 'secret-pass' }, true);
    const raw = await readFile(path.join(dir, 'prj_test.bin'), 'utf8');
    expect(raw).not.toContain('secret-pass');

    const reopened = new CredentialStore({ platform: 'win32', safeStorage: fakeSafeStorage(), directory: dir });
    expect(await reopened.get('prj_test')).toMatchObject({ username: 'u', appPassword: 'secret-pass' });
    await reopened.forget('prj_test');
    expect(await readdir(dir)).toEqual([]);
  });

  it('stores the secret again when safeStorage reports a rotated key', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'qms-win-cred-'));
    await new CredentialStore({ platform: 'win32', safeStorage: fakeSafeStorage(), directory: dir })
      .store('prj_test', { mode: 'application_password', username: 'u', appPassword: 'secret-pass' }, true);
    const rotated = fakeSafeStorage(true, true);
    const reopened = new CredentialStore({ platform: 'win32', safeStorage: rotated, directory: dir });
    expect(await reopened.get('prj_test')).toMatchObject({ appPassword: 'secret-pass' });
    expect(rotated.writes).toBe(1);
    expect(await readFile(path.join(dir, 'prj_test.bin'), 'utf8')).not.toContain('secret-pass');
  });

  it('does not persist when remember is off, and stays session-only without encryption', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'qms-win-cred-'));
    const store = new CredentialStore({ platform: 'win32', safeStorage: fakeSafeStorage(), directory: dir });
    await store.store('prj_test', { mode: 'session', username: 'u', password: 'p' }, false);
    expect(await readdir(dir)).toEqual([]);

    const noEncryption = new CredentialStore({ platform: 'win32', safeStorage: fakeSafeStorage(false), directory: dir });
    await noEncryption.store('prj_test', { mode: 'session', username: 'u', password: 'p' }, true);
    expect(noEncryption.status()).toMatchObject({ available: false, backend: 'session-memory', sessionOnly: true });
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuses a project id that could leave the credential folder', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'qms-win-cred-'));
    const store = new CredentialStore({ platform: 'win32', safeStorage: fakeSafeStorage(), directory: dir });
    await expect(store.store('../evil', { mode: 'none' }, true)).rejects.toThrow('Invalid project id');
  });
});

describe('Windows paths', () => {
  it('keeps internal data in Local AppData', () => {
    expect(defaultDataRoot('win32', { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' })).toBe('C:\\Users\\u\\AppData\\Local\\qortal-migration-studio');
  });

  it('refuses Windows system folders and drive roots, case-insensitively', () => {
    const roots = systemRoots('win32', { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramData: 'C:\\ProgramData' });
    expect(roots).toContain('C:\\Windows');
    expect(roots.some((entry) => isInsideFolder(entry, 'c:\\windows\\System32\\qms', 'win32'))).toBe(true);
    expect(roots.some((entry) => isInsideFolder(entry, 'C:\\Users\\u\\Documents\\Qortal Migration Studio', 'win32'))).toBe(false);
    expect(isInsideFolder('C:\\Program Files', 'C:\\Program Files Extra\\x', 'win32')).toBe(false);
    expect(isFilesystemRoot('C:\\', 'win32')).toBe(true);
    expect(isFilesystemRoot('D:\\Sites', 'win32')).toBe(false);
    expect(isFilesystemRoot('/', 'linux')).toBe(true);
    expect(systemRoots('linux')).toContain('/usr');
  });
});

describe('Windows updates and packaging', () => {
  it('checks the win-x64 artifact on Windows and linux-x64 elsewhere', () => {
    expect(updatePlatform('win32')).toBe('win-x64');
    expect(updatePlatform('linux')).toBe('linux-x64');
  });

  it('a registry with a win-x64 ZIP stays valid for the current registry clients', () => {
    const doc = registryFixture();
    const desktop = doc.components.desktop as unknown as { artifacts: Record<string, unknown>[]; supportedPlatforms: string[] };
    desktop.artifacts.push({
      platform: 'win-x64',
      format: 'zip',
      name: 'qortal-migration-studio-0.8.0-alpha.1-win-x64.zip',
      bytes: 123456789,
      sha256: 'a'.repeat(64),
      url: 'https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-alpha.1/qortal-migration-studio-0.8.0-alpha.1-win-x64.zip'
    });
    desktop.supportedPlatforms.push('win-x64');
    const parsed = parseRegistryDocument(JSON.stringify(doc));
    expect(parsed.ok, JSON.stringify(parsed.errors)).toBe(true);
    expect(pickArtifact(parsed.registry!.components.desktop, 'win-x64')?.format).toBe('zip');
    expect(pickArtifact(parsed.registry!.components.desktop, 'linux-x64')?.format).toBe('deb');
  });

  it('builds an NSIS setup and a portable ZIP for Windows x64, unsigned on purpose', async () => {
    const builder = await readFile(path.join(root, 'electron-builder.yml'), 'utf8');
    expect(builder).toContain('target: nsis');
    expect(builder).toContain('target: zip');
    expect(builder).toContain('qortal-migration-studio-${version}-setup-x64.${ext}');
    expect(builder).toContain('qortal-migration-studio-${version}-win-x64.${ext}');
    expect(builder).toContain('deleteAppDataOnUninstall: false');
    expect(builder).not.toMatch(/certificateFile|certificateSubjectName/);
    const afterPack = await readFile(path.join(root, 'scripts/after-pack.cjs'), 'utf8');
    expect(afterPack).toContain("electronPlatformName === 'win32'");
    const prepare = await readFile(path.join(root, 'scripts/prepare-engine.mjs'), 'utf8');
    expect(prepare).toContain("shell: process.platform === 'win32'");
  });
});
