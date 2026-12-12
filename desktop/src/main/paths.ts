import { app } from 'electron';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface DesktopConfig {
  schema: 'qms-desktop-config@1';
  dataRoot: string;
  /** Visible folder for the files the user needs (publication packages, support files). */
  filesRoot?: string;
  /** True once the user has accepted or chosen the project files folder. */
  filesRootConfirmed?: boolean;
  updateNodeUrl?: string;
  /** Preferred Qortal/Qortium read-only nodes, user-editable. */
  qortalNodes?: string[];
  /** Currently selected node for publication verification. */
  qortalNodeUrl?: string;
  updatedAt: string;
}

export function defaultDataRoot(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  if (platform === 'win32') {
    // Internal project data (media, handoffs, history) is large and per
    // machine: Local AppData, not the roaming profile.
    const local = env.LOCALAPPDATA?.trim();
    const base = local && path.win32.isAbsolute(local) ? local : path.win32.join(os.homedir(), 'AppData', 'Local');
    return path.win32.join(base, 'qortal-migration-studio');
  }
  if (platform === 'darwin') return path.posix.join(os.homedir(), 'Library', 'Application Support', 'qortal-migration-studio');
  const xdg = process.env.XDG_DATA_HOME?.trim();
  const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'qortal-migration-studio');
}

export const FILES_FOLDER_NAME = 'Qortal Migration Studio';

/** QMS_FILES_ROOT (absolute) presets the project files folder, e.g. for tests or portable use. */
export function filesRootOverride(): string | null {
  const value = process.env.QMS_FILES_ROOT?.trim();
  return value && path.isAbsolute(value) ? path.resolve(value) : null;
}

/** The suggested project files folder: Documents/Qortal Migration Studio. */
export function defaultFilesRoot(): string {
  const override = filesRootOverride();
  if (override) return override;
  let documents: string;
  try {
    documents = app.getPath('documents');
  } catch {
    documents = path.join(os.homedir(), 'Documents');
  }
  return path.join(documents, FILES_FOLDER_NAME);
}

/** The project files folder in use: the user's choice, else the suggestion. */
export function effectiveFilesRoot(config: DesktopConfig): string {
  return filesRootOverride() ?? config.filesRoot ?? defaultFilesRoot();
}

export function filesRootConfirmed(config: DesktopConfig): boolean {
  return Boolean(filesRootOverride()) || config.filesRootConfirmed === true;
}

export function configFile(): string {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

export function exportsDir(dataRoot: string): string {
  return path.join(dataRoot, 'exports');
}

const LINUX_SYSTEM_ROOTS = ['/usr', '/etc', '/opt', '/var', '/boot', '/proc', '/sys', '/dev', '/bin', '/sbin', '/lib'];

// Without /private/var: the user's own temporary folder is in /private/var/folders.
const MAC_SYSTEM_ROOTS = ['/System', '/Library', '/Applications', '/usr', '/etc', '/private/etc', '/opt', '/bin', '/sbin', '/dev', '/cores', '/private/var/db', '/private/var/root'];

/** System folders a workspace or project files folder must never be in. */
export function systemRoots(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string[] {
  if (platform === 'darwin') return MAC_SYSTEM_ROOTS;
  if (platform !== 'win32') return LINUX_SYSTEM_ROOTS;
  const drive = (env.SystemDrive?.trim() || 'C:') + '\\';
  const roots = [
    env.SystemRoot || env.windir || path.win32.join(drive, 'Windows'),
    env.ProgramFiles || path.win32.join(drive, 'Program Files'),
    env['ProgramFiles(x86)'] || path.win32.join(drive, 'Program Files (x86)'),
    env.ProgramData || path.win32.join(drive, 'ProgramData')
  ];
  return [...new Set(roots.filter(Boolean).map((root) => path.win32.resolve(root)))];
}

/** True when candidate is root or inside it; case-insensitive on Windows and macOS. */
export function isInsideFolder(root: string, candidate: string, platform: NodeJS.Platform = process.platform): boolean {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const fold = (value: string) => platform === 'win32' || platform === 'darwin' ? api.resolve(value).toLowerCase() : api.resolve(value);
  const base = fold(root);
  const target = fold(candidate);
  return target === base || target.startsWith(base.endsWith(api.sep) ? base : base + api.sep);
}

/** A drive or filesystem root (/, C:\\) is never a valid folder choice. */
export function isFilesystemRoot(candidate: string, platform: NodeJS.Platform = process.platform): boolean {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const resolved = api.resolve(candidate);
  return api.parse(resolved).root.toLowerCase() === resolved.toLowerCase();
}

async function validateUserFolder(candidate: string, label: string, code: string): Promise<string> {
  const invalid = (message: string) => Object.assign(new Error(label + ' ' + message), { code });
  if (typeof candidate !== 'string' || candidate.trim() === '') throw invalid('is required.');
  if (candidate.includes('\u0000')) throw invalid('contains invalid characters.');
  const resolved = path.resolve(candidate.trim());
  if (!path.isAbsolute(resolved) || isFilesystemRoot(resolved)) throw invalid('must be an absolute directory.');
  const installRoot = path.resolve(app.getAppPath());
  if (isInsideFolder(installRoot, resolved)) {
    throw invalid('cannot be inside the application installation.');
  }
  const insideSystem = (candidatePath: string) => systemRoots().some((forbidden) => isInsideFolder(forbidden, candidatePath));
  if (insideSystem(resolved)) throw invalid('cannot be a system directory.');
  try {
    await mkdir(resolved, { recursive: true, mode: 0o700 });
    await access(resolved, fsConstants.W_OK);
  } catch (error) {
    throw invalid('cannot be created or written (' + ((error as { code?: string }).code ?? 'error') + '). Choose a folder in your home folder.');
  }
  // Resolve symlinks after creation so a link inside the home directory cannot
  // redirect project data into a system path or the application installation.
  const resolvedReal = await realpath(resolved);
  if (isInsideFolder(installRoot, resolvedReal)) {
    throw invalid('resolves inside the application installation.');
  }
  if (insideSystem(resolvedReal)) throw invalid('resolves to a system directory.');
  return resolvedReal;
}

export async function validateDataRoot(candidate: string): Promise<string> {
  return validateUserFolder(candidate, 'Workspace location', 'DATA_ROOT_INVALID');
}

/** Create and check the project files folder; returns its real path. */
export async function validateFilesRoot(candidate: string): Promise<string> {
  return validateUserFolder(candidate, 'Project files folder', 'FILES_ROOT_INVALID');
}

export async function loadConfig(): Promise<DesktopConfig> {
  const file = configFile();
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    if (parsed?.schema !== 'qms-desktop-config@1' || typeof parsed.dataRoot !== 'string') {
      throw new Error('invalid config');
    }
    const resolved = path.resolve(parsed.dataRoot);
    const nodes = Array.isArray(parsed.qortalNodes)
      ? parsed.qortalNodes.filter((entry: unknown) => typeof entry === 'string' && /^https?:\/\//i.test(entry)).slice(0, 20)
      : [];
    return {
      schema: 'qms-desktop-config@1',
      dataRoot: resolved,
      ...(typeof parsed.filesRoot === 'string' && path.isAbsolute(parsed.filesRoot) ? { filesRoot: path.resolve(parsed.filesRoot) } : {}),
      ...(parsed.filesRootConfirmed === true ? { filesRootConfirmed: true } : {}),
      ...(typeof parsed.updateNodeUrl === 'string' && parsed.updateNodeUrl ? { updateNodeUrl: parsed.updateNodeUrl } : {}),
      ...(nodes.length > 0 ? { qortalNodes: nodes } : {}),
      ...(typeof parsed.qortalNodeUrl === 'string' && parsed.qortalNodeUrl ? { qortalNodeUrl: parsed.qortalNodeUrl } : {}),
      updatedAt: String(parsed.updatedAt ?? '')
    };
  } catch {
    const dataRoot = defaultDataRoot();
    return { schema: 'qms-desktop-config@1', dataRoot, updatedAt: new Date().toISOString() };
  }
}

export async function saveConfig(config: DesktopConfig): Promise<void> {
  await mkdir(path.dirname(configFile()), { recursive: true, mode: 0o700 });
  const temporary = configFile() + '.tmp';
  await writeFile(temporary, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  await rename(temporary, configFile());
}

export function desktopSettings(config: DesktopConfig, keyring: { available: boolean; backend: string }, extra: Record<string, unknown>) {
  return {
    dataRoot: config.dataRoot,
    filesRoot: effectiveFilesRoot(config),
    filesRootConfirmed: filesRootConfirmed(config),
    updateNodeUrl: config.updateNodeUrl ?? null,
    qortalNodes: config.qortalNodes ?? [],
    qortalNodeUrl: config.qortalNodeUrl ?? null,
    configFile: configFile(),
    keyring: { ...keyring, persistentCredentials: keyring.available },
    ...extra
  };
}

