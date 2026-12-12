import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SiteContext } from '../src/components/SiteContext';
import { ShareLink } from '../src/components/ShareLink';
import { Layout } from '../src/components/Layout';
import { GalleryPage } from '../src/pages/GalleryPage';
import { cmsConfig } from '../src/config/cmsConfig';
import { siteShareUrl } from '../src/lib/shareLink.js';
import { parseHashRoute } from '../src/lib/routes.js';
import { siteTemplates } from '../src/templates/registry';
import { loadFixture, loadFixtureContent } from './support/fixtures';
import type { CmsDataset, LoadedContent } from '../src/types';

const config = { ...cmsConfig, deployment: { service: 'WEBSITE', name: 'My Site', identifier: 'default' } } as any;
const site = { siteName: 'My Site', readAloud: false, loadDownloads: async () => [], shareUrl: (route: string) => siteShareUrl(config, route) };
const at = (node: any) => render(<SiteContext.Provider value={site}>{node}</SiteContext.Provider>);
const clipboard = (writeText: any) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

let dataset: CmsDataset;
let about: LoadedContent;
beforeAll(async () => {
  dataset = (await loadFixture()).dataset;
  about = await loadFixtureContent(dataset.pages.find((item) => item.slug === 'about') as never);
});
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('copying an address', () => {
  it('copies the full address that opens the same place', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard(writeText);
    at(<ShareLink route="#/pages/downloads" target="this page" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share: copy the link to this page' }));
    await screen.findByRole('button', { name: /Share/ });
    expect((await screen.findAllByText('Link copied')).length).toBeGreaterThan(0);
    const url = writeText.mock.calls[0][0];
    expect(url).toBe('qortal://WEBSITE/My%20Site/index.html#/pages/downloads');
    expect(parseHashRoute(url.slice(url.indexOf('#')))).toEqual({ kind: 'page', slug: 'downloads' });
  });

  it('shows the address when the device refuses to copy', async () => {
    clipboard(vi.fn().mockRejectedValue(new Error('denied')));
    at(<ShareLink route="#/posts/a" target="this post" />);
    fireEvent.click(screen.getByRole('button'));
    expect((await screen.findByLabelText('Copy this link') as HTMLInputElement).value).toBe('qortal://WEBSITE/My%20Site/index.html#/posts/a');
  });

  it('is absent when the site name is unknown', () => {
    render(<ShareLink route="#/posts/a" target="this post" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shares whichever public page is open', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard(writeText);
    window.location.hash = '#/category/news?page=2';
    at(<Layout config={config} route={{ kind: 'category', slug: 'news', page: 2 }} viewer={null} templateVersion="t"><p>x</p></Layout>);
    fireEvent.click(screen.getByRole('button', { name: /^Share this page/ }));
    await screen.findAllByText('Link copied');
    expect(writeText).toHaveBeenCalledWith('qortal://WEBSITE/My%20Site/index.html#/category/news?page=2');
  });
});

describe('every design offers it', () => {
  for (const template of Object.values(siteTemplates)) {
    it(template.id + ': on a page and on every post of the list', () => {
      const page = dataset.pages.find((item) => item.slug === 'about')!;
      at(<template.Page dataset={dataset} item={page} content={about} loading={false} error="" onRetry={() => undefined} pageNumber={1} />);
      expect(screen.getByRole('button', { name: 'Share: copy the link to this page' })).toBeTruthy();
      cleanup();
      at(<template.Posts dataset={dataset} page={1} />);
      const titles = screen.getAllByRole('button', { name: /^Share: copy the link to “/ }).map((button) => button.getAttribute('aria-label'));
      expect(new Set(titles).size).toBe(titles.length);
      expect(titles.some((title) => title!.includes(dataset.posts[0].title))).toBe(true);
    });
  }

  it('galleries, in the list and opened', () => {
    const galleries = [{ id: 'g', slug: 'trip', title: 'Trip', description: '', images: [] }] as any;
    at(<GalleryPage galleries={galleries} />);
    expect(screen.getByRole('button', { name: 'Share: copy the link to “Trip”' })).toBeTruthy();
    cleanup();
    at(<GalleryPage galleries={galleries} slug="trip" />);
    expect(screen.getByRole('button', { name: 'Share: copy the link to this gallery' })).toBeTruthy();
  });
});
