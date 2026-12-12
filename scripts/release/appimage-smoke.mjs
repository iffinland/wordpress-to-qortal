#!/usr/bin/env node
/**
 * Starts the built AppImage and records the result for the release gate.
 *
 * - Extracted start: proves the packed application works without FUSE.
 * - Mounted start: the normal double-click path; needs FUSE on this machine.
 * - A system that blocks the sandbox gets an explanation, and no start without it.
 *
 * Needs a display (use xvfb-run on a runner).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT, readJson, sha256File, writeJson } from './lib.mjs';
import { APPIMAGE_EVIDENCE_FILE, appImageName, componentVersion } from './artifact-set.mjs';

const release = await readJson(path.join(REPO_ROOT, 'qms-release.json'));
const version = componentVersion(release, 'appimage');
const file = path.join(REPO_ROOT, 'desktop/release', appImageName(version));
const evidenceFile = path.join(REPO_ROOT, APPIMAGE_EVIDENCE_FILE);
const evidence = await readJson(evidenceFile);
const problems = [];
if (evidence.sha256 !== await sha256File(file)) problems.push('the AppImage changed after it was built');

const work = await mkdtemp(path.join(os.tmpdir(), 'qms-appimage-'));
function start(args, name, extra = {}) {
  const home = path.join(work, name);
  const result = spawnSync(file, args, {
    cwd: work,
    encoding: 'utf8',
    timeout: 120_000,
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, 'config'), XDG_DATA_HOME: path.join(home, 'data'), QMS_FILES_ROOT: path.join(home, 'files'), TMPDIR: work, ...extra }
  });
  return { status: result.status, output: String(result.stdout ?? '') + String(result.stderr ?? '') };
}
const smokeOk = (run) => run.status === 0 && run.output.includes('QMS_SMOKE_OK version=' + version + ' ');

try {
  const smoke = { QMS_SMOKE_TEST: '1' };
  const runs = { extracted: start(['--appimage-extract-and-run', '--qms-smoke-test'], 'extracted', smoke) };
  const fuse = existsSync('/dev/fuse') && ['fusermount3', 'fusermount'].some((name) => spawnSync('which', [name]).status === 0);
  if (fuse) runs.mounted = start(['--qms-smoke-test'], 'mounted', smoke);
  for (const [name, run] of Object.entries(runs)) if (!smokeOk(run)) problems.push(name + ' start failed (exit ' + run.status + '):\n' + run.output.slice(-2000));

  await mkdir(path.join(work, 'sys/kernel'), { recursive: true });
  await writeFile(path.join(work, 'sys/kernel/apparmor_restrict_unprivileged_userns'), '1\n');
  const blocked = start(['--appimage-extract-and-run', '--qms-smoke-test'], 'blocked', { ...smoke, QMS_PROC_SYS: path.join(work, 'sys'), QMS_APPRUN_NO_DIALOG: '1' });
  if (blocked.status !== 1 || !blocked.output.includes('install the .deb package') || blocked.output.includes('QMS_SMOKE_OK')) {
    problems.push('a system that blocks the sandbox did not get the explanation:\n' + blocked.output.slice(-2000));
  }

  evidence.smoke = problems.length === 0 ? 'pass' : 'fail';
  evidence.smokeRuns = Object.keys(runs);
  await writeJson(evidenceFile, evidence);
} finally {
  await rm(work, { recursive: true, force: true });
}
if (problems.length > 0) {
  console.error('AppImage smoke test FAILED:');
  for (const problem of problems) console.error(' - ' + problem);
  process.exit(1);
}
console.log('AppImage smoke test passed: ' + evidence.smokeRuns.join(', ') + ', blocked-sandbox explanation');
