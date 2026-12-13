import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getAppPath: () => '/opt/qms/resources/app.asar' }, BrowserWindow: class {}, session: {}, shell: {} }));
import { isRendererFile, permissionAllowed } from '../../src/main/window.js';

describe('trusted renderer file URLs', () => {
  it('trusts the packaged renderer on Linux and nothing outside it', () => {
    const app = '/opt/qms/resources/app.asar';
    expect(isRendererFile('file:///opt/qms/resources/app.asar/dist/index.html', app, 'linux')).toBe(true);
    expect(isRendererFile('file:///opt/qms/resources/app.asar/dist/assets/a%20b.js', app, 'linux')).toBe(true);
    expect(isRendererFile('file:///opt/qms/resources/app.asar/main.cjs', app, 'linux')).toBe(false);
    expect(isRendererFile('file:///opt/qms/resources/app.asar/dist/../../evil.html', app, 'linux')).toBe(false);
    expect(isRendererFile('file:///tmp/evil/index.html', app, 'linux')).toBe(false);
    expect(isRendererFile('https://example.com/dist/index.html', app, 'linux')).toBe(false);
  });

  it('trusts the packaged renderer on Windows (installed and portable), case-insensitively', () => {
    const installed = 'C:\\Users\\Mari\\AppData\\Local\\Programs\\qortal-migration-studio\\resources\\app.asar';
    expect(isRendererFile('file:///C:/Users/Mari/AppData/Local/Programs/qortal-migration-studio/resources/app.asar/dist/index.html', installed, 'win32')).toBe(true);
    expect(isRendererFile('file:///c:/users/mari/appdata/local/programs/qortal-migration-studio/resources/app.asar/dist/index.html', installed, 'win32')).toBe(true);
    const portable = 'D:\\Tools\\QMS beta\\resources\\app.asar';
    expect(isRendererFile('file:///D:/Tools/QMS%20beta/resources/app.asar/dist/index.html', portable, 'win32')).toBe(true);
    expect(isRendererFile('file:///D:/Tools/QMS%20beta/resources/app.asar/main.cjs', portable, 'win32')).toBe(false);
    expect(isRendererFile('file:///C:/Users/Mari/Downloads/index.html', portable, 'win32')).toBe(false);
    expect(isRendererFile('file://server/share/resources/app.asar/dist/index.html', '\\\\server\\share\\resources\\app.asar', 'win32')).toBe(false);
  });
});

describe('browser permissions', () => {
  it('allows only writing text to the clipboard, for the Copy buttons', () => {
    expect(permissionAllowed('clipboard-sanitized-write')).toBe(true);
    for (const permission of ['clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'unknown']) {
      expect(permissionAllowed(permission)).toBe(false);
    }
  });
});
