#!/usr/bin/env node
/**
 * Records what the Windows or macOS release job built and proved, for the
 * release gate.
 *
 * Runs on that runner after the build, the packaged smoke test and the test
 * suites. It writes desktop/release/windows-evidence.json or macos-evidence.json
 * with the exact bytes of the two files, the build commit and the test results,
 * and exits non-zero when anything did not pass, so the job (and with it the
 * release) stops.
 *
 * Usage:
 *   node scripts/release/desktop-evidence.mjs --platform=win-x64|mac-arm64 --desktop-junit=FILE --engine-tap=FILE --smoke-log=FILE
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, gitInfo, readJson, sha256File, writeJson } from './lib.mjs';
import { componentVersion, macArtifactNames, windowsArtifactNames } from './artifact-set.mjs';
import { MAC_EVIDENCE_FILE, MAC_EVIDENCE_SCHEMA, WINDOWS_EVIDENCE_FILE, WINDOWS_EVIDENCE_SCHEMA } from './three-artifact-gate.mjs';

const PLATFORMS = {
  'win-x64': { label: 'Windows', names: windowsArtifactNames, file: WINDOWS_EVIDENCE_FILE, schema: WINDOWS_EVIDENCE_SCHEMA, smokeMarker: 'QMS_SMOKE_OK', signing: 'unsigned' },
  // The macOS marker is printed only after both the DMG and the ZIP app started.
  'mac-arm64': { label: 'macOS', names: macArtifactNames, file: MAC_EVIDENCE_FILE, schema: MAC_EVIDENCE_SCHEMA, smokeMarker: 'QMS_MAC_SMOKE_PASSED', signing: 'ad-hoc' }
};

/** Totals from a JUnit report: the first element that carries the counts. */
export function junitTotals(xml) {
  const match = /<testsuites?\b[^>]*>/.exec(xml);
  if (!match) return null;
  const attribute = (name) => Number((new RegExp('\\b' + name + '="(\\d+)"').exec(match[0]) ?? [])[1] ?? NaN);
  const tests = attribute('tests');
  const failures = attribute('failures');
  const errors = attribute('errors');
  if (!Number.isFinite(tests) || !Number.isFinite(failures)) return null;
  return { tests, failures: failures + (Number.isFinite(errors) ? errors : 0) };
}

/** Totals from the summary lines of a node:test TAP report. */
export function tapTotals(tap) {
  const count = (name) => Number((new RegExp('^# ' + name + ' (\\d+)$', 'm').exec(tap) ?? [])[1] ?? NaN);
  const tests = count('tests');
  const fail = count('fail');
  const cancelled = count('cancelled');
  if (!Number.isFinite(tests) || !Number.isFinite(fail)) return null;
  return { tests, failures: fail + (Number.isFinite(cancelled) ? cancelled : 0) };
}

function option(name) {
  return process.argv.find((value) => value.startsWith('--' + name + '='))?.slice(name.length + 3) ?? null;
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const release = await readJson(path.join(REPO_ROOT, 'qms-release.json'));
  const platform = PLATFORMS[option('platform')];
  if (!platform) throw new Error('--platform must be one of ' + Object.keys(PLATFORMS).join(', ') + '.');
  const version = componentVersion(release, 'deb');
  const names = platform.names(version);
  const read = async (file) => (file ? readFile(path.resolve(file), 'utf8').catch(() => '') : '');
  const artifacts = {};
  const problems = [];
  for (const [kind, name] of Object.entries(names)) {
    const file = path.join(REPO_ROOT, 'desktop/release', name);
    try {
      const body = await readFile(file);
      artifacts[kind] = { name, bytes: body.length, sha256: await sha256File(file) };
    } catch {
      problems.push('missing ' + name);
    }
  }
  const smokeLog = await read(option('smoke-log'));
  const desktopTests = junitTotals(await read(option('desktop-junit')));
  const engineDesktopTests = tapTotals(await read(option('engine-tap')));
  const git = gitInfo(REPO_ROOT);
  const evidence = {
    schema: platform.schema,
    version,
    sourceCommit: git.commit,
    dirty: git.dirty,
    runner: process.env.ImageOS ?? process.platform,
    artifacts,
    smoke: smokeLog.includes(platform.smokeMarker) ? 'pass' : 'fail',
    desktopTests,
    engineDesktopTests,
    signing: platform.signing,
    generatedAt: new Date().toISOString()
  };
  if (evidence.smoke !== 'pass') problems.push('packaged smoke test did not print ' + platform.smokeMarker);
  if (!desktopTests || !(desktopTests.tests > 0) || desktopTests.failures !== 0) problems.push('Desktop tests did not pass: ' + JSON.stringify(desktopTests));
  if (!engineDesktopTests || !(engineDesktopTests.tests > 0) || engineDesktopTests.failures !== 0) problems.push('desktop-path engine tests did not pass: ' + JSON.stringify(engineDesktopTests));
  if (git.dirty) problems.push('worktree is dirty:\n' + git.status);
  await writeJson(path.join(REPO_ROOT, platform.file), evidence);
  console.log(JSON.stringify(evidence, null, 2));
  if (problems.length > 0) {
    console.error(platform.label + ' release evidence FAILED:');
    for (const problem of problems) console.error(' - ' + problem);
    process.exit(1);
  }
}
