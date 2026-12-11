import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCmsDataset } from '../src/lib/manifest.js';

const LEGACY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'legacy');
const read = (file: string) => JSON.parse(readFileSync(path.join(LEGACY, file), 'utf8'));
const files: Record<string, string> = {
  'cr-posts-index': 'posts-index.json',
  'cr-pages-index': 'pages-index.json',
  'cr-categories': 'categories.json',
  'cr-tags': 'tags.json',
  'cr-media-map': 'media-map.json'
};

function fetchRef(overrides: Record<string, unknown> = {}) {
  return async (ref: { identifier: string }) => {
    if (ref.identifier in overrides) {
      const value = overrides[ref.identifier];
      if (value instanceof Error) throw value;
      return value;
    }
    if (!files[ref.identifier]) throw new Error('not found');
    return read(files[ref.identifier]);
  };
}

describe('legacy cr-qdn taxonomy membership', () => {
  it('attaches legacy posts to their categories and tags by WordPress source id', async () => {
    const dataset = await loadCmsDataset(read('cr-qdn-manifest.json'), { fetchRef: fetchRef(), now: Date.parse('2026-09-02T00:00:00Z') });
    const post = dataset.posts.find((item: any) => item.slug === 'golden-post');
    expect(dataset.categories.map((term: any) => term.id)).toEqual(['news']);
    expect(post.categoryIds).toEqual(['news']);
    expect(post.tagIds).toEqual(['analysis']);
    // The term ids themselves are unchanged, so routes and saved edits keep working.
    expect(dataset.tags.map((term: any) => term.id)).toEqual(['analysis']);
  });

  it('keeps an unknown source id unchanged instead of attaching it to another term', async () => {
    const posts = read('posts-index.json');
    const entries = Array.isArray(posts) ? posts : posts.posts || posts.entries;
    entries[0].categories = [1, 999];
    const dataset = await loadCmsDataset(read('cr-qdn-manifest.json'), {
      fetchRef: fetchRef({ 'cr-posts-index': posts }),
      now: Date.parse('2026-09-02T00:00:00Z')
    });
    expect(dataset.posts[0].categoryIds).toEqual(['news', '999']);
  });

  it('leaves numeric ids as they are when the categories index is unavailable', async () => {
    const dataset = await loadCmsDataset(read('cr-qdn-manifest.json'), {
      fetchRef: fetchRef({ 'cr-categories': new Error('offline') }),
      now: Date.parse('2026-09-02T00:00:00Z')
    });
    expect(dataset.posts[0].categoryIds).toEqual(['1']);
    expect(dataset.posts[0].tagIds).toEqual(['analysis']);
  });
});
