import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSourceDenylist, validateExcludedSources } from '../src/lib/excludedSources.js';
import { loadCmsDataset } from '../src/lib/manifest.js';
import { publishedContentItem, readUnindexedPublisherContent, enrichCatalogPublisherItems } from '../src/lib/publisherContent.js';
import { validateCmsConfig } from '../src/lib/config.js';
import { cmsConfig } from '../src/config/cmsConfig';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const read = (file: string) => JSON.parse(readFileSync(path.join(FIXTURES, file), 'utf8'));
const NOW = Date.parse('2026-09-02T00:00:00Z');
const MEMBERS_LOGIN = 'https://example.org/members/login/';
const denylist = () => createSourceDenylist([{ legacyId: 'wp-9509', sourceUrl: MEMBERS_LOGIN }]);

describe('owner-excluded WordPress sources', () => {
  it('matches the source by URL variants and by every WordPress id form, and nothing else', () => {
    const list = denylist();
    for (const url of [MEMBERS_LOGIN, 'http://www.example.org/members/login', 'https://Example.org/members/login/?x=1#top']) {
      expect(list.deniesUrl(url)).toBe(true);
    }
    expect(list.deniesUrl('https://example.org/login/')).toBe(false);
    expect(list.deniesUrl('https://example.org/members/')).toBe(false);
    for (const id of ['wp-9509', 'src_wordpress_page-9509', 'src_wordpress_post-9509']) expect(list.deniesSourceId(id)).toBe(true);
    expect(list.deniesSourceId('wp-273538')).toBe(false);
    expect(list.deniesSourceId('wp-95090')).toBe(false);
    expect(createSourceDenylist(undefined).empty).toBe(true);
  });

  it('rejects malformed configuration entries', () => {
    expect(validateExcludedSources([{ legacyId: 'wp-9509' }])).toEqual([]);
    expect(validateExcludedSources('wp-9509')).toHaveLength(1);
    expect(validateExcludedSources([{ legacyId: 'login', sourceUrl: 'not a url' }])).toHaveLength(1);
  });

  it('never shows the excluded page from the legacy cr-qdn catalog, and keeps /login/', async () => {
    const pages = read('legacy/pages-index.json');
    const entries = Array.isArray(pages) ? pages : pages.pages || pages.entries;
    const base = entries[0];
    entries.push(
      { ...base, source_id: 273538, slug: 'login', title: 'Login', old_url: 'https://example.org/login/' },
      { ...base, source_id: 9509, slug: 'login', title: 'Members login', old_url: MEMBERS_LOGIN }
    );
    const manifest = read('legacy/cr-qdn-manifest.json');
    manifest.summary = { ...(manifest.summary || {}), pages: entries.length };
    const files: Record<string, unknown> = {
      'cr-posts-index': read('legacy/posts-index.json'), 'cr-pages-index': pages,
      'cr-categories': read('legacy/categories.json'), 'cr-tags': read('legacy/tags.json'), 'cr-media-map': read('legacy/media-map.json')
    };
    const fetchRef = async (ref: { identifier: string }) => { if (!(ref.identifier in files)) throw new Error('missing'); return files[ref.identifier]; };
    const dataset = await loadCmsDataset(manifest, { fetchRef, now: NOW, denylist: denylist() });
    expect(dataset.pages.map((page: any) => page.id)).toContain('wp-273538');
    expect(dataset.pages.some((page: any) => page.id === 'wp-9509')).toBe(false);
    // The published index still lists the page; excluding it is not a partial catalog.
    expect(dataset.notices.some((notice: any) => notice.code === 'catalog-count-mismatch')).toBe(false);
  });

  it('never shows the excluded page from a Publisher catalog, found through its url-map', async () => {
    const files: Record<string, unknown> = {
      'engine-posts-index': read('engine/posts-index.json'), 'engine-pages-index': read('engine/pages-index.json'),
      'engine-categories': read('engine/categories.json'), 'engine-tags': read('engine/tags.json'),
      'engine-media-map': read('engine/media-map.json'),
      'engine-url-map': { schema: 'qms-qdn-index@1', version: 1, type: 'url-map', entries: { [MEMBERS_LOGIN]: { service: 'DOCUMENT', name: 'QortalDemo', identifier: 'engine-page-1' } } }
    };
    const fetchRef = vi.fn(async (ref: { identifier: string }) => { if (!(ref.identifier in files)) throw new Error('missing'); return files[ref.identifier]; });
    const manifest = read('engine/qms-qdn-manifest.json');
    const withoutList = await loadCmsDataset(manifest, { fetchRef, now: NOW });
    expect(withoutList.pages.map((page: any) => page.slug)).toEqual(['engine-page']);
    expect(fetchRef.mock.calls.some(([ref]) => ref.identifier === 'engine-url-map')).toBe(false);
    const dataset = await loadCmsDataset(manifest, { fetchRef, now: NOW, denylist: denylist() });
    expect(dataset.pages).toHaveLength(0);
    expect(dataset.posts.length).toBe(withoutList.posts.length);
  });

  it('drops the excluded page from a cached fallback catalog as well', async () => {
    const cache = { state: 'ready', posts: [], pages: [{ id: 'wp-9509', slug: 'login', legacy: { oldUrl: MEMBERS_LOGIN } }, { id: 'wp-273538', slug: 'login', legacy: { oldUrl: 'https://example.org/login/' } }], notices: [] };
    const dataset = await loadCmsDataset(read('legacy/cr-qdn-manifest.json'), { fetchRef: async () => { throw new Error('offline'); }, now: NOW, cache, denylist: denylist() });
    expect(dataset.fromCache).toBe(true);
    expect(dataset.pages.map((page: any) => page.id)).toEqual(['wp-273538']);
  });

  it('never reads the excluded page into the dataset through the direct Publisher reader or catalog completion', async () => {
    const ref = { service: 'DOCUMENT', name: 'developer iffi', identifier: 'qms-nsabcdefghij-conabcdefghij' };
    const raw = {
      schema: 'qms-qdn-content@1', version: 1, id: 'src_wordpress_page-9509', content_type: 'page', publication_status: 'publish',
      title: 'Members login', qdn: ref, identity: { slug: 'login', canonical_url: MEMBERS_LOGIN, old_url: MEMBERS_LOGIN },
      dates: { published_at: '2014-02-19T11:44:49Z' }, body: { html: '<p>x</p>', text: 'x' }, media: [], terms: { categories: [], tags: [] }
    };
    const origins = new Set(['example.org']);
    expect(publishedContentItem(raw, ref, 'My Site', origins)).not.toBeNull();
    expect(publishedContentItem(raw, ref, 'My Site', origins, denylist())).toBeNull();
    const dataset = { posts: [{ id: 'old', legacy: { oldUrl: 'https://example.org/old/' }, contentRef: { service: 'DOCUMENT', name: 'My Site', identifier: 'old' } }], pages: [] };
    const direct = await readUnindexedPublisherContent({ dataset, names: ['developer iffi'], siteName: 'My Site', read: async () => raw, search: async () => [ref], denylist: denylist() });
    expect(direct.found).toHaveLength(0);
    const catalogItem: any = { id: 'res_page', type: 'page', slug: 'login', title: 'Login', excerpt: '', categoryIds: [], tagIds: [], publishedAt: null, contentRef: ref, legacy: null };
    const completed = await enrichCatalogPublisherItems({ items: [catalogItem], siteName: 'My Site', sourceOrigins: origins, read: async () => raw, denylist: denylist() });
    expect(completed.denied).toEqual(['res_page']);
    expect(catalogItem.publishedAt).toBeNull();
  });
});
