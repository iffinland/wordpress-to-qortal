import os from 'node:os';
import path from 'node:path';
import { QmsError, ERROR_CODES } from '../errors.js';

export const APP_DIRECTORY_NAME = 'qortal-migration-studio';
export const PROJECT_ID_PATTERN = /^prj_[a-z0-9][a-z0-9-]{3,47}$/;

/**
 * XDG-compatible application data root.
 * Uses QMS_DATA_ROOT when set (tests and portable installs), otherwise
 * $XDG_DATA_HOME/qortal-migration-studio (~/.local/share/... by default).
 */
export function defaultDataRoot(env = process.env, platform = process.platform) {
  const override = env.QMS_DATA_ROOT?.trim();
  if (override) {
    return path.resolve(override);
  }
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA?.trim();
    const base = local && path.win32.isAbsolute(local) ? local : path.win32.join(os.homedir(), 'AppData', 'Local');
    return path.win32.join(base, APP_DIRECTORY_NAME);
  }
  if (platform === 'darwin') {
    return path.posix.join(os.homedir(), 'Library', 'Application Support', APP_DIRECTORY_NAME);
  }
  const xdgDataHome = env.XDG_DATA_HOME?.trim();
  const base = xdgDataHome && path.isAbsolute(xdgDataHome)
    ? xdgDataHome
    : path.join(os.homedir(), '.local', 'share');
  return path.join(base, APP_DIRECTORY_NAME);
}

/**
 * Optional visible folder for the files a user needs (QMS_FILES_ROOT, set by
 * the desktop app). Without it, exports stay in the data root.
 */
export function defaultFilesRoot(env = process.env) {
  const value = env.QMS_FILES_ROOT?.trim();
  return value && path.isAbsolute(value) ? path.resolve(value) : null;
}

export function assertProjectId(projectId) {
  if (typeof projectId !== 'string' || !PROJECT_ID_PATTERN.test(projectId)) {
    throw new QmsError(ERROR_CODES.INVALID_PROJECT_ID, `Invalid project id: ${String(projectId)}`, {
      details: { projectId }
    });
  }
  return projectId;
}

export function assertPathInside(root, candidate, label = 'path') {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  if (resolvedCandidate !== resolvedRoot && !resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new QmsError(ERROR_CODES.PATH_ESCAPE, `${label} escapes the project root.`, {
      details: { root: resolvedRoot, candidate: resolvedCandidate }
    });
  }
  return resolvedCandidate;
}

export function resolveInside(root, ...segments) {
  return assertPathInside(root, path.join(root, ...segments));
}

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * A readable folder name for a project inside the user's project files
 * folder. Characters that Linux or Windows refuse in file names are replaced,
 * so the same name works on both systems.
 */
export function projectFolderName(project) {
  let name = String(project?.name ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  if (name.length > 80) name = name.slice(0, 80).replace(/[. ]+$/, '');
  if (WINDOWS_RESERVED_NAME.test(name)) name += ' project';
  return name || String(project?.id ?? 'project');
}

/** The legacy export folder inside the application data root. */
export function legacyExportDirectory(dataRoot) {
  return path.join(dataRoot, 'exports');
}

/**
 * Where files the user needs (publication packages, support files) are
 * written. With a project files folder they go to a visible folder per
 * project; without one they stay in the legacy export folder.
 */
export function userExportDirectory({ dataRoot, filesRoot = null, project = null }) {
  if (!filesRoot) return legacyExportDirectory(dataRoot);
  return path.join(filesRoot, projectFolderName(project));
}

/** Folder for support files that are not tied to one project folder name. */
export function supportExportDirectory({ dataRoot, filesRoot = null }) {
  if (!filesRoot) return legacyExportDirectory(dataRoot);
  return path.join(filesRoot, 'Support files');
}

export function projectPaths(dataRoot, projectId, options = {}) {
  assertProjectId(projectId);
  const projectsDir = path.join(dataRoot, 'projects');
  const root = path.join(projectsDir, projectId);
  return {
    dataRoot,
    filesRoot: options.filesRoot ? path.resolve(options.filesRoot) : null,
    projectsDir,
    trashDir: path.join(dataRoot, 'trash'),
    root,
    projectFile: path.join(root, 'project.json'),
    stateDir: path.join(root, 'state'),
    snapshotFile: path.join(root, 'state', 'snapshot.json'),
    journalFile: path.join(root, 'state', 'journal.jsonl'),
    lockFile: path.join(root, 'lock.json'),
    runsDir: path.join(root, 'runs'),
    artifactsDir: path.join(root, 'artifacts'),
    plansDir: path.join(root, 'artifacts', 'plans'),
    mediaDir: path.join(root, 'media'),
    mediaAssetsDir: path.join(root, 'media', 'assets'),
    mediaTmpDir: path.join(root, 'media', 'tmp'),
    mediaReceiptsDir: path.join(root, 'media', 'receipts'),
    publicationDir: path.join(root, 'publication'),
    publicationPlansDir: path.join(root, 'publication', 'plans'),
    handoffsDir: path.join(root, 'publication', 'handoffs'),
    receiptsDir: path.join(root, 'publication', 'receipts'),
    runsJournalDir: path.join(root, 'runs'),
    recoveryDir: path.join(root, 'recovery'),
    recoveryRunsDir: path.join(root, 'recovery', 'runs'),
    recoveryStagesDir: path.join(root, 'recovery', 'stages'),
    historyDir: path.join(root, 'history'),
    historyLedgerFile: path.join(root, 'history', 'audit.jsonl'),
    historySnapshotsDir: path.join(root, 'history', 'snapshots'),
    cleanupDir: path.join(root, 'cleanup'),
    cleanupPreviewsDir: path.join(root, 'cleanup', 'previews'),
    cleanupQuarantineDir: path.join(root, 'cleanup', 'quarantine'),
    cleanupRecordsDir: path.join(root, 'cleanup', 'records'),
    cleanupReceiptsDir: path.join(root, 'cleanup', 'receipts')
  };
}
