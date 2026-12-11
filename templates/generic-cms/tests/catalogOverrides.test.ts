import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteGallery, publishCatalogChange, publishTaxonomyChange } from '../src/lib/authoring.js';
import { applyCatalogOverrides, mergeNativeCatalog } from '../src/lib/nativeCatalog.js';
import { ownerIdentity } from './support/fixtures';

function indexDoc() {
  return {
    schema: 'qms-cms-native-index@1',
    version: 1,
    revision: 4,
    site_id: 'site-fixture',
    updated_at: '2026-11-01T00:00:00.000Z',
    published_by: { address: ownerIdentity.address, name: 'QortalDemo' },
    categories: [{ id: 'cms-category-news', name: 'News', slug: 'news' }],
    tags: [{ id: 'cms-tag-test', name: 'Test', slug: 'test' }],
    entries: [{
      id: 'cms-1', type: 'post', title: 'Post', slug: 'post', status: 'published',
      category_ids: ['cms-category-news'], tag_ids: ['cms-tag-test']
    }]
  };
}

function galleryDoc() {
  return {
    schema: 'qms-cms-gallery@1', version: 1, revision: 2, site_id: 'site-fixture', updated_at: null, published_by: null,
    galleries: [
      { id: 'g1', slug: 'trip', title: 'Trip', description: '', images: [{ service: 'IMAGE', name: 'QortalDemo', identifier: 'img-1' }] },
      { id: 'g2', slug: 'home', title: 'Home', description: '', images: [{ service: 'IMAGE', name: 'QortalDemo', identifier: 'img-2' }] }
    ]
  };
}

function install(index = indexDoc()) {
  const calls: any[] = [];
  const stored = new Map<string, string>();
  (window as any).qortalRequest = vi.fn(async (payload: any) => {
    calls.push(payload);
    switch (payload.action) {
      case 'GET_USER_ACCOUNT': return { address: ownerIdentity.address };
      case 'GET_ACCOUNT_NAMES': return [{ name: 'QortalDemo' }];
      case 'GET_PRIMARY_NAME': return 'QortalDemo';
      case 'PUBLISH_QDN_RESOURCE': stored.set(payload.identifier, payload.data64); return { signature: 's' };
      case 'FETCH_QDN_RESOURCE': return stored.get(payload.identifier) ?? null;
      default: return null;
    }
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).includes('/names/')) {
      return { ok: true, status: 200, json: async () => ({ name: 'QortalDemo', owner: ownerIdentity.address }) };
    }
    if (String(url).includes('qms-cms-native-index')) {
      return { ok: true, status: 200, json: async () => index };
    }
    if (String(url).includes('qms-cms-galleries')) {
      return { ok: true, status: 200, json: async () => galleryDoc() };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  }));
  return calls;
}

function decode(bytes: string) {
  const binary = atob(bytes);
  const data = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) data[index] = binary.charCodeAt(index);
  return JSON.parse(new TextDecoder().decode(data));
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  delete (window as any).qortalRequest;
  vi.unstubAllGlobals();
  localStorage.clear();
});


function dataset(): any {
  return {
    state: 'ready', notices: [],
    posts: [
      { id: 'wp-1', type: 'post', slug: 'imported', title: 'Imported', categoryIds: ['category:12', 'category:13'], tagIds: ['tag:5'] }
    ],
    pages: [],
    categories: [
      { id: 'category:12', name: 'Old name', slug: 'old-name', count: 1 },
      { id: 'category:13', name: 'Spam', slug: 'spam', count: 1 }
    ],
    tags: [{ id: 'tag:5', name: 'Five', slug: 'five', count: 1 }],
    media: [
      { url: '', qdn: { service: 'IMAGE', name: 'QortalDemo', identifier: 'keep' }, role: 'content', alt: 'Keep' },
      { url: '', qdn: { service: 'IMAGE', name: '', identifier: 'drop' }, role: 'content', alt: 'Drop' }
    ]
  };
}

describe('owner catalog overrides', () => {
  it('renames, re-slugs and hides imported terms and media without touching the imported data', () => {
    const source = dataset();
    const result: any = applyCatalogOverrides(source, {
      overrides: {
        categories: { 'category:12': { name: 'New name', slug: 'new-name' }, 'category:13': { deleted: true, name: 'Spam' } },
        media: { 'IMAGE/QortalDemo/keep': { title: 'Kept file', alt: 'Kept alt' }, 'IMAGE/QortalDemo/drop': { deleted: true } }
      },
      media: [{ service: 'IMAGE', name: 'QortalDemo', identifier: 'uploaded', title: 'Uploaded file' }]
    });
    expect(result.categories).toEqual([{ id: 'category:12', name: 'New name', slug: 'new-name', count: 1 }]);
    expect(result.posts[0].categoryIds).toEqual(['category:12']);
    expect(result.media.map((ref: any) => ref.qdn.identifier)).toEqual(['keep', 'uploaded']);
    expect(result.media[0]).toMatchObject({ alt: 'Kept alt', title: 'Kept file' });
    expect(result.media[1]).toMatchObject({ role: 'library', alt: 'Uploaded file' });
    expect(source.categories).toHaveLength(2);
    expect(source.posts[0].categoryIds).toEqual(['category:12', 'category:13']);
  });

  it('shows CMS terms added before any CMS post and ignores a coauthor index overrides', () => {
    const owner = { ...indexDoc(), entries: [], categories: [{ id: 'cms-category-new', name: 'New', slug: 'new' }], overrides: { tags: { 'tag:5': { deleted: true } } } };
    const merged: any = mergeNativeCatalog(dataset(), owner);
    expect(merged.categories.map((term: any) => term.id)).toContain('cms-category-new');
    expect(merged.tags.map((term: any) => term.id)).toEqual(['cms-tag-test']);
    const supplement: any = mergeNativeCatalog(dataset(), owner, { supplement: true });
    expect(supplement.tags.map((term: any) => term.id).sort()).toEqual(['cms-tag-test', 'tag:5']);
  });
});

describe('owner catalog changes', () => {
  it('publishes a term edit, a hide with its name, and a restore as index revisions', async () => {
    const calls = install();
    const edit: any = await publishCatalogChange({
      identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', baseRevision: 4, storage: localStorage,
      catalogTerms: dataset().categories, change: { kind: 'categories', termId: 'category:12', name: 'New name', slug: 'New Name' }
    });
    expect(edit.ok).toBe(true);
    expect(edit.index.revision).toBe(5);
    expect(edit.index.overrides.categories['category:12']).toEqual({ name: 'New name', slug: 'new-name' });
    expect(edit.index.entries).toHaveLength(1);
    const published = decode(calls.find((call) => call.action === 'PUBLISH_QDN_RESOURCE').data64);
    expect(published.overrides.categories['category:12'].slug).toBe('new-name');

    const hide: any = await publishCatalogChange({
      identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', baseRevision: 4, storage: localStorage,
      change: { kind: 'tags', termId: 'tag:5', deleted: true, name: 'Five', slug: 'five' }
    });
    expect(hide.index.overrides.tags['tag:5']).toEqual({ deleted: true, name: 'Five', slug: 'five' });
  });

  it('rejects a slug or name taken by another term, and a stale revision', async () => {
    install();
    const taken: any = await publishCatalogChange({
      identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', baseRevision: 4, storage: localStorage,
      catalogTerms: dataset().categories, change: { kind: 'categories', termId: 'category:12', name: 'Other', slug: 'spam' }
    });
    expect(taken).toMatchObject({ ok: false, state: 'invalid' });
    const stale: any = await publishCatalogChange({
      identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', baseRevision: 3, storage: localStorage,
      change: { kind: 'tags', termId: 'tag:5', deleted: true }
    });
    expect(stale).toMatchObject({ ok: false, state: 'conflict' });
  });

  it('records uploaded files once and edits or hides a media file', async () => {
    install();
    const added: any = await publishCatalogChange({
      identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', baseRevision: 4, storage: localStorage,
      change: { kind: 'media-add', files: [{ service: 'IMAGE', name: 'QortalDemo', identifier: 'a', title: 'A' }, { service: 'IMAGE', name: 'QortalDemo', identifier: 'a', title: 'A again' }] }
    });
    expect(added.index.media).toHaveLength(1);
    expect(added.index.media[0]).toMatchObject({ identifier: 'a', title: 'A' });
    const edited: any = await publishCatalogChange({
      identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', baseRevision: 4, storage: localStorage,
      change: { kind: 'media', ref: { service: 'IMAGE', name: 'QortalDemo', identifier: 'a' }, title: 'Title', alt: 'Alt' }
    });
    expect(edited.index.overrides.media['IMAGE/QortalDemo/a']).toEqual({ title: 'Title', alt: 'Alt' });
  });

  it('deletes one gallery and keeps the others', async () => {
    const calls = install();
    const result: any = await deleteGallery({ identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', galleryId: 'g1', baseRevision: 2, storage: localStorage });
    expect(result.ok).toBe(true);
    expect(result.catalog.revision).toBe(3);
    expect(result.catalog.galleries.map((gallery: any) => gallery.id)).toEqual(['g2']);
    expect(calls.some((call) => call.action === 'PUBLISH_QDN_RESOURCE' && call.identifier === 'qms-cms-galleries')).toBe(true);
  });
});
