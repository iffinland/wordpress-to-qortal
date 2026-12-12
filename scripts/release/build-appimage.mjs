#!/usr/bin/env node
/**
 * AppImage builder for Qortal Migration Studio.
 *
 * Packs the same unpacked application the .deb was built from, so both Linux
 * downloads carry one tested payload. Electron Builder's own AppImage target is
 * not used: its start script silently adds --no-sandbox on systems that block
 * user namespaces. desktop/build/appimage/AppRun explains the problem instead.
 *
 * The tools and the static runtime (no libfuse2 needed) come from Electron
 * Builder's pinned, checksum-verified toolset.
 *
 * Usage: node scripts/release/build-appimage.mjs [--allow-dirty]
 * Run the .deb build first.
 */
import { chmod, cp, mkdir, open, readFile, rm, stat, symlink, utimes, writeFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { REPO_ROOT, capture, fileModeFor, gitInfo, readJson, run, sha256File, sourceDateEpoch, workingSourceDigest, writeJson } from './lib.mjs';
import { APPIMAGE_EVIDENCE_FILE, APPIMAGE_EVIDENCE_SCHEMA, appImageName, componentVersion } from './artifact-set.mjs';

const TOOLSET = '1.0.3';
const ARCH_X64 = 1; // builder-util Arch.x64

const allowDirty = process.argv.includes('--allow-dirty');
const release = await readJson(path.join(REPO_ROOT, 'qms-release.json'));
const config = await readJson(path.join(REPO_ROOT, 'desktop/release.config.json'));
const version = componentVersion(release, 'appimage');
const git = gitInfo(REPO_ROOT);
if (git.dirty && !allowDirty) throw new Error('Refusing a release build from a dirty worktree. Commit first or pass --allow-dirty for a local test build.');

const releaseDir = path.join(REPO_ROOT, 'desktop/release');
const unpacked = path.join(releaseDir, 'linux-unpacked');
const stage = path.join(releaseDir, 'appimage-stage');
const output = path.join(releaseDir, appImageName(version));

const deb = await readJson(path.join(releaseDir, 'artifact.json')).catch(() => null);
if (!deb || deb.version !== version || deb.sourceCommit !== git.commit || deb.workingSourceSha256 !== workingSourceDigest(REPO_ROOT)) {
  throw new Error('Build the .deb from this source first (npm run release:deb): the AppImage packs the same application.');
}
const epoch = sourceDateEpoch(git);

console.log('[1/3] assembling the AppDir');
await rm(stage, { recursive: true, force: true });
await cp(unpacked, stage, { recursive: true, verbatimSymlinks: true });
await cp(path.join(REPO_ROOT, 'desktop/build/appimage/AppRun'), path.join(stage, 'AppRun'));
for (const size of ['16x16', '32x32', '48x48', '64x64', '128x128', '256x256', '512x512']) {
  const target = path.join(stage, 'usr/share/icons/hicolor', size, 'apps', config.packageName + '.png');
  await mkdir(path.dirname(target), { recursive: true });
  await cp(path.join(REPO_ROOT, 'desktop/build/icons', size + '.png'), target);
}
const desktopFile = path.join(stage, config.packageName + '.desktop');
await writeFile(desktopFile, [
  '[Desktop Entry]',
  'Type=Application',
  'Version=1.0',
  'Name=' + config.productName,
  'Comment=Prepare, hand off and verify WordPress-to-QDN migrations',
  'Exec=AppRun %U',
  'Icon=' + config.packageName,
  'Terminal=false',
  'Categories=' + config.categories,
  'Keywords=' + config.keywords,
  'StartupNotify=true',
  'StartupWMClass=' + config.productName,
  'X-AppImage-Version=' + version,
  ''
].join('\n'));

async function normalize(directory) {
  for (const child of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, child.name);
    if (child.isDirectory()) await normalize(absolute);
    else if (child.isFile()) {
      // An AppImage is mounted without setuid, so chrome-sandbox is a plain file here.
      const mode = fileModeFor(path.relative(stage, absolute), (await stat(absolute)).mode) & 0o777;
      await chmod(absolute, child.name === 'AppRun' ? 0o755 : mode);
      await utimes(absolute, epoch, epoch);
    } else throw new Error('Unexpected link in the application: ' + absolute);
  }
  await chmod(directory, 0o755);
  await utimes(directory, epoch, epoch);
}
await normalize(stage);
const icon = 'usr/share/icons/hicolor/256x256/apps/' + config.packageName + '.png';
await symlink(icon, path.join(stage, config.packageName + '.png'));
await symlink(icon, path.join(stage, '.DirIcon'));

console.log('[2/3] packing with the static AppImage runtime');
const desktopRequire = createRequire(path.join(REPO_ROOT, 'desktop/package.json'));
const builderLib = path.dirname(desktopRequire.resolve('app-builder-lib/package.json'));
const { getAppImageTools } = desktopRequire(path.join(builderLib, 'out/toolsets/linux.js'));
const tools = await getAppImageTools(TOOLSET, ARCH_X64);
run(tools.desktopFileValidate, [desktopFile]);
const runtime = await readFile(tools.runtime);
await rm(output, { force: true });
// The times are passed as options; mksquashfs refuses them together with the variable.
const env = { ...process.env };
delete env.SOURCE_DATE_EPOCH;
run(tools.mksquashfs, [
  stage, output, '-offset', String(runtime.length), '-comp', 'zstd', '-all-root', '-noappend', '-no-xattrs',
  '-no-progress', '-quiet', '-mkfs-time', String(epoch), '-all-time', String(epoch)
], { env });
const handle = await open(output, 'r+');
try {
  await handle.write(runtime, 0, runtime.length, 0);
} finally {
  await handle.close();
}
await chmod(output, 0o755);
await rm(stage, { recursive: true, force: true });

console.log('[3/3] checking that the file reports its own offset');
const offset = capture(output, ['--appimage-offset']);
if (offset !== String(runtime.length)) throw new Error('AppImage runtime reports offset ' + offset + ', expected ' + runtime.length + '.');

const evidence = {
  schema: APPIMAGE_EVIDENCE_SCHEMA,
  artifact: path.basename(output),
  version,
  bytes: (await stat(output)).size,
  sha256: await sha256File(output),
  sourceCommit: git.commit,
  dirty: git.dirty,
  sameApplicationAsDeb: deb.sha256,
  toolset: TOOLSET,
  runtimeSha256: await sha256File(tools.runtime),
  sourceDateEpoch: epoch,
  // The packaged test fills this in for exactly these bytes.
  smoke: null
};
await writeJson(path.join(REPO_ROOT, APPIMAGE_EVIDENCE_FILE), evidence);
console.log(JSON.stringify(evidence, null, 2));
