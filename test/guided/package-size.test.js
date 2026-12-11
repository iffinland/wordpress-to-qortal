import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startPhase3, makePost, dataWithPosts } from '../../test-support/phase3/helpers.js';
import { WorkflowService } from '../../lib/engine/workflow.js';
import { fitPackage, PUBLISHER_PACKAGE_LIMIT_BYTES } from '../../lib/engine/publication/limits.js';
import { startQdnServer } from '../../test-support/phase5/qdnServer.js';
import { populateQdn, receiptFor } from '../phase7/support.js';

const settle = async (workflow) => { await workflow.promise; return workflow.status(); };
const KB = 1024;

test('the Desktop package limit equals what Migration Publisher opens', async () => {
  const publisher = await readFile(new URL('../../viewer/src/publisher/handoff.ts', import.meta.url), 'utf8');
  assert.match(publisher, /export const MAX_ZIP_BYTES = 512 \* 1024 \* 1024;/);
  assert.equal(PUBLISHER_PACKAGE_LIMIT_BYTES, 512 * 1024 * 1024);
});

test('fitPackage takes leading items that fit, counts shared media once and reports an item too large alone', () => {
  const limits = { limit: 100, reserve: 10, perItem: 1 };
  const entries = [
    { sourceKey: 'a', media: [{ hash: 'h1', bytes: 40 }] },
    { sourceKey: 'b', media: [{ hash: 'h1', bytes: 40 }, { hash: 'h2', bytes: 20 }] },
    { sourceKey: 'c', media: [{ hash: 'h3', bytes: 40 }] }
  ];
  // a: 10+41=51, b: +21 (h1 already counted) = 72, c: +41 = 113 > 100.
  assert.deepEqual(fitPackage(['a', 'b', 'c'], entries, limits), { count: 2, bytes: 72, tooLarge: null });
  // An already-published key (no entry) costs nothing.
  assert.equal(fitPackage(['x', 'a', 'b'], entries, limits).count, 3);
  assert.deepEqual(fitPackage(['c'], [{ sourceKey: 'c', title: 'Huge', media: [{ hash: 'h9', bytes: 500 }] }], limits).tooLarge, { sourceKey: 'c', title: 'Huge', bytes: 501 });
  assert.equal(fitPackage(['x', 'c'], [{ sourceKey: 'c', media: [{ hash: 'h9', bytes: 500 }] }], limits).tooLarge.sourceKey, 'c');
});

// The fixture server fills each of these paths with a different byte, so
// every post brings its own distinct file.
const FILES = ['alpha.jpg', 'beta.png', 'gamma.pdf'];
function posts(mediaUrl, count, bytes) {
  return dataWithPosts(Array.from({ length: count }, (_, index) => makePost(index + 1, {
    content: '<p>Post ' + (index + 1) + '</p><img src="' + mediaUrl + '/media/known/' + FILES[index] + '?bytes=' + bytes + '">'
  })));
}

test('guided preparation splits a group that would be larger than Migration Publisher opens', async (t) => {
  const e = await startPhase3(t, { mediaServer: true, dataFactory: ({ mediaUrl }) => posts(mediaUrl, 3, 30 * KB), settings: { media: { allowExternalMedia: true } } });
  // Three items of about 31 KB with 10 KB reserved: two fit under 100 KB.
  const workflow = new WorkflowService(e.handle, { packageLimits: { limit: 100 * KB, reserve: 10 * KB, perItem: KB } });
  await workflow.preview({ mode: 'sample', limit: 3, contentTypes: ['post'], batchSize: 15 });
  await settle(workflow);
  await workflow.prepare();
  const ready = await settle(workflow);
  assert.equal(ready.status, 'ready', ready.error?.message);
  assert.equal(ready.batchItemCount, 2);
  assert.match(ready.message, /2 of the 3 items in this group fit in one package/);
  const detail = await e.handle.publication.get(ready.handoffId);
  assert.equal(detail.resources.filter((resource) => resource.kind === 'content').length, 2);
  assert.equal(detail.resources.filter((resource) => resource.kind === 'media').length, 2);

  // Publish and verify the first package: the remaining item comes next.
  const node = await startQdnServer(); t.after(() => node.close());
  const handoffPath = (await e.handle.publication.list()).find((entry) => entry.handoffId === ready.handoffId).handoffPath;
  const manifest = await populateQdn(node, e, { ...detail.handoff, handoffPath });
  await workflow.verify(node.url, null, receiptFor(manifest, 'sizefirst'));
  const verified = await settle(workflow);
  assert.equal(verified.cursor, 2, JSON.stringify(verified.verification ?? verified.error));
  await workflow.prepare();
  const next = await settle(workflow);
  assert.equal(next.status, 'ready', next.error?.message);
  assert.equal(next.batchItemCount, 1);
  const second = await e.handle.publication.get(next.handoffId);
  assert.equal(second.resources.filter((resource) => resource.kind === 'content').length, 1);
  assert.equal(second.resources.filter((resource) => resource.kind === 'media').length, 1);
  const secondPath = (await e.handle.publication.list()).find((entry) => entry.handoffId === next.handoffId).handoffPath;
  const secondManifest = await populateQdn(node, e, { ...second.handoff, handoffPath: secondPath });
  await workflow.verify(node.url, null, receiptFor(secondManifest, 'sizesecond'));
  const done = await settle(workflow);
  assert.equal(done.status, 'published');
  assert.equal(done.cursor, 3);
});

test('guided preparation stops with a clear message when one item alone is too large', async (t) => {
  const e = await startPhase3(t, { mediaServer: true, dataFactory: ({ mediaUrl }) => posts(mediaUrl, 1, 64 * KB), settings: { media: { allowExternalMedia: true } } });
  const workflow = new WorkflowService(e.handle, { packageLimits: { limit: 50 * KB, reserve: 10 * KB, perItem: KB } });
  await workflow.preview({ mode: 'sample', limit: 1, contentTypes: ['post'] });
  await settle(workflow);
  await workflow.prepare();
  const stopped = await settle(workflow);
  assert.notEqual(stopped.status, 'ready');
  assert.equal(stopped.error?.code, 'PACKAGE_TOO_LARGE');
  assert.match(stopped.error.message, /more than Migration Publisher can open in one package/);
  assert.match(stopped.error.message, /Maximum file size/);
});

test('guided preparation finishes when the website refuses a file, and lists it', async (t) => {
  const e = await startPhase3(t, {
    mediaServer: true,
    dataFactory: ({ mediaUrl }) => dataWithPosts([makePost(1, { content: '<p>Text</p><img src="' + mediaUrl + '/media/known/a.jpg?bytes=2048"><a href="' + mediaUrl + '/media/forbidden.pdf">PDF</a>' })]),
    settings: { disk: { unknownSizePolicy: 'cap' }, media: { allowExternalMedia: true } }
  });
  const workflow = new WorkflowService(e.handle);
  await workflow.preview({ mode: 'sample', limit: 1, contentTypes: ['post'] });
  await settle(workflow);
  await workflow.prepare();
  const ready = await settle(workflow);
  assert.equal(ready.status, 'ready', ready.error?.message);
  assert.equal(ready.unavailableMedia.length, 1);
  assert.equal(ready.unavailableMedia[0].code, 'MEDIA_ACCESS_DENIED');
  assert.equal(ready.unavailableMedia[0].httpStatus, 403);
  assert.match(ready.message, /1 picture\(s\) or file\(s\) could not be downloaded/);
});
