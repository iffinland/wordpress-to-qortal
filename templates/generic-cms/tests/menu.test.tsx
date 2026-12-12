import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SettingsPanel } from '../src/pages/admin/SettingsPanel';
import { Layout } from '../src/components/Layout';
import { cmsConfig } from '../src/config/cmsConfig';
import { buildSettingsDocument, mergeSettingsIntoConfig, readSettingsDocument } from '../src/lib/settings.js';
import { ownerIdentity } from './support/fixtures';

const config: any = { ...cmsConfig, navigation: [{ label: 'Home', href: '#/' }, { label: 'Posts', href: '#/posts' }, { label: 'Search', href: '#/search' }, { label: 'About', href: '#/pages/about' }] };
const has = { hasGalleries: true, hasVideos: true };

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 }))); });
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

/** Opens Appearance → Menus, with the draft read back through Preview draft. */
function openMenus(panelConfig = config, remoteSettings: unknown = null) {
  const onPreview = vi.fn();
  render(<SettingsPanel view="menus" {...has} config={panelConfig} identity={ownerIdentity} qdnName="Example" siteId="site" remoteSettings={remoteSettings} onPreview={onPreview} onPublished={() => undefined} />);
  return () => { fireEvent.click(screen.getByRole('button', { name: /Preview draft/ })); return onPreview.mock.calls[onPreview.mock.calls.length - 1][0]; };
}
const rows = () => screen.getAllByLabelText('Label').map((input) => (input as HTMLInputElement).value);
function publicMenu(siteConfig: any) {
  cleanup();
  render(<Layout config={siteConfig} route={{ kind: 'home' }} viewer={null} templateVersion="1" {...has}>x</Layout>);
  return within(screen.getByRole('navigation', { name: 'Primary' })).getAllByRole('link').map((link) => link.textContent);
}
async function publish(draft: any) {
  const read = readSettingsDocument(await buildSettingsDocument({ draft, identity: ownerIdentity }));
  expect(read.errors).toEqual([]);
  return read.settings as any;
}

describe('links the CMS adds to the menu by itself', () => {
  it('shows the owner the same list as visitors', () => {
    openMenus();
    const shown = rows();
    expect(shown).toEqual(['Home', 'Posts', 'Search', 'About', 'Gallery', 'Videos']);
    expect(publicMenu(config)).toEqual(shown);
  });

  it('moves Gallery like any other item', async () => {
    const draft = openMenus();
    fireEvent.click(screen.getByRole('button', { name: 'Move Gallery up' }));
    const settings = await publish(draft());
    expect(publicMenu(mergeSettingsIntoConfig(config, settings))).toEqual(['Home', 'Posts', 'Search', 'Gallery', 'About', 'Videos']);
  });

  it('keeps a removed link away until it is added again', async () => {
    const draft = openMenus();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[rows().indexOf('Gallery')]);
    expect(rows()).not.toContain('Gallery');
    const settings = await publish(draft());
    const merged = mergeSettingsIntoConfig(config, settings);
    expect(publicMenu(merged)).toEqual(['Home', 'Posts', 'Search', 'About', 'Videos']);

    cleanup();
    const again = openMenus(merged, settings);
    expect(rows()).not.toContain('Gallery');
    fireEvent.click(screen.getByRole('button', { name: 'Add navigation item' }));
    const targets = screen.getAllByLabelText('Target');
    fireEvent.change(targets[targets.length - 1], { target: { value: '#/gallery' } });
    const republished = await publish(again());
    expect(republished.appearance.hiddenMenuLinks).toBeUndefined();
    expect(publicMenu(mergeSettingsIntoConfig(merged, republished))).toContain('Gallery');
  });
});
