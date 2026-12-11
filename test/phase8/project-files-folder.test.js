import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startPhase8, discoverAndPlan, downloadAll, selectionFor } from './support.js';
import { defaultFilesRoot, legacyExportDirectory, projectFolderName, userExportDirectory } from '../../lib/engine/storage/paths.js';
import { isExportLocation } from '../../lib/engine/workflow.js';

test('project folder names are readable and valid on Linux and Windows', () => {
  assert.equal(projectFolderName({ id: 'prj_abcd', name: 'Telegram.EE' }), 'Telegram.EE');
  assert.equal(projectFolderName({ id: 'prj_abcd', name: ' My: site / "news"? ' }), 'My site news');
  assert.equal(projectFolderName({ id: 'prj_abcd', name: 'ends with dots...' }), 'ends with dots');
  assert.equal(projectFolderName({ id: 'prj_abcd', name: '..hidden' }), 'hidden');
  assert.equal(projectFolderName({ id: 'prj_abcd', name: 'CON' }), 'CON project');
  assert.equal(projectFolderName({ id: 'prj_abcd', name: '???' }), 'prj_abcd');
  assert.equal(projectFolderName({ id: 'prj_abcd', name: 'x'.repeat(120) }).length, 80);
});

test('exports use the visible project folder only when one is configured', () => {
  const dataRoot = path.join(os.tmpdir(), 'data');
  assert.equal(userExportDirectory({ dataRoot }), path.join(dataRoot, 'exports'));
  const filesRoot = path.resolve(os.tmpdir(), 'Documents', 'QMS');
  assert.equal(userExportDirectory({ dataRoot, filesRoot, project: { id: 'prj_abcd', name: 'Site' } }), path.join(filesRoot, 'Site'));
  assert.equal(defaultFilesRoot({}), null);
  assert.equal(defaultFilesRoot({ QMS_FILES_ROOT: 'relative/path' }), null);
  assert.equal(defaultFilesRoot({ QMS_FILES_ROOT: filesRoot }), filesRoot);
});

test('a saved package is reused only from the legacy or the current project files folder', () => {
  const base = path.resolve(os.tmpdir());
  const data = path.join(base, 'data');
  const files = path.join(base, 'Documents', 'QMS');
  const paths = { dataRoot: data, filesRoot: files };
  assert.equal(isExportLocation(paths, path.join(data, 'exports', 'h-publisher.zip')), true);
  assert.equal(isExportLocation(paths, path.join(files, 'Site', 'h-publisher.zip')), true);
  assert.equal(isExportLocation(paths, path.join(base, 'Documents', 'Other', 'h-publisher.zip')), false);
  assert.equal(isExportLocation(paths, path.join(data, 'projects', 'x.zip')), false);
  assert.equal(isExportLocation(paths, 'relative.zip'), false);
  assert.equal(isExportLocation({ dataRoot: data, filesRoot: null }, path.join(files, 'Site', 'h.zip')), false);
});

test('the publication package and support file go to the project files folder, with a fallback', async (t) => {
  const env = await startPhase8(t);
  const { plan } = await discoverAndPlan(env, { batchSize: 2 });
  await downloadAll(env, plan.planId);
  const handoff = await env.handle.publication.prepare({ planId: plan.planId, selection: selectionFor(plan) });
  const filesRoot = await mkdtemp(path.join(os.tmpdir(), 'qms-files-'));
  t.after(() => rm(filesRoot, { recursive: true, force: true }));
  env.handle.paths.filesRoot = filesRoot;
  const folder = path.join(filesRoot, projectFolderName(env.handle.project));

  const exported = await env.handle.publication.exportBundle(handoff.handoffId);
  assert.equal(path.dirname(exported.absolutePath), folder);
  assert.ok((await readFile(exported.absolutePath)).length > 0);

  const support = await env.handle.supportBundle({ dataRoot: env.dataRoot });
  assert.equal(path.dirname(support.path), folder);
  assert.equal(support.relativePath, path.relative(filesRoot, support.path).split(path.sep).join('/'));

  // A files folder that cannot be used (here a file in its place) must not
  // block publication: the package goes to the legacy export folder.
  const blocked = path.join(filesRoot, 'blocked');
  await writeFile(blocked, 'not a folder');
  await chmod(blocked, 0o400).catch(() => {});
  env.handle.paths.filesRoot = blocked;
  const fallback = await env.handle.publication.exportBundle(handoff.handoffId);
  assert.equal(path.dirname(fallback.absolutePath), legacyExportDirectory(env.dataRoot));
  assert.equal(fallback.sha256, exported.sha256);
});
