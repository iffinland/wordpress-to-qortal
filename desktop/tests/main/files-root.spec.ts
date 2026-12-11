import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allowedUserPath } from '../../src/main/ipc.js';
import { defaultFilesRoot, effectiveFilesRoot, filesRootConfirmed, validateFilesRoot } from '../../src/main/paths.js';

vi.mock('electron', () => ({
  app: { getPath: () => '/home/user/Documents', getAppPath: () => '/opt/qms/resources/app.asar' },
  BrowserWindow: class {},
  ipcMain: { handle: vi.fn() },
  shell: {},
  dialog: {}
}));


describe('project files folder', () => {
  let work: string | null = null;
  afterEach(async () => {
    delete process.env.QMS_FILES_ROOT;
    if (work) await rm(work, { recursive: true, force: true });
    work = null;
  });

  it('suggests Documents/Qortal Migration Studio until the user chooses', () => {
    const config = { schema: 'qms-desktop-config@1' as const, dataRoot: '/data', updatedAt: '' };
    expect(defaultFilesRoot()).toBe(path.join('/home/user/Documents', 'Qortal Migration Studio'));
    expect(effectiveFilesRoot(config)).toBe(path.join('/home/user/Documents', 'Qortal Migration Studio'));
    expect(filesRootConfirmed(config)).toBe(false);
    expect(effectiveFilesRoot({ ...config, filesRoot: '/home/user/Sites', filesRootConfirmed: true })).toBe('/home/user/Sites');
    expect(filesRootConfirmed({ ...config, filesRootConfirmed: true })).toBe(true);
  });

  it('uses QMS_FILES_ROOT as a confirmed preset', () => {
    const preset = path.resolve(os.tmpdir(), 'qms-files');
    process.env.QMS_FILES_ROOT = preset;
    const config = { schema: 'qms-desktop-config@1' as const, dataRoot: '/data', filesRoot: '/home/user/Sites', updatedAt: '' };
    expect(effectiveFilesRoot(config)).toBe(preset);
    expect(filesRootConfirmed(config)).toBe(true);
    process.env.QMS_FILES_ROOT = 'relative';
    expect(effectiveFilesRoot(config)).toBe('/home/user/Sites');
  });

  it('creates the chosen folder and refuses system folders', async () => {
    work = await realpath(await mkdtemp(path.join(os.tmpdir(), 'qms-files-root-')));
    const target = path.join(work, 'My sites');
    expect(await validateFilesRoot(target)).toBe(await realpath(target));
    const systemFolder = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'qms') : '/usr/share/qms';
    await expect(validateFilesRoot(systemFolder)).rejects.toMatchObject({ code: 'FILES_ROOT_INVALID' });
    await expect(validateFilesRoot('')).rejects.toMatchObject({ code: 'FILES_ROOT_INVALID' });
  });

  it('opens or reveals only paths inside the workspace or the project files folder', async () => {
    work = await realpath(await mkdtemp(path.join(os.tmpdir(), 'qms-allowed-')));
    const data = path.join(work, 'data');
    const files = path.join(work, 'files');
    await mkdir(path.join(files, 'Site'), { recursive: true });
    await mkdir(data, { recursive: true });
    const zip = path.join(files, 'Site', 'h-publisher.zip');
    await writeFile(zip, 'zip');
    await writeFile(path.join(work, 'outside.txt'), 'x');
    // Windows needs extra rights for file symlinks; there the link case is skipped.
    const linked = await symlink(path.join(work, 'outside.txt'), path.join(files, 'link.txt')).then(() => true, () => false);
    expect(await allowedUserPath(zip, [data, files])).toBe(zip);
    await expect(allowedUserPath(path.join(work, 'outside.txt'), [data, files])).rejects.toMatchObject({ code: 'PATH_NOT_ALLOWED' });
    if (linked) await expect(allowedUserPath(path.join(files, 'link.txt'), [data, files])).rejects.toMatchObject({ code: 'PATH_NOT_ALLOWED' });
    await expect(allowedUserPath(path.join(files, 'missing.zip'), [data, files])).rejects.toMatchObject({ code: 'PATH_NOT_ALLOWED' });
    await expect(allowedUserPath(zip, [data, path.join(work, 'gone')])).rejects.toMatchObject({ code: 'PATH_NOT_ALLOWED' });
  });
});
