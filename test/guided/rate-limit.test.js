import test from 'node:test';
import assert from 'node:assert/strict';
import { startPhase3, makePost, dataWithPosts } from '../../test-support/phase3/helpers.js';
import { WorkflowService } from '../../lib/engine/workflow.js';

const settle = async (workflow) => { await workflow.promise; return workflow.status(); };
const FAST = { baseDelayMs: 10, maxDelayMs: 2000, maxWaits: 2, spacingMs: 0 };
const IMAGES = [1, 2, 3, 4].map((index) => '/media/limited/' + index + '.jpg?bytes=' + (2048 + index));

/** The fixture website is 127.0.0.1; "localhost" is another website. */
async function start(t, { external = false } = {}) {
  const e = await startPhase3(t, {
    mediaServer: true,
    dataFactory: ({ mediaUrl }) => {
      const base = external ? mediaUrl.replace('127.0.0.1', 'localhost') : mediaUrl;
      return dataWithPosts([makePost(1, { content: '<p>Text</p>' + IMAGES.map((path) => '<img src="' + base + path + '">').join('') })]);
    },
    settings: { disk: { unknownSizePolicy: 'cap' }, media: { allowExternalMedia: true } }
  });
  e.handle.media.rateLimit = FAST;
  e.handle.planning.rateLimit = FAST;
  const workflow = new WorkflowService(e.handle);
  await workflow.preview({ mode: 'sample', limit: 1, contentTypes: ['post'] });
  assert.equal((await settle(workflow)).status, 'review');
  return { e, workflow };
}

test('preparation waits for a website that limits downloads and finishes by itself', async (t) => {
  const { e, workflow } = await start(t);
  // The refusals count once when they arrive together and one by one on a slow
  // machine, so allow a wait for each of the three.
  e.handle.media.rateLimit = { ...FAST, maxWaits: 3 };
  const messages = [];
  const save = workflow.save.bind(workflow);
  workflow.save = (patch) => { if (patch.message) messages.push(patch.message); return save(patch); };
  const download = e.handle.media.download.bind(e.handle.media);
  e.handle.media.download = (options) => { e.media.setLimit({ times: 3, retryAfter: 1 }); return download(options); };
  await workflow.prepare();
  const ready = await settle(workflow);
  assert.equal(ready.status, 'ready', ready.error?.message);
  assert.deepEqual(ready.unavailableMedia, []);
  assert.ok(messages.some((message) => /^127\.0\.0\.1 is limiting downloads\. Waiting 1 seconds/.test(message)), messages.join('\n'));
  assert.ok(ready.handoffId && ready.bundle);
});

test('the source website still limiting pauses with its name, and Continue finishes', async (t) => {
  const { e, workflow } = await start(t);
  const download = e.handle.media.download.bind(e.handle.media);
  e.handle.media.download = (options) => { e.media.setLimit({ times: 1000 }); return download(options); };
  await workflow.prepare();
  const stopped = await settle(workflow);
  assert.equal(stopped.status, 'failed');
  assert.match(stopped.error.message, /The website 127\.0\.0\.1 is limiting downloads \(HTTP 429\)\. Wait about a minute, then choose Continue saved work/);
  e.handle.media.download = (options) => { e.media.setLimit(null); return download(options); };
  await workflow.prepare();
  const ready = await settle(workflow);
  assert.equal(ready.status, 'ready', ready.error?.message);
  assert.deepEqual(ready.unavailableMedia, []);
});

test('another website still limiting leaves its files as links and preparation finishes', async (t) => {
  const { e, workflow } = await start(t, { external: true });
  const download = e.handle.media.download.bind(e.handle.media);
  e.handle.media.download = (options) => { e.media.setLimit({ times: 1000 }); return download(options); };
  await workflow.prepare();
  const ready = await settle(workflow);
  assert.equal(ready.status, 'ready', ready.error?.message);
  assert.equal(ready.unavailableMedia.length, 4);
  assert.ok(ready.unavailableMedia.every((item) => item.code === 'MEDIA_RATE_LIMITED' && item.httpStatus === 429));
});

test('a limit during the size check names the website instead of a size rule', async (t) => {
  const { e, workflow } = await start(t);
  e.handle.project.settings.disk.unknownSizePolicy = 'reject';
  e.media.setLimit({ times: 1000 });
  await workflow.prepare();
  assert.match((await settle(workflow)).error.message, /The website 127\.0\.0\.1 is limiting downloads/);
});
