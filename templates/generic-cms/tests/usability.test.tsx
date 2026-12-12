import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Layout } from '../src/components/Layout';
import { cmsConfig } from '../src/config/cmsConfig';
import { QORTAL_COMMUNITY_CHAT_LINK } from '../src/lib/links.js';
import { ownerIdentity } from './support/fixtures';

function renderLayout(config = cmsConfig) {
  return render(
    <Layout config={config} route={{ kind: 'home' }} viewer={ownerIdentity} templateVersion="test">
      <p>Body</p>
    </Layout>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

describe('Back to Top control', () => {
  it('appears only after the reader has scrolled and returns focus to main', () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    renderLayout();
    expect(screen.queryByRole('button', { name: 'Back to top' })).toBeNull();

    Object.defineProperty(window, 'scrollY', { value: 1600, configurable: true });
    fireEvent.scroll(window);
    const button = screen.getByRole('button', { name: 'Back to top' });
    fireEvent.click(button);

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: expect.any(String) });
    expect(document.activeElement && document.activeElement.id).toBe('main-content');
  });
});

describe('optional community chat navigation', () => {
  const config = {
    ...cmsConfig,
    navigation: [
      { label: 'Home', href: '#/' },
      { label: 'Community chat', href: QORTAL_COMMUNITY_CHAT_LINK }
    ]
  };

  it('renders one contact action and no duplicate anchor', () => {
    renderLayout(config as typeof cmsConfig);
    const button = screen.getByRole('button', { name: 'Community chat' });
    expect(button).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Community chat' })).toBeNull();
  });

  it('shows the documented link when Hub cannot be reached', async () => {
    renderLayout(config as typeof cmsConfig);
    fireEvent.click(screen.getByRole('button', { name: 'Community chat' }));
    expect(await screen.findByText(QORTAL_COMMUNITY_CHAT_LINK, { selector: 'code' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy chat link' })).toBeTruthy();
  });

  describe('when Hub refuses a group link from a site', () => {
    const member = vi.fn();
    const request = vi.fn();
    const open = async () => {
      vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => (String(url).includes('/groups/member/') ? member() : { groupId: 127, groupName: 'General chat' }) })));
      request.mockReset().mockImplementation(async (payload: any) => { if (payload.action === 'OPEN_NEW_TAB') throw new Error('Invalid qortal link'); return true; });
      (window as any).qortalRequest = request;
      renderLayout(config as typeof cmsConfig);
      fireEvent.click(screen.getByRole('button', { name: 'Community chat' }));
      await screen.findByText('“General chat”');
    };
    afterEach(() => { delete (window as any).qortalRequest; });

    it('keeps the page, names the group and lets Hub ask about joining', async () => {
      member.mockReturnValue([]);
      const before = window.location.href;
      await open();
      expect(window.location.href).toBe(before);
      fireEvent.click(screen.getByRole('button', { name: 'Join the group' }));
      await screen.findByText(/Request sent/);
      expect(request).toHaveBeenCalledWith(expect.objectContaining({ action: 'JOIN_GROUP', groupId: 127 }));
      expect(screen.queryByRole('button', { name: 'Join the group' })).toBeNull();
    });

    it('does not offer joining to a member', async () => {
      member.mockReturnValue([{ groupId: 127 }]);
      await open();
      expect(await screen.findByText(/You are in this group/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Join the group' })).toBeNull();
    });
  });
});
