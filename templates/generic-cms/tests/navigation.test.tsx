import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const state = vi.hoisted(() => {
  function make(kind: 'ready' | 'error' | 'partial') {
    const post = {
      id: 'cms-first', type: 'post', title: 'First post', slug: 'first-post', status: 'published',
      excerpt: 'First CMS post', categoryIds: [], tagIds: [],
      createdAt: '2026-11-14T00:00:00.000Z', updatedAt: '2026-11-14T00:00:00.000Z', publishedAt: '2026-11-14T00:00:00.000Z',
      contentRef: { service: 'DOCUMENT', name: 'QortalMigrationStudio', identifier: 'cms-first' },
      featuredImageRef: null, featuredImageUrl: null, featuredImageAlt: null, featuredImageSource: null,
      slugAliases: [], originalSlug: null, sourceKind: 'cms-authored', native: true, legacy: null
    };
    const page = {
      id: 'cms-files', type: 'page', title: 'Files', slug: 'files', status: 'published',
      excerpt: 'Files page', categoryIds: [], tagIds: [],
      createdAt: '2026-11-14T00:00:00.000Z', updatedAt: '2026-11-14T00:00:00.000Z', publishedAt: '2026-11-14T00:00:00.000Z',
      contentRef: { service: 'DOCUMENT', name: 'QortalMigrationStudio', identifier: 'cms-files' },
      featuredImageRef: null, featuredImageUrl: null, featuredImageAlt: null, featuredImageSource: null,
      slugAliases: [], originalSlug: null, sourceKind: 'cms-authored', native: true, legacy: null
    };
    return {
      state: kind,
      source: 'qdn',
      site: { id: 'site-fixture', title: 'Fixture Site', tagline: '', description: '', ownerName: 'QortalDemo', publicAuthor: 'Owner' },
      manifest: null,
      generatedAt: null,
      loadedAt: '2026-11-15T00:00:00.000Z',
      message: kind === 'error' ? 'CMS native index is invalid: Native index site identity does not match this CMS configuration.' : '',
      notices: kind === 'error'
        ? [{ code: 'catalog-unavailable', level: 'error', message: 'CMS native index is invalid.' }]
        : kind === 'partial'
          ? [{ code: 'catalog-import-unavailable', level: 'warning', message: 'The imported WordPress catalog is unavailable (No CMS catalog manifest could be read). CMS-authored content is shown from the published native index.' }]
          : [],
      availability: { posts: kind !== 'error', pages: kind !== 'error', categories: kind !== 'error', tags: kind !== 'error' },
      posts: kind !== 'error' ? [post] : [],
      pages: kind !== 'error' ? [page] : [],
      categories: [],
      tags: [],
      media: [],
      urls: { bySourceUrl: {} }
    };
  }
  const api: any = {
    dataset: make('ready'),
    make,
    repo: {
      loadDataset: async () => api.dataset,
      loadGalleries: async () => ({ ok: true, catalog: { schema: 'qms-cms-gallery@1', version: 1, revision: 0, galleries: [] }, errors: [] }),
      loadCatalogItems: async () => [],
      findPost: async (slug: string) => api.dataset.posts.find((item: any) => item.slug === slug) || null,
      findPage: async (slug: string) => api.dataset.pages.find((item: any) => item.slug === slug) || null,
      loadContent: async (item: any) => ({ title: item.title, html: '<p>' + item.title + ' body</p>', excerptHtml: '', media: [], modifiedAt: null, author: 'Owner' }),
      loadSearchIndex: async () => ({ ok: true, state: 'ready', entries: [], updatedAt: null, notices: [] })
    }
  };
  return api;
});

vi.mock('../src/lib/repository.js', () => ({ createCmsRepository: () => state.repo }));

import { App } from '../src/App';

function navigate(hash: string) {
  window.location.hash = hash;
  window.dispatchEvent(new Event('hashchange'));
}

beforeEach(() => {
  state.dataset = state.make('ready');
  window.location.hash = '#/';
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.location.hash = '';
});

describe('public navigation through the rendered application', () => {
  it('opens Home, Posts, Archive, Search, Files and Admin with valid CMS data', async () => {
    render(<App />);
    await screen.findByText('Latest posts');

    const postsLink = screen.getByRole('link', { name: 'Posts' });
    expect(postsLink.getAttribute('href')).toBe('#/posts');
    fireEvent.click(postsLink);
    navigate('#/posts');
    await screen.findByRole('heading', { name: 'Posts' });
    expect(screen.getByText('First post')).toBeTruthy();

    navigate('#/archive');
    await screen.findByRole('heading', { name: 'All years' });

    navigate('#/search');
    await screen.findByRole('heading', { name: 'Search' });
    expect(screen.getByLabelText('Search published content')).toBeTruthy();

    navigate('#/pages/files');
    await screen.findByRole('heading', { name: 'Files' });
    expect(screen.getByText(/Files body/)).toBeTruthy();

    navigate('#/');
    await screen.findByText('Latest posts');

    navigate('#/admin');
    await screen.findByText('Access denied', {}, { timeout: 10000 });
    expect(screen.getByRole('link', { name: /Go to the site/ })).toBeTruthy();
  }, 20000);

  it('hides the global catalog and config warnings on working public pages', async () => {
    state.dataset = state.make('partial');
    render(<App />);
    await screen.findByText('Latest posts');
    expect(screen.getByText('First post')).toBeTruthy();
    expect(screen.queryByText('Part of the catalog is unavailable')).toBeNull();
    expect(screen.queryByText(/Runtime CMS configuration is unavailable/)).toBeNull();

    navigate('#/posts');
    await screen.findByRole('heading', { name: 'Posts' });
    expect(screen.queryByText('Part of the catalog is unavailable')).toBeNull();

    navigate('#/posts/first-post');
    await screen.findByRole('heading', { name: 'First post' });
    expect(screen.queryByText('Part of the catalog is unavailable')).toBeNull();

    navigate('#/pages/files');
    await screen.findByRole('heading', { name: 'Files' });
    expect(screen.queryByText('Part of the catalog is unavailable')).toBeNull();

    // Diagnostics stay available in Admin instead of occupying public pages.
    navigate('#/admin');
    await screen.findByText('Access denied', {}, { timeout: 10000 });
    await waitFor(() => expect(screen.getByText(/public content connection could not be resolved/)).toBeTruthy());
  });

  it('does not turn an information notice into a public warning', async () => {
    state.dataset = { ...state.make('partial'), notices: [{ code: 'publisher-content-discovered', level: 'info', message: 'Loaded 2 additional published Publisher item(s) directly from QDN.' }] };
    render(<App />);
    await screen.findByText('Latest posts');
    expect(screen.queryByText('Part of the catalog is unavailable')).toBeNull();
    expect(screen.queryByText(/additional published Publisher item/)).toBeNull();
  });

  it('opens a page that a shared link names as a post', async () => {
    window.location.hash = '#/posts/files';
    render(<App />);
    expect(await screen.findByText(/Files body/)).toBeTruthy();
    expect(window.location.hash).toBe('#/pages/files');
  });

  it('keeps navigation usable and shows honest route states when the catalog fails', async () => {
    state.dataset = state.make('error');
    render(<App />);
    await screen.findByText(/Native index site identity does not match/);
    expect(screen.getAllByText('The catalog could not be loaded').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('link', { name: 'Posts' }));
    navigate('#/posts');
    await screen.findByText('Posts are unavailable');

    navigate('#/archive');
    await screen.findByText('Posts are unavailable');

    navigate('#/pages/files');
    await screen.findByText('Pages are unavailable');

    expect(screen.getByRole('link', { name: 'Home' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
