import { zipFileTime } from '../../lib/zip-time.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { zipSync } from 'fflate';
import { inspectQappZip } from '../../scripts/release/artifact-set.mjs';
import { runThreeArtifactGate } from '../../scripts/release/three-artifact-gate.mjs';

const MTIME = zipFileTime();
const VERSION = '0.6.1';

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function qappFiles({ kind, version = VERSION }) {
  const publisher = kind === 'publisher';
  const schemas = publisher
    ? ['qms-publication-handoff@1', 'qms-publication-receipt@1', 'qms-cms-bundle@1']
    : ['qms-cms-template-config@1', 'qms-cms-manifest@1', 'qms-qdn-manifest@1'];
  const title = publisher ? 'Qortal Migration Publisher' : 'Qortal Site';
  return {
    'index.html': [
      '<!doctype html><html><head><title>' + title + '</title>',
      '<link rel="stylesheet" href="./assets/app.css"></head>',
      '<body><div id="root"></div><script type="module" src="./assets/app.js"></script></body></html>'
    ].join(''),
    'assets/app.css': 'body{color:#fff}',
    'assets/app.js': 'const version="' + version + '";const schemas=' + JSON.stringify(schemas) + ';'
  };
}

function makeZip(entries) {
  const payload = {};
  for (const [name, text] of Object.entries(entries)) {
    payload[name] = [new TextEncoder().encode(text), { level: 6, mtime: MTIME }];
  }
  return Buffer.from(zipSync(payload, { level: 6, mtime: MTIME }));
}

async function writeZip(file, entries) {
  await writeFile(file, makeZip(entries));
  return sha256(await readFile(file));
}

async function makeFakeRelease() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-release-gate-'));
  await mkdir(path.join(root, 'desktop/release'), { recursive: true });
  await mkdir(path.join(root, 'release'), { recursive: true });
  const release = {
    schema: 'qms-release@1',
    product: 'Qortal Migration Studio',
    version: VERSION,
    channel: 'alpha',
    signing: 'unsigned',
    architecture: 'amd64',
    debianPackage: 'qortal-migration-studio',
    releaseNotes: 'RELEASE.md'
  };
  await writeFile(path.join(root, 'qms-release.json'), JSON.stringify(release, null, 2));
  await writeFile(path.join(root, 'RELEASE.md'), '# Release\n<!-- qms-release-version: ' + VERSION + ' -->\n');
  const debName = 'qortal-migration-studio_' + VERSION + '_amd64.deb';
  const debPath = path.join(root, 'desktop/release', debName);
  await writeFile(debPath, '');
  await truncate(debPath, 31 * 1024 * 1024);
  const debBytes = await readFile(debPath);
  await writeFile(path.join(root, 'desktop/release/artifact.json'), JSON.stringify({
    schema: 'qms-deb-artifact@1',
    artifact: debName,
    bytes: debBytes.length,
    sha256: sha256(debBytes),
    version: VERSION,
    debianVersion: VERSION,
    architecture: 'amd64',
    channel: 'alpha',
    signing: 'unsigned',
    sourceCommit: 'test-commit',
    sourceTree: 'test-tree',
    branch: 'test-branch',
    dirty: false
  }, null, 2));
  await writeFile(path.join(root, 'desktop/release/validation.json'), JSON.stringify({ checks: 10, failed: 0, version: VERSION }, null, 2));
  const engineEvidence = {
    schema: 'qms-engine-clean-install@1',
    status: 'pass',
    artifact: debName,
    artifactSha256: sha256(debBytes),
    version: VERSION,
    handshake: { method: 'engine.info', ok: true, apiVersion: 'qms-engine@1' }
  };
  await writeFile(path.join(root, 'desktop/release/engine-clean-install.json'), JSON.stringify(engineEvidence, null, 2));
  await writeFile(path.join(root, 'desktop/release/engine-clean-install-negative.json'), JSON.stringify({
    ...engineEvidence,
    schema: 'qms-engine-clean-install-negative@1',
    hiddenModules: ['fflate']
  }, null, 2));
  const publisher = path.join(root, 'release/qortal-migration-publisher-v' + VERSION + '.zip');
  const cms = path.join(root, 'release/qortal-migration-generic-cms-v' + VERSION + '.zip');
  await writeZip(publisher, qappFiles({ kind: 'publisher' }));
  await writeZip(cms, qappFiles({ kind: 'cms' }));
  return { root, release, publisher, cms };
}

function withSourceEnv(fn) {
  const previous = {};
  const values = {
    QMS_SOURCE_COMMIT: 'test-commit',
    QMS_SOURCE_TREE: 'test-tree',
    QMS_SOURCE_BRANCH: 'test-branch',
    QMS_SOURCE_DIRTY: '0',
    QMS_SOURCE_EPOCH: '1762300000'
  };
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  return Promise.resolve().then(fn).finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test('a root-layout Publisher Q-App ZIP passes validation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const file = path.join(root, 'publisher.zip');
  await writeZip(file, qappFiles({ kind: 'publisher' }));
  const result = await inspectQappZip(file, { kind: 'publisher', version: VERSION });
  await rm(root, { recursive: true, force: true });
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.deepEqual(result.files, ['assets/app.css', 'assets/app.js', 'index.html']);
});

test('a root-layout Generic CMS Q-App ZIP passes validation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const file = path.join(root, 'cms.zip');
  await writeZip(file, qappFiles({ kind: 'cms' }));
  const result = await inspectQappZip(file, { kind: 'cms', version: VERSION });
  await rm(root, { recursive: true, force: true });
  assert.equal(result.ok, true, result.errors.join('; '));
});

test('a ZIP with a parent directory fails the root-layout requirement', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const file = path.join(root, 'nested.zip');
  const files = qappFiles({ kind: 'cms' });
  const nested = Object.fromEntries(Object.entries(files).map(([name, value]) => ['app/' + name, value]));
  await writeZip(file, nested);
  const result = await inspectQappZip(file, { kind: 'cms', version: VERSION });
  await rm(root, { recursive: true, force: true });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('; '), /nested under a parent directory/);
});

test('absolute asset URLs, missing assets and source maps fail', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const files = qappFiles({ kind: 'cms' });
  files['index.html'] = '<div id="root"></div><script src="/assets/app.js"></script>';
  files['assets/app.js.map'] = '{}';
  const file = path.join(root, 'bad.zip');
  await writeZip(file, files);
  const result = await inspectQappZip(file, { kind: 'cms', version: VERSION });
  await rm(root, { recursive: true, force: true });
  assert.equal(result.ok, false);
  const errors = result.errors.join('; ');
  assert.match(errors, /non-relative asset/);
  assert.match(errors, /source map/);
});

test('development fixtures, source files and package metadata are rejected', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const files = qappFiles({ kind: 'cms' });
  files['fixtures/content.json'] = '{}';
  files['src/App.tsx'] = 'export default 1;';
  files['package.json'] = '{}';
  const file = path.join(root, 'dev.zip');
  await writeZip(file, files);
  const result = await inspectQappZip(file, { kind: 'cms', version: VERSION });
  await rm(root, { recursive: true, force: true });
  assert.equal(result.ok, false);
  const errors = result.errors.join('; ');
  assert.match(errors, /development fixtures or tests/);
  assert.match(errors, /development source file/);
  assert.match(errors, /development package metadata/);
});

test('hardcoded identities and a missing release version fail validation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const files = qappFiles({ kind: 'cms', version: '9.9.9' });
  files['assets/app.js'] += 'const owner="corbettreport";';
  const file = path.join(root, 'identity.zip');
  await writeZip(file, files);
  const result = await inspectQappZip(file, { kind: 'cms', version: VERSION });
  await rm(root, { recursive: true, force: true });
  assert.equal(result.ok, false);
  const errors = result.errors.join('; ');
  assert.match(errors, /hardcoded Corbett Report profile identity/);
  assert.match(errors, /does not carry the release version/);
});

test('the three-artifact gate passes only with all artifacts and writes complete checksums', async () => {
  const fake = await makeFakeRelease();
  await withSourceEnv(async () => {
    const result = await runThreeArtifactGate({ repoRoot: fake.root, tag: 'v0.6.1-alpha.1' });
    assert.equal(result.ok, true, result.failures.join('; '));
    assert.equal(result.manifest.artifacts.length, 3);
    const sums = await readFile(path.join(fake.root, 'release/SHA256SUMS'), 'utf8');
    for (const entry of result.manifest.artifacts) {
      assert.ok(sums.split('\n').some((line) => line.endsWith('  ' + entry.name)), 'missing ' + entry.name);
    }
    const manifest = JSON.parse(await readFile(path.join(fake.root, 'release/release-manifest.json'), 'utf8'));
    assert.equal(manifest.schema, 'qms-release-artifacts@1');
    assert.ok(manifest.compatibility.versionedManifests.includes('qms-publication-handoff@1'));

    await rm(fake.cms);
    const blocked = await runThreeArtifactGate({ repoRoot: fake.root });
    assert.equal(blocked.ok, false);
    assert.match(blocked.failures.join('; '), /cms: Required artifact is missing/);
  });
  await rm(fake.root, { recursive: true, force: true });
});

test('the gate blocks a .deb without packaged-engine evidence', async () => {
  const fake = await makeFakeRelease();
  await rm(path.join(fake.root, 'desktop/release/engine-clean-install.json'));
  await withSourceEnv(async () => {
    const result = await runThreeArtifactGate({ repoRoot: fake.root });
    assert.equal(result.ok, false);
    assert.match(result.failures.join('; '), /clean-install evidence/);
  });
  await rm(fake.root, { recursive: true, force: true });
});

test('version mismatch between a ZIP bundle and the release descriptor fails', async () => {
  const fake = await makeFakeRelease();
  await writeZip(fake.cms, qappFiles({ kind: 'cms', version: '0.6.0' }));
  await withSourceEnv(async () => {
    const result = await runThreeArtifactGate({ repoRoot: fake.root });
    assert.equal(result.ok, false);
    assert.match(result.failures.join('; '), /does not carry the release version/);
  });
  await rm(fake.root, { recursive: true, force: true });
});

test('the pinned public update-registry identity is allowed but an owner identity is not', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-'));
  const allied = qappFiles({ kind: 'cms' });
  allied['assets/app.js'] += 'const REGISTRY={service:"DOCUMENT",name:"QortalMigrationStudio",identifier:"qms-update-registry"};';
  const allowedFile = path.join(root, 'allowed.zip');
  await writeZip(allowedFile, allied);
  const allowed = await inspectQappZip(allowedFile, { kind: 'cms', version: VERSION });
  assert.equal(allowed.ok, true, allowed.errors.join('; '));

  const owner = qappFiles({ kind: 'cms' });
  owner['assets/app.js'] += 'const REGISTRY={service:"DOCUMENT",name:"developer iffi",identifier:"qms-update-registry"};';
  const blockedFile = path.join(root, 'owner.zip');
  await writeZip(blockedFile, owner);
  const blocked = await inspectQappZip(blockedFile, { kind: 'cms', version: VERSION });
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors.join('; '), /hardcoded developer identity/);
  await rm(root, { recursive: true, force: true });
});

async function addWindowsArtifacts(fake, { evidence = {} } = {}) {
  const release = { ...fake.release, desktopPlatforms: ['linux-x64', 'win-x64'] };
  await writeFile(path.join(fake.root, 'qms-release.json'), JSON.stringify(release, null, 2));
  const setupName = 'qortal-migration-studio-' + VERSION + '-setup-x64.exe';
  const zipName = 'qortal-migration-studio-' + VERSION + '-win-x64.zip';
  const setup = path.join(fake.root, 'desktop/release', setupName);
  await writeFile(setup, 'MZ');
  await truncate(setup, 31 * 1024 * 1024);
  const portable = path.join(fake.root, 'desktop/release', zipName);
  await writeFile(portable, Buffer.from(zipSync({
    'qortal-migration-studio.exe': [new Uint8Array(31 * 1024 * 1024), { level: 0, mtime: MTIME }],
    'resources/app.asar': [new TextEncoder().encode('asar'), { level: 0, mtime: MTIME }]
  })));
  const record = async (file, name) => {
    const body = await readFile(file);
    return { name, bytes: body.length, sha256: sha256(body) };
  };
  await writeFile(path.join(fake.root, 'desktop/release/windows-evidence.json'), JSON.stringify({
    schema: 'qms-windows-artifact@1',
    version: VERSION,
    sourceCommit: 'test-commit',
    dirty: false,
    artifacts: { 'win-setup': await record(setup, setupName), 'win-zip': await record(portable, zipName) },
    smoke: 'pass',
    desktopTests: { tests: 130, failures: 0 },
    engineDesktopTests: { tests: 329, failures: 0 },
    ...evidence
  }, null, 2));
  return { release, setup, portable, setupName, zipName };
}

test('a release with Windows Desktop artifacts ships five checksummed artifacts', async () => {
  const fake = await makeFakeRelease();
  const windows = await addWindowsArtifacts(fake);
  await withSourceEnv(async () => {
    const result = await runThreeArtifactGate({ repoRoot: fake.root, tag: 'v0.6.1-alpha.1' });
    assert.equal(result.ok, true, result.failures.join('; '));
    assert.deepEqual(result.manifest.artifacts.map((entry) => entry.kind), ['deb', 'win-setup', 'win-zip', 'publisher', 'cms']);
    assert.deepEqual(result.manifest.desktopPlatforms, ['linux-x64', 'win-x64']);
    const zip = result.manifest.artifacts.find((entry) => entry.kind === 'win-zip');
    assert.equal(zip.platform, 'win-x64');
    assert.equal(zip.component, 'desktop');
    assert.match(zip.label, /unsigned/);
    const sums = await readFile(path.join(fake.root, 'release/SHA256SUMS'), 'utf8');
    for (const name of [windows.setupName, windows.zipName]) {
      assert.ok(sums.split('\n').some((line) => line.endsWith('  ' + name)), 'missing ' + name);
    }
  });
  await rm(fake.root, { recursive: true, force: true });
});

test('Windows artifacts without passing Windows evidence block the release', async () => {
  for (const [evidence, pattern] of [
    [{ smoke: 'fail' }, /smoke test did not pass/],
    [{ engineDesktopTests: { tests: 329, failures: 2 } }, /Desktop-path engine tests on Windows did not pass/],
    [{ version: '0.6.0' }, /evidence version/],
    [{ artifacts: {} }, /does not record/]
  ]) {
    const fake = await makeFakeRelease();
    await addWindowsArtifacts(fake, { evidence });
    await withSourceEnv(async () => {
      const result = await runThreeArtifactGate({ repoRoot: fake.root, write: false });
      assert.equal(result.ok, false);
      assert.match(result.failures.join('; '), pattern);
    });
    await rm(fake.root, { recursive: true, force: true });
  }
  const fake = await makeFakeRelease();
  const windows = await addWindowsArtifacts(fake);
  await writeFile(windows.setup, 'MZ changed');
  await truncate(windows.setup, 31 * 1024 * 1024);
  await rm(windows.portable);
  await withSourceEnv(async () => {
    const result = await runThreeArtifactGate({ repoRoot: fake.root, write: false });
    assert.equal(result.ok, false);
    const failures = result.failures.join('; ');
    assert.match(failures, /different bytes of qortal-migration-studio-0\.6\.1-setup-x64\.exe/);
    assert.match(failures, /win-zip: Required artifact is missing/);
  });
  await rm(fake.root, { recursive: true, force: true });
});

async function addMacArtifacts(fake, { evidence = {}, trailer = 'koly', app = 'Qortal Migration Studio.app/Contents/' } = {}) {
  const current = JSON.parse(await readFile(path.join(fake.root, 'qms-release.json'), 'utf8'));
  await writeFile(path.join(fake.root, 'qms-release.json'), JSON.stringify({ ...current, desktopPlatforms: [...(current.desktopPlatforms ?? ['linux-x64']), 'mac-arm64'] }, null, 2));
  const dmgName = 'qortal-migration-studio-' + VERSION + '-mac-arm64.dmg';
  const zipName = 'qortal-migration-studio-' + VERSION + '-mac-arm64.zip';
  const dmgBody = Buffer.alloc(31 * 1024 * 1024);
  dmgBody.write(trailer, dmgBody.length - 512, 'latin1');
  const zipBody = Buffer.from(zipSync({
    [app + 'MacOS/Qortal Migration Studio']: [new Uint8Array(31 * 1024 * 1024), { level: 0, mtime: MTIME }],
    [app + 'Resources/app.asar']: [new TextEncoder().encode('asar'), { level: 0, mtime: MTIME }]
  }));
  await writeFile(path.join(fake.root, 'desktop/release', dmgName), dmgBody);
  await writeFile(path.join(fake.root, 'desktop/release', zipName), zipBody);
  const record = (name, body) => ({ name, bytes: body.length, sha256: sha256(body) });
  await writeFile(path.join(fake.root, 'desktop/release/macos-evidence.json'), JSON.stringify({
    schema: 'qms-macos-artifact@1',
    version: VERSION,
    sourceCommit: 'test-commit',
    dirty: false,
    artifacts: { 'mac-dmg': record(dmgName, dmgBody), 'mac-zip': record(zipName, zipBody) },
    smoke: 'pass',
    desktopTests: { tests: 143, failures: 0 },
    engineDesktopTests: { tests: 330, failures: 0 },
    ...evidence
  }, null, 2));
  return { dmgName, zipName };
}

test('a release with Windows and macOS Desktop artifacts ships seven checksummed artifacts', async () => {
  const fake = await makeFakeRelease();
  await addWindowsArtifacts(fake);
  const mac = await addMacArtifacts(fake);
  await withSourceEnv(async () => {
    const result = await runThreeArtifactGate({ repoRoot: fake.root, tag: 'v0.6.1-alpha.1' });
    assert.equal(result.ok, true, result.failures.join('; '));
    assert.deepEqual(result.manifest.artifacts.map((entry) => [entry.kind, entry.platform, entry.layout]), [
      ['deb', 'linux-x64', 'debian-package'],
      ['win-setup', 'win-x64', 'windows-setup'],
      ['win-zip', 'win-x64', 'windows-portable-zip'],
      ['mac-dmg', 'mac-arm64', 'macos-disk-image'],
      ['mac-zip', 'mac-arm64', 'macos-app-zip'],
      ['publisher', null, 'qapp-root'],
      ['cms', null, 'qapp-root']
    ]);
    const sums = await readFile(path.join(fake.root, 'release/SHA256SUMS'), 'utf8');
    for (const name of [mac.dmgName, mac.zipName]) assert.ok(sums.includes('  ' + name + '\n'), 'missing ' + name);
  });
  await rm(fake.root, { recursive: true, force: true });
});

test('macOS artifacts that are not valid or not proven on macOS block the release', async () => {
  for (const [options, pattern] of [
    [{ evidence: { smoke: 'fail' } }, /macOS packaged smoke test did not pass/],
    [{ evidence: { desktopTests: { tests: 143, failures: 1 } } }, /Desktop tests on macOS did not pass/],
    [{ evidence: { artifacts: {} } }, /macOS build evidence does not record/],
    [{ evidence: { dirty: true } }, /macOS artifacts were built from a dirty worktree/],
    [{ trailer: 'none' }, /mac-dmg: macOS DMG is not a disk image/],
    [{ app: 'Other.app/Contents/' }, /mac-zip: macOS ZIP does not contain/]
  ]) {
    const fake = await makeFakeRelease();
    await addMacArtifacts(fake, options);
    await withSourceEnv(async () => {
      const result = await runThreeArtifactGate({ repoRoot: fake.root, write: false });
      assert.equal(result.ok, false);
      assert.match(result.failures.join('; '), pattern);
    });
    await rm(fake.root, { recursive: true, force: true });
  }
});

test('Windows evidence reads JUnit and TAP totals and counts errors and cancellations as failures', async () => {
  const { junitTotals, tapTotals } = await import('../../scripts/release/desktop-evidence.mjs');
  assert.deepEqual(junitTotals('<?xml version="1.0"?>\n<testsuites name="vitest tests" tests="130" failures="0" errors="0" time="9.1">'), { tests: 130, failures: 0 });
  assert.deepEqual(junitTotals('<testsuites tests="130" failures="1" errors="2">'), { tests: 130, failures: 3 });
  assert.equal(junitTotals(''), null);
  assert.deepEqual(tapTotals('TAP version 13\n# tests 329\n# pass 329\n# fail 0\n# cancelled 0\n'), { tests: 329, failures: 0 });
  assert.deepEqual(tapTotals('# tests 329\n# pass 320\n# fail 4\n# cancelled 5\n'), { tests: 329, failures: 9 });
  assert.equal(tapTotals('# tests 5\n'), null);
});

async function addAppImage(fake, overrides = {}) {
  await writeFile(path.join(fake.root, 'qms-release.json'), JSON.stringify({ ...fake.release, linuxPackages: ['deb', 'appimage'] }, null, 2));
  const name = 'qortal-migration-studio-' + VERSION + '-x86_64.AppImage';
  const file = path.join(fake.root, 'desktop/release', name);
  await writeFile(file, Buffer.from('\x7fELF\x02\x01\x01\x00AI\x02', 'latin1'));
  await truncate(file, 31 * 1024 * 1024);
  const body = await readFile(file);
  const deb = JSON.parse(await readFile(path.join(fake.root, 'desktop/release/artifact.json'), 'utf8'));
  await writeFile(path.join(fake.root, 'desktop/release/appimage-evidence.json'), JSON.stringify({
    schema: 'qms-appimage-artifact@1', artifact: name, version: VERSION, bytes: body.length, sha256: sha256(body),
    sourceCommit: 'test-commit', dirty: false, sameApplicationAsDeb: deb.sha256, smoke: 'pass', ...overrides
  }));
  return { name, file };
}

test('a release with an AppImage ships it, and needs its evidence for the same application', async () => {
  await withSourceEnv(async () => {
    const good = await makeFakeRelease();
    const { name, file } = await addAppImage(good);
    const result = await runThreeArtifactGate({ repoRoot: good.root });
    assert.equal(result.ok, true, result.failures.join('; '));
    const entry = result.manifest.artifacts.find((artifact) => artifact.kind === 'appimage');
    assert.deepEqual([entry.name, entry.platform, entry.layout, entry.component], [name, 'linux-x64', 'appimage', 'desktop']);
    assert.match(await readFile(path.join(good.root, 'release/SHA256SUMS'), 'utf8'), new RegExp('  ' + name.replace(/\./g, '\\.') + '$', 'm'));
    await rm(file);
    assert.match((await runThreeArtifactGate({ repoRoot: good.root, write: false })).failures.join('; '), /appimage: Required artifact is missing/);
    await rm(good.root, { recursive: true, force: true });
    for (const [overrides, pattern] of [
      [{ smoke: null }, /smoke test did not pass/],
      [{ sameApplicationAsDeb: 'other' }, /different application than the \.deb/],
      [{ sha256: 'other' }, /different bytes/],
      [{ dirty: true }, /dirty worktree/]
    ]) {
      const fake = await makeFakeRelease();
      await addAppImage(fake, overrides);
      const blocked = await runThreeArtifactGate({ repoRoot: fake.root, write: false });
      assert.match(blocked.failures.join('; '), pattern);
      await rm(fake.root, { recursive: true, force: true });
    }
  });
});
