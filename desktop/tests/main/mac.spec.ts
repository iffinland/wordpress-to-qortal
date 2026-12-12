import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CredentialStore } from '../../src/main/credentials.js';
import { MacKeychainStorage, type RunSecurity } from '../../src/main/mac-keychain.js';
import { macMenuTemplate } from '../../src/main/mac-menu.js';
import { defaultDataRoot, isInsideFolder, systemRoots } from '../../src/main/paths.js';
import { updatePlatform } from '../../src/main/updates.js';

vi.mock('electron', () => ({ Menu: {}, app: { getPath: () => '/Users/u/Documents', getAppPath: () => '/Applications/QMS.app/Contents/Resources/app.asar' } }));

const root = path.resolve(__dirname, '../..');

/** Stand-in for /usr/bin/security with one Keychain. */
function fakeSecurity({ deny = false } = {}) {
  const calls: string[][] = [];
  const items = new Map<string, string>();
  const run: RunSecurity = async (args, input) => {
    calls.push(args);
    if (args[0] === 'default-keychain') return { code: 0, stdout: '    "/Users/u/Library/Keychains/login.keychain-db"\n' };
    if (args[0] === 'find-generic-password') {
      if (deny) return { code: 128, stdout: '' };
      const value = items.get(args[4]);
      return value ? { code: 0, stdout: value + '\n' } : { code: 44, stdout: '' };
    }
    const match = /^add-generic-password -a (\S+) -s (\S+) -w (\S+)\n$/.exec(input ?? '');
    if (match) items.set(match[2], match[3]);
    return { code: 0, stdout: '' };
  };
  return { run, calls, items };
}

describe('macOS credential storage', () => {
  let dir: string | null = null;
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); dir = null; });
  const auth = { mode: 'application_password', username: 'u', appPassword: 'secret-pass' };

  it('remembers passwords encrypted with a Keychain key and reads them after a restart', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'qms-mac-cred-'));
    const keychain = fakeSecurity();
    const open = () => new CredentialStore({ platform: 'darwin', safeStorage: new MacKeychainStorage('test', keychain.run), directory: dir });
    const store = open();
    await store.initialize();
    expect(store.status()).toMatchObject({ available: true, backend: 'macos-keychain' });
    // Starting the app reads nothing from the Keychain, so it can never prompt.
    expect(keychain.calls).toEqual([['default-keychain']]);
    await store.store('prj_test', auth, true);
    expect((await readFile(path.join(dir, 'prj_test.bin'))).toString('latin1')).not.toContain('secret-pass');
    expect(await open().get('prj_test')).toMatchObject(auth);
    const key = [...keychain.items.values()][0];
    expect(Buffer.from(key, 'base64')).toHaveLength(32);
    expect(JSON.stringify(keychain.calls)).not.toContain(key);
  });

  it('a refused Keychain loses nothing: the password stays for this session and the file is not overwritten', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'qms-mac-cred-'));
    const store = new CredentialStore({ platform: 'darwin', safeStorage: new MacKeychainStorage('test', fakeSecurity({ deny: true }).run), directory: dir });
    await expect(store.store('prj_test', auth, true)).rejects.toThrow(/Keychain refused/);
    expect(await store.get('prj_test')).toMatchObject(auth);
  });

  it.runIf(process.platform === 'darwin' && process.env.CI)('works with the real macOS Keychain', async () => {
    const service = 'org.iffinland.qms-test-' + process.pid;
    try {
      expect(await new MacKeychainStorage(service).isAsyncEncryptionAvailable()).toBe(true);
      const encrypted = await new MacKeychainStorage(service).encryptStringAsync('Õ secret');
      expect((await new MacKeychainStorage(service).decryptStringAsync(encrypted)).result).toBe('Õ secret');
    } finally {
      spawnSync('/usr/bin/security', ['delete-generic-password', '-s', service]);
    }
  });
});

describe('macOS paths, menu, updates and packaging', () => {
  it('keeps internal data in Application Support', () => {
    const expected = path.posix.join(os.homedir(), 'Library/Application Support/qortal-migration-studio');
    expect(defaultDataRoot('darwin', {})).toBe(expected);
  });

  it('refuses system folders and accepts the home folder', () => {
    const refused = (target: string) => systemRoots('darwin').some((entry) => isInsideFolder(entry, target, 'darwin'));
    expect(refused('/applications/Qortal')).toBe(true);
    expect(refused('/System/Library')).toBe(true);
    expect(refused('/Users/u/Library/Application Support/qortal-migration-studio')).toBe(false);
    expect(refused('/private/var/folders/ab/T/x')).toBe(false);
  });

  it('has an Edit menu, which copy and paste need on macOS', () => {
    expect(macMenuTemplate([{ label: 'WordPress sign-in' }]).map((item) => item.role ?? item.label)).toEqual(['appMenu', 'editMenu', 'WordPress sign-in', 'windowMenu']);
  });

  it('asks the registry for mac-arm64', () => {
    expect(updatePlatform('darwin')).toBe('mac-arm64');
  });

  it('builds an ad-hoc signed DMG and ZIP for Apple Silicon', async () => {
    const builder = await readFile(path.join(root, 'electron-builder.yml'), 'utf8');
    expect(builder).toContain('target: dmg');
    expect(builder).toContain('qortal-migration-studio-${version}-mac-arm64.${ext}');
    expect(builder).toMatch(/identity: "-"\r?\n\s+hardenedRuntime: false/);
  });
});
