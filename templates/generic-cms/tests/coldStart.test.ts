import { describe, expect, it } from 'vitest';
import { mapPool } from '../src/lib/pool.js';
import { newestContentRows } from '../src/lib/publisherContent.js';
import { cachedCatalogRead, clearCatalogReadCache } from '../src/lib/qortal.js';
import { readCatalogSnapshot, writeCatalogSnapshot, readSettingsCache, writeSettingsCache, CATALOG_SNAPSHOT_SCHEMA } from '../src/lib/collaborativeRepository.js';

function memoryStorage() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => (values.has(key) ? values.get(key)! : null),
    setItem: (key: string, value: string) => { values.set(key, String(value)); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size; }
  };
  return Object.assign(storage as Storage, { values });
}
const dataset = () => ({
  state: 'ready', source: 'qdn', site: { id: 's', title: 'Site', tagline: '', description: '', ownerName: 'Site', publicAuthor: '' },
  manifest: { large: 'x' }, editOverlay: { entries: [] }, generatedAt: null, loadedAt: '2026-12-10T00:00:00.000Z',
  notices: [{ code: 'n', level: 'info', message: 'old' }], availability: { posts: true, pages: true, categories: true, tags: true },
  posts: [{ id: 'p1', slug: 'p1', title: 'One' }], pages: [], categories: [], tags: [], media: [], urls: { bySourceUrl: {} }
});

describe('bounded request pool', () => {
  it('keeps item order and never exceeds the limit', async () => {
    let active = 0, peak = 0;
    const result = await mapPool([30, 5, 20, 1, 10, 2], 3, async (ms: number) => {
      active++; peak = Math.max(peak, active);
      await new Promise((done) => setTimeout(done, ms));
      active--; return ms * 2;
    });
    expect(result).toEqual([60, 10, 40, 2, 20, 4]);
    expect(peak).toBe(3);
  });
  it('starts the next read as soon as any read finishes', async () => {
    const started: number[] = [];
    await mapPool([50, 1, 1, 1], 2, async (ms: number, index: number) => { started.push(index); await new Promise((done) => setTimeout(done, ms)); });
    // A fixed batch of two would wait for the 50 ms read before starting item 2.
    expect(started).toEqual([0, 1, 2, 3]);
  });
  it('handles an empty list', async () => {
    expect(await mapPool([], 8, async () => 1)).toEqual([]);
  });
});

describe('direct content scan dedupe', () => {
  it('keeps only the newest copy of one source item across namespaces', () => {
    const rows = [
      { identifier: 'qms-nsaaaaaaaa-conabc', name: 'A', created: 1, updated: 5 },
      { identifier: 'qms-nsbbbbbbbb-conabc', name: 'A', created: 2, updated: 9 },
      { identifier: 'qms-nsaaaaaaaa-condef', name: 'A', created: 3 },
      { identifier: 'qms-cms-native-index', name: 'A', created: 4 }
    ];
    expect(newestContentRows(rows).map((row: { identifier: string }) => row.identifier)).toEqual(['qms-nsbbbbbbbb-conabc', 'qms-nsaaaaaaaa-condef']);
  });
});

describe('page-view catalog read cache', () => {
  it('shares one read between callers', async () => {
    clearCatalogReadCache();
    let reads = 0;
    const loader = async () => { reads++; return { ok: true }; };
    await Promise.all([cachedCatalogRead('k', loader), cachedCatalogRead('k', loader)]);
    await cachedCatalogRead('k', loader);
    expect(reads).toBe(1);
    clearCatalogReadCache();
    await cachedCatalogRead('k', loader);
    expect(reads).toBe(2);
  });
  it('never keeps a failed read', async () => {
    clearCatalogReadCache();
    let reads = 0;
    await expect(cachedCatalogRead('f', async () => { reads++; throw Error('cold'); })).rejects.toThrow('cold');
    await new Promise((done) => setTimeout(done, 0));
    expect(await cachedCatalogRead('f', async () => { reads++; return 'warm'; })).toBe('warm');
    expect(reads).toBe(2);
  });
});

describe('catalog snapshot', () => {
  it('round-trips display data only and marks it as cached', () => {
    const storage = memoryStorage();
    expect(writeCatalogSnapshot('Site', dataset(), storage)).toBe(true);
    const stored = JSON.parse([...storage.values.values()][0]);
    expect(stored.schema).toBe(CATALOG_SNAPSHOT_SCHEMA);
    expect(stored.dataset.manifest).toBeNull();
    expect(stored.dataset.editOverlay).toBeUndefined();
    const read = readCatalogSnapshot('site', storage)!;
    expect(read.posts[0].title).toBe('One');
    expect(read.fromCache).toBe(true);
    expect(read.loadingMore).toBe(true);
    expect(read.notices).toEqual([]);
  });
  it('rejects another site, a broken shape and error catalogs', () => {
    const storage = memoryStorage();
    writeCatalogSnapshot('Site', dataset(), storage);
    expect(readCatalogSnapshot('Other Site', storage)).toBeNull();
    const key = [...storage.values.keys()][0];
    storage.setItem(key, JSON.stringify({ schema: CATALOG_SNAPSHOT_SCHEMA, siteName: 'Site', dataset: { posts: 'x' } }));
    expect(readCatalogSnapshot('Site', storage)).toBeNull();
    storage.setItem(key, '{not json');
    expect(readCatalogSnapshot('Site', storage)).toBeNull();
    expect(writeCatalogSnapshot('Site', { ...dataset(), state: 'error' }, storage)).toBe(false);
  });
  it('skips a catalog too large for browser storage', () => {
    const storage = memoryStorage();
    const big = { ...dataset(), posts: [{ id: 'p', slug: 'p', title: 'x'.repeat(3100000) }] };
    expect(writeCatalogSnapshot('Site', big, storage)).toBe(false);
    expect(storage.values.size).toBe(0);
  });
});

describe('settings cache', () => {
  it('ignores a stored document that does not validate', () => {
    const storage = memoryStorage();
    writeSettingsCache('Site', { schema: 'forged' }, storage);
    expect(readSettingsCache('Site', storage)).toBeNull();
    writeSettingsCache('Site', null, storage);
    expect(storage.values.size).toBe(0);
  });
});
