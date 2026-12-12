#!/usr/bin/env node
/**
 * Mandatory three-artifact release gate.
 *
 * A QMS release is blocked unless the .deb, the Migration Publisher Q-App ZIP
 * and the Generic CMS Q-App ZIP are all present, valid, version-compatible and
 * recorded in SHA256SUMS. This script is the single authority for the release
 * artifact list; publishing consumes its manifest instead of selecting files
 * by hand.
 */
import { open, readFile, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, gitInfo, productSourceDigest, readJson, sha256File, writeJson } from './lib.mjs';
import {
  APPIMAGE_EVIDENCE_FILE,
  APPIMAGE_EVIDENCE_SCHEMA,
  ARTIFACT_COMPONENTS,
  ARTIFACT_LABELS,
  artifactPlatform,
  componentVersion,
  desktopPlatforms,
  releaseArtifactKinds,
  fileSize,
  inspectQappZip,
  releaseArtifactPaths
} from './artifact-set.mjs';

export const RELEASE_MANIFEST_SCHEMA = 'qms-release-artifacts@1';

export function releaseTag(release) {
  return release.releaseTag ?? ('v' + release.version + '-' + release.channel + '.1');
}

const ARTIFACT_LAYOUTS = {
  deb: 'debian-package',
  appimage: 'appimage',
  'win-setup': 'windows-setup',
  'win-zip': 'windows-portable-zip',
  'mac-dmg': 'macos-disk-image',
  'mac-zip': 'macos-app-zip',
  publisher: 'qapp-root',
  cms: 'qapp-root'
};

function requiredSchemas(kind) {
  if (kind === 'publisher') {
    return ['qms-publication-handoff@1', 'qms-publication-receipt@1', 'qms-cms-bundle@1'];
  }
  return ['qms-cms-template-config@1', 'qms-cms-manifest@1', 'qms-qdn-manifest@1'];
}

async function inspectDeb(repoRoot, release, expected) {
  const errors = [];
  const file = releaseArtifactPaths(repoRoot, release).deb;
  let bytes = 0;
  let sha256 = '';
  try {
    bytes = await fileSize(file);
    sha256 = await sha256File(file);
  } catch {
    return { ok: false, errors: ['Required artifact is missing: ' + path.basename(file)], name: path.basename(file), bytes: 0, sha256: '', files: [] };
  }
  if (path.basename(file) !== expected) errors.push('Debian artifact name does not match the release descriptor: ' + path.basename(file));
  if (bytes < 30 * 1024 * 1024) errors.push('Debian artifact is implausibly small: ' + bytes + ' bytes');
  let artifact = null;
  try {
    artifact = await readJson(path.join(repoRoot, 'desktop/release/artifact.json'));
  } catch {
    errors.push('Debian artifact metadata (desktop/release/artifact.json) is missing.');
  }
  if (artifact) {
    if (artifact.schema !== 'qms-deb-artifact@1') errors.push('Debian artifact metadata schema is unexpected.');
    const desktopVersion = componentVersion(release, 'deb');
    if (artifact.version !== desktopVersion) errors.push('Debian artifact version ' + artifact.version + ' does not match ' + desktopVersion + '.');
    if (artifact.sha256 !== sha256) errors.push('Debian artifact SHA-256 does not match its metadata.');
    if (artifact.bytes !== bytes) errors.push('Debian artifact size does not match its metadata.');
  }
  let validation = null;
  try {
    validation = await readJson(path.join(repoRoot, 'desktop/release/validation.json'));
  } catch {
    errors.push('Debian validation report (desktop/release/validation.json) is missing.');
  }
  if (validation) {
    if (validation.failed !== 0 || !(validation.checks > 0)) errors.push('Debian artifact validation did not pass.');
    if (validation.version && validation.version !== componentVersion(release, 'deb')) errors.push('Debian validation version does not match.');
  }
  for (const [label, file] of [
    ['clean-install', 'engine-clean-install.json'],
    ['missing-dependency', 'engine-clean-install-negative.json']
  ]) {
    let evidence = null;
    try {
      evidence = await readJson(path.join(repoRoot, 'desktop/release', file));
    } catch {
      errors.push('Engine ' + label + ' evidence (desktop/release/' + file + ') is missing.');
      continue;
    }
    if (evidence.status !== 'pass') errors.push('Engine ' + label + ' evidence did not pass.');
    if (evidence.artifactSha256 !== sha256) errors.push('Engine ' + label + ' evidence was produced for a different .deb.');
    if (evidence.version !== componentVersion(release, 'deb')) errors.push('Engine ' + label + ' evidence version does not match.');
    if (label === 'missing-dependency' && !(evidence.hiddenModules ?? []).includes('fflate')) {
      errors.push('Engine missing-dependency evidence did not hide a runtime package.');
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    name: path.basename(file),
    path: file,
    bytes,
    sha256,
    files: ['deb payload']
  };
}

/** The AppImage packs the application of the .deb; its evidence proves that and the packaged smoke test. */
async function inspectAppImage(repoRoot, release, debSha256) {
  const errors = [];
  const file = releaseArtifactPaths(repoRoot, release).appimage;
  const name = path.basename(file);
  let bytes = 0;
  let sha256 = '';
  try {
    bytes = await fileSize(file);
    sha256 = await sha256File(file);
  } catch {
    return { ok: false, errors: ['Required artifact is missing: ' + name], name, path: file, bytes: 0, sha256: '', files: [] };
  }
  if (bytes < 30 * 1024 * 1024) errors.push('AppImage is implausibly small: ' + bytes + ' bytes');
  const handle = await open(file, 'r');
  try {
    const { buffer } = await handle.read(Buffer.alloc(11), 0, 11, 0);
    // ELF header with the AppImage type 2 mark.
    if (buffer.toString('latin1', 0, 4) !== '\x7fELF' || buffer.toString('latin1', 8, 11) !== 'AI\x02') errors.push(name + ' is not an AppImage.');
  } finally {
    await handle.close();
  }
  let evidence = null;
  try {
    evidence = await readJson(path.join(repoRoot, APPIMAGE_EVIDENCE_FILE));
  } catch {
    errors.push('AppImage build evidence (' + APPIMAGE_EVIDENCE_FILE + ') is missing.');
  }
  if (evidence) {
    const version = componentVersion(release, 'appimage');
    if (evidence.schema !== APPIMAGE_EVIDENCE_SCHEMA) errors.push('AppImage build evidence schema is unexpected.');
    if (evidence.version !== version) errors.push('AppImage build evidence version ' + evidence.version + ' does not match ' + version + '.');
    if (evidence.sha256 !== sha256 || evidence.bytes !== bytes) errors.push('AppImage build evidence was produced for different bytes of ' + name + '.');
    if (evidence.sameApplicationAsDeb !== debSha256) errors.push('AppImage was packed from a different application than the .deb.');
    if (evidence.smoke !== 'pass') errors.push('AppImage packaged smoke test did not pass.');
    if (evidence.dirty !== false) errors.push('AppImage was built from a dirty worktree.');
  }
  return { ok: errors.length === 0, errors, name, path: file, bytes, sha256, files: ['appimage payload'] };
}

export const WINDOWS_EVIDENCE_SCHEMA = 'qms-windows-artifact@1';
export const WINDOWS_EVIDENCE_FILE = 'desktop/release/windows-evidence.json';
export const MAC_EVIDENCE_SCHEMA = 'qms-macos-artifact@1';
export const MAC_EVIDENCE_FILE = 'desktop/release/macos-evidence.json';

/** Names inside the portable ZIP, read from the central directory without inflating. */
function zipEntryNames(body) {
  const names = [];
  unzipSync(new Uint8Array(body), { filter: (entry) => { names.push(entry.name); return false; } });
  return names;
}

async function readBytes(file, position, length) {
  const handle = await open(file, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, position);
    return buffer.subarray(0, bytesRead).toString('latin1');
  } finally {
    await handle.close();
  }
}

/** What the gate expects from the files and the evidence of each native runner. */
const NATIVE_PLATFORMS = {
  'win-x64': {
    label: 'Windows',
    evidenceFile: WINDOWS_EVIDENCE_FILE,
    evidenceSchema: WINDOWS_EVIDENCE_SCHEMA,
    installer: 'win-setup',
    isInstaller: async (file) => (await readBytes(file, 0, 2)) === 'MZ',
    installerError: 'Windows setup is not a Windows executable.',
    zipLabel: 'Windows portable ZIP',
    zipEntries: ['qortal-migration-studio.exe', 'resources/app.asar']
  },
  'mac-arm64': {
    label: 'macOS',
    evidenceFile: MAC_EVIDENCE_FILE,
    evidenceSchema: MAC_EVIDENCE_SCHEMA,
    installer: 'mac-dmg',
    // A DMG ends with a 512-byte trailer that starts with "koly".
    isInstaller: async (file, bytes) => (await readBytes(file, bytes - 512, 4)) === 'koly',
    installerError: 'macOS DMG is not a disk image.',
    zipLabel: 'macOS ZIP',
    zipEntries: ['Qortal Migration Studio.app/Contents/MacOS/Qortal Migration Studio', 'Qortal Migration Studio.app/Contents/Resources/app.asar']
  }
};

/**
 * Windows and macOS artifacts are built and tested on their own runner. The gate
 * checks the files themselves and the evidence that runner wrote: same version,
 * same product source, packaged smoke and tests passed for exactly these bytes.
 */
async function inspectNative(repoRoot, release, kind) {
  const errors = [];
  const platform = NATIVE_PLATFORMS[artifactPlatform(kind)];
  const { label } = platform;
  const file = releaseArtifactPaths(repoRoot, release)[kind];
  const name = path.basename(file);
  let bytes = 0;
  let sha256 = '';
  try {
    bytes = await fileSize(file);
    sha256 = await sha256File(file);
  } catch {
    return { ok: false, errors: ['Required artifact is missing: ' + name], name, path: file, bytes: 0, sha256: '', files: [] };
  }
  if (bytes < 30 * 1024 * 1024) errors.push(label + ' artifact is implausibly small: ' + bytes + ' bytes');
  let files = [];
  if (kind === platform.installer) {
    if (!(bytes > 512) || !(await platform.isInstaller(file, bytes))) errors.push(platform.installerError);
    files = ['setup payload'];
  } else {
    try {
      files = zipEntryNames(await readFile(file));
    } catch (error) {
      errors.push(platform.zipLabel + ' cannot be read: ' + error.message);
    }
    for (const required of platform.zipEntries) {
      if (!files.some((entry) => entry === required || entry.endsWith('/' + required))) {
        errors.push(platform.zipLabel + ' does not contain ' + required + '.');
      }
    }
  }
  let evidence = null;
  try {
    evidence = await readJson(path.join(repoRoot, platform.evidenceFile));
  } catch {
    errors.push(label + ' build evidence (' + platform.evidenceFile + ') is missing.');
  }
  if (evidence) {
    const version = componentVersion(release, kind);
    if (evidence.schema !== platform.evidenceSchema) errors.push(label + ' build evidence schema is unexpected.');
    if (evidence.version !== version) errors.push(label + ' build evidence version ' + evidence.version + ' does not match ' + version + '.');
    const recorded = evidence.artifacts?.[kind];
    if (!recorded || recorded.name !== name) errors.push(label + ' build evidence does not record ' + name + '.');
    else {
      if (recorded.sha256 !== sha256) errors.push(label + ' build evidence was produced for different bytes of ' + name + '.');
      if (recorded.bytes !== bytes) errors.push(label + ' build evidence size does not match ' + name + '.');
    }
    if (evidence.smoke !== 'pass') errors.push(label + ' packaged smoke test did not pass.');
    for (const [suiteLabel, suite] of [['Desktop', evidence.desktopTests], ['Desktop-path engine', evidence.engineDesktopTests]]) {
      if (!suite || !(suite.tests > 0) || suite.failures !== 0) errors.push(suiteLabel + ' tests on ' + label + ' did not pass.');
    }
    if (evidence.dirty === true) errors.push(label + ' artifacts were built from a dirty worktree.');
  }
  return { ok: errors.length === 0, errors, name, path: file, bytes, sha256, files, evidence };
}

async function inspectZip(repoRoot, release, kind) {
  const file = releaseArtifactPaths(repoRoot, release)[kind];
  try {
    await fileSize(file);
  } catch {
    return { ok: false, errors: ['Required artifact is missing: ' + path.basename(file)], name: path.basename(file), path: file, bytes: 0, sha256: '', files: [] };
  }
  const result = await inspectQappZip(file, { kind, version: componentVersion(release, kind) });
  const downloadBytes = await fileSize(file);
  return {
    ok: result.ok,
    errors: result.errors,
    name: path.basename(file),
    path: file,
    bytes: downloadBytes,
    uncompressedBytes: result.bytes,
    sha256: result.sha256,
    files: result.files
  };
}

export async function runThreeArtifactGate({ repoRoot = REPO_ROOT, release: releaseOverride = null, tag = null, write = true } = {}) {
  const release = releaseOverride ?? await readJson(path.join(repoRoot, 'qms-release.json'));
  const git = gitInfo(repoRoot);
  const expectedDeb = 'qortal-migration-studio_' + String(componentVersion(release, 'deb')) + '_' + release.architecture + '.deb';
  const artifacts = {};
  const failures = [];

  const kinds = releaseArtifactKinds(release);
  for (const kind of kinds) {
    const result = kind === 'deb'
      ? await inspectDeb(repoRoot, release, expectedDeb)
      : kind === 'appimage'
        ? await inspectAppImage(repoRoot, release, artifacts.deb.sha256)
        : NATIVE_PLATFORMS[artifactPlatform(kind)]
          ? await inspectNative(repoRoot, release, kind)
          : await inspectZip(repoRoot, release, kind);
    artifacts[kind] = result;
    for (const error of result.errors) failures.push(kind + ': ' + error);
  }

  const versions = Object.fromEntries(kinds.map((kind) => [kind, componentVersion(release, kind)]));
  const compatibilitySchemas = ['deb', 'publisher', 'cms'].flatMap((kind) => requiredSchemas(kind));

  if (artifacts.deb.ok) {
    let artifact = null;
    try {
      artifact = await readJson(path.join(repoRoot, 'desktop/release/artifact.json'));
    } catch {
      artifact = null;
    }
    if (artifact) {
      if (artifact.sourceCommit !== git.commit) {
        // The artifact binds the product source that produced its payload, not the
        // tip of documentation or release-tooling commits made after the build.
        let matches = false;
        try {
          matches = productSourceDigest(repoRoot, git.commit) === productSourceDigest(repoRoot, artifact.sourceCommit);
        } catch (error) {
          failures.push('deb: cannot compare product sources: ' + error.message);
        }
        if (!matches) {
          failures.push('deb: product source changed since the artifact was built at ' + artifact.sourceCommit + '; rebuild before release.');
        }
      }
      if (artifact.dirty === true) failures.push('deb: artifact was built from a dirty worktree.');
    }
  }
  for (const [platformId, platform] of Object.entries(NATIVE_PLATFORMS)) {
    const evidence = kinds.filter((kind) => artifactPlatform(kind) === platformId).map((kind) => artifacts[kind].evidence).find(Boolean);
    if (!evidence || evidence.sourceCommit === git.commit) continue;
    const prefix = platform.label.toLowerCase() + ': ';
    let matches = false;
    try {
      matches = productSourceDigest(repoRoot, git.commit) === productSourceDigest(repoRoot, evidence.sourceCommit);
    } catch (error) {
      failures.push(prefix + 'cannot compare product sources: ' + error.message);
    }
    if (!matches) failures.push(prefix + 'product source changed since the ' + platform.label + ' artifacts were built at ' + evidence.sourceCommit + '; rebuild before release.');
  }
  if (git.dirty) failures.push('release worktree is dirty; commit before preparing release artifacts.');

  const sumsLines = [];
  for (const kind of kinds) {
    const artifact = artifacts[kind];
    if (artifact.sha256) sumsLines.push(artifact.sha256 + '  ' + artifact.name);
  }
  sumsLines.sort((a, b) => a.slice(66).localeCompare(b.slice(66)));

  const manifest = {
    schema: RELEASE_MANIFEST_SCHEMA,
    product: release.product,
    version: release.version,
    channel: release.channel,
    tag: tag ?? releaseTag(release),
    signing: release.signing,
    architecture: release.architecture,
    source: {
      commit: git.commit,
      tree: git.tree,
      branch: git.branch,
      dirty: git.dirty
    },
    desktopPlatforms: desktopPlatforms(release),
    artifacts: kinds.map((kind) => ({
      kind,
      component: ARTIFACT_COMPONENTS[kind],
      label: ARTIFACT_LABELS[kind],
      name: artifacts[kind].name,
      bytes: artifacts[kind].bytes,
      uncompressedBytes: artifacts[kind].uncompressedBytes ?? null,
      sha256: artifacts[kind].sha256,
      entrypoint: kind === 'publisher' || kind === 'cms' ? '/index.html' : null,
      files: artifacts[kind].files.length,
      componentVersion: versions[kind],
      version: versions[kind],
      platform: artifactPlatform(kind),
      layout: ARTIFACT_LAYOUTS[kind]
    })),
    compatibility: {
      versionedManifests: [...new Set(compatibilitySchemas)],
      publisherHandoff: artifacts.publisher.ok ? 'compatible' : 'blocked',
      cmsRuntimeConfig: artifacts.cms.ok ? 'compatible' : 'blocked'
    },
    sha256sums: sumsLines.map((line) => line.slice(66)).sort(),
    failures,
    ok: failures.length === 0,
    generatedAt: new Date().toISOString()
  };

  if (write && manifest.ok) {
    const releaseDir = path.join(repoRoot, 'release');
    await writeJson(path.join(releaseDir, 'release-manifest.json'), manifest);
    await writeFile(path.join(releaseDir, 'SHA256SUMS'), sumsLines.join('\n') + '\n');
  }

  return { ok: manifest.ok, failures, manifest, artifacts, release, git };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const tagArg = process.argv.find((value) => value.startsWith('--tag='))?.slice('--tag='.length) ?? null;
  const result = await runThreeArtifactGate({ tag: tagArg });
  if (!result.ok) {
    console.error('three-artifact release gate FAILED:');
    for (const failure of result.failures) console.error(' - ' + failure);
    process.exit(1);
  }
  console.log(JSON.stringify({
    ok: true,
    version: result.manifest.version,
    artifacts: result.manifest.artifacts.map((artifact) => ({ name: artifact.name, bytes: artifact.bytes, sha256: artifact.sha256 }))
  }, null, 2));
}
