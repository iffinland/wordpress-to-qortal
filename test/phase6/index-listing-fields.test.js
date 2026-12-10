import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndexPayloads } from '../../lib/engine/publication/payloads.js';
import { normalizeIndexPayload, normalizeManifest, normalizeTermsPayload } from '../../templates/generic-cms/src/lib/manifest.js';

const target = { qdnName: 'Corbett' };
const category = { key: 'category:5', source_id: '5', name: 'Interviews', slug: 'interviews' };
const tag = { key: 'tag:607', source_id: '607', name: 'ai', slug: 'ai' };

function contentResource({ id, slug, type = 'post', dates, body, terms, metadataTerms = true }) {
  const payload = Buffer.from(JSON.stringify({
    schema: 'qms-qdn-content@1', version: 1, title: 'Title ' + slug, identity: { slug },
    dates, body, terms, media: [],
    // Publication time on QDN must never be used as the source date.
    published_at: '2030-01-01T00:00:00.000Z'
  }) + '\n', 'utf8');
  return {
    id, kind: 'content', service: 'DOCUMENT', name: 'Corbett', identifier: 'qms-ns-con' + id,
    bytes: payload.length, sha256: 'sha256:test',
    metadata: { title: 'Title ' + slug, slug, contentType: type, ...(metadataTerms ? { categories: terms.categories, tags: terms.tags } : {}) },
    relativePath: 'payload/content/' + id + '.json', payload
  };
}

function build(contentResources) {
  const resources = buildIndexPayloads({
    siteId: 'site_test', namespace: 'ns', prefix: 'qms', target, contentResources, mediaResources: [],
    generatedAt: '2026-12-03T00:00:00.000Z'
  });
  const read = (key) => JSON.parse(Buffer.from(resources.find((resource) => resource.key === key).payload).toString('utf8'));
  return { posts: read('posts'), pages: read('pages'), categories: read('categories'), tags: read('tags') };
}

test('post and page index entries carry source dates, excerpt and taxonomy ids', () => {
  const { posts, pages } = build([
    contentResource({
      id: 'res_post', slug: 'nwnw644',
      dates: { published_at: '2026-11-19T21:37:14.000Z', modified_at: '2026-11-21T00:23:48.000Z' },
      body: { html: '<p>x</p>', excerpt_text: '  This week on New World Next Week.  ', summary: 'ignored' },
      terms: { categories: [category], tags: [tag] }
    }),
    contentResource({
      id: 'res_page', slug: 'about', type: 'page',
      dates: { published_at: '2014-01-26T00:00:00.000Z', modified_at: null },
      body: { html: '<p>About</p>', summary: 'About the site' },
      terms: { categories: [], tags: [] }
    })
  ]);
  const post = posts.entries[0];
  assert.equal(post.published_at, '2026-11-19T21:37:14.000Z');
  assert.equal(post.created_at, '2026-11-19T21:37:14.000Z');
  assert.equal(post.updated_at, '2026-11-21T00:23:48.000Z');
  assert.equal(post.excerpt, 'This week on New World Next Week.');
  assert.deepEqual(post.category_ids, ['category:5']);
  assert.deepEqual(post.tag_ids, ['tag:607']);
  const page = pages.entries[0];
  assert.equal(page.updated_at, '2014-01-26T00:00:00.000Z', 'falls back to the published date');
  assert.equal(page.excerpt, 'About the site');
  assert.deepEqual(page.category_ids, []);
});

test('taxonomy ids in index entries resolve to the published term ids in the CMS', () => {
  const built = build([contentResource({
    id: 'res_post', slug: 'p', dates: { published_at: '2026-11-01T00:00:00.000Z' }, body: {},
    terms: { categories: [category], tags: [tag] }, metadataTerms: false
  })]);
  const manifest = normalizeManifest({ schema: 'qms-qdn-manifest@1', version: 1, target, entrypoints: {}, summary: {} }, {});
  const [item] = normalizeIndexPayload(built.posts, 'posts', manifest);
  const categoryIds = normalizeTermsPayload(built.categories).map((term) => term.id);
  const tagIds = normalizeTermsPayload(built.tags).map((term) => term.id);
  assert.equal(item.publishedAt, '2026-11-01T00:00:00.000Z');
  assert.ok(item.categoryIds.length === 1 && categoryIds.includes(item.categoryIds[0]));
  assert.ok(item.tagIds.length === 1 && tagIds.includes(item.tagIds[0]));
});

test('an unreadable payload yields empty listing fields, never publication time', () => {
  const resource = contentResource({ id: 'res_bad', slug: 'bad', dates: {}, body: {}, terms: { categories: [], tags: [] } });
  resource.payload = Buffer.from('not json');
  const { posts } = build([resource]);
  assert.equal(posts.entries[0].published_at, null);
  assert.equal(posts.entries[0].excerpt, '');
});
