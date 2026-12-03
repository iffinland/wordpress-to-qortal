import test from 'node:test';
import assert from 'node:assert/strict';
import { startWordpressFixtureServer } from '../../test-support/wordpress/fixtureServer.js';
import { createWordPressAdapter } from '../../lib/source/wordpress/index.js';
import { normalizeFilters, filterExclusionReason } from '../../lib/engine/planner.js';

test('an owner-excluded WordPress id is sent as exclude and never returned by the source', async (t) => {
  const server = await startWordpressFixtureServer();
  t.after(() => server.close());
  const session = await createWordPressAdapter().createSession({ config: { baseUrl: server.url, timeoutMs: 2000 }, auth: { mode: 'none' } });
  t.after(() => session.close());
  const all = [];
  for await (const item of session.listContent({ contentTypes: ['page'] })) all.push(item.raw.id);
  assert.ok(all.length >= 1, 'fixture has pages');
  const excluded = String(all[0]);
  server.requests.length = 0;
  const kept = [];
  for await (const item of session.listContent({ contentTypes: ['page', 'post'], query: { exclude: excluded + ',not-a-number' } })) kept.push(String(item.raw.id));
  assert.ok(!kept.includes(excluded));
  const listed = server.requests.filter((request) => /\/wp\/v2\/(pages|posts)$/.test(request.path));
  assert.ok(listed.length >= 2);
  for (const request of listed) assert.equal(request.query.exclude, excluded, 'only numeric ids are forwarded');
});

test('the planner never plans an owner-excluded source id, even from an older scan', () => {
  const filters = normalizeFilters({ contentTypes: ['page'], excludeSourceIds: ['9509', 'login', ' 12 '] }, {});
  assert.deepEqual(filters.excludeSourceIds, ['9509', '12']);
  assert.equal(filterExclusionReason({ contentType: 'page', sourceKey: 'page:9509' }, filters), 'sourceKeyExcluded');
  assert.equal(filterExclusionReason({ contentType: 'page', sourceKey: 'page:273538' }, filters), null);
  assert.equal(filterExclusionReason({ contentType: 'page', sourceKey: 'page:95090' }, filters), null);
  assert.equal(normalizeFilters({ contentTypes: ['page'] }, {}).excludeSourceIds, null);
});
