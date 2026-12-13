import { BrowserWindow, app, session, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV_SERVER = process.env.QMS_DEV_SERVER ?? null;

function contentSecurityPolicy(): string {
  const connect = DEV_SERVER ? "connect-src 'self' " + DEV_SERVER + ' ws://127.0.0.1:5173;' : "connect-src 'none';";
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "object-src 'none'",
    "media-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "child-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
    connect
  ].join('; ');
}

/** The app needs no browser permission except writing text to the clipboard (its Copy buttons). */
export function permissionAllowed(permission: string): boolean {
  return permission === 'clipboard-sanitized-write';
}

export function installSessionPolicy(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => callback(permissionAllowed(permission)));
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => permissionAllowed(permission));
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [contentSecurityPolicy()],
        'X-Content-Type-Options': ['nosniff']
      }
    });
  });
}

/**
 * Whether a file: URL points inside the packaged renderer folder. Uses the
 * platform's own path rules: on Windows a file URL is file:///C:/..., which is
 * not a POSIX path, and drive letters and folder names compare case-insensitively.
 */
export function isRendererFile(target: string, appPath: string, platform: NodeJS.Platform = process.platform): boolean {
  try {
    const url = new URL(target);
    if (url.protocol !== 'file:' || url.host !== '') return false;
    const windows = platform === 'win32';
    const paths = windows ? path.win32 : path.posix;
    const candidate = paths.resolve(fileURLToPath(url, { windows }));
    const allowed = paths.resolve(appPath, 'dist');
    const relative = windows
      ? paths.relative(allowed.toLowerCase(), candidate.toLowerCase())
      : paths.relative(allowed, candidate);
    return relative === '' || (!relative.startsWith('..') && !paths.isAbsolute(relative));
  } catch {
    return false;
  }
}

/** Only the packaged renderer directory or the explicit dev server is trusted. */
export function isTrustedNavigation(target: string): boolean {
  if (DEV_SERVER) {
    try {
      return new URL(target).origin === new URL(DEV_SERVER).origin;
    } catch {
      return false;
    }
  }
  return isRendererFile(target, app.getAppPath());
}

export function createMainWindow({ show = true }: { show?: boolean } = {}): BrowserWindow {
  const window = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 720,
    minHeight: 560,
    show,
    title: 'Qortal Migration Studio',
    backgroundColor: '#0b1620',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedNavigation(url)) event.preventDefault();
  });
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_webContents, permission, callback) => callback(permissionAllowed(permission)));

  if (DEV_SERVER) {
    void window.loadURL(DEV_SERVER);
  } else {
    void window.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }
  return window;
}

export function trustedRendererUrl(url: string): boolean {
  if (!url) return false;
  return isTrustedNavigation(url);
}

