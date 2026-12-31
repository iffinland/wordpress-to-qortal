import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ContentHtml } from '../src/components/ContentHtml';
import { SiteFooter } from '../src/components/SiteFooter';
import { Layout } from '../src/components/Layout';
import { cmsConfig } from '../src/config/cmsConfig';
import { socialAccount } from '../src/lib/postSocial.js';
import { requestActiveAccount, requestQortal, resolveViewerIdentity } from '../src/lib/qortal.js';

const MINUTE = 60 * 1000;
const NAME = 'My Site';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (window as any).qortalRequest;
  delete (window as any)._qdnContext;
  delete (window as any)._qdnName;
});

describe('waiting for the account dialog in Hub', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ name: NAME, owner: 'Q1' }) })));
  });

  /** Hub answers GET_USER_ACCOUNT only after the given time. */
  function hub(delayMs: number) {
    const request = vi.fn((payload: any) => {
      if (payload.action === 'GET_USER_ACCOUNT') return new Promise((resolve) => setTimeout(() => resolve({ address: 'Q1', name: NAME }), delayMs));
      return Promise.resolve(payload.action === 'GET_ACCOUNT_NAMES' ? [{ name: NAME }] : payload.action === 'GET_PRIMARY_NAME' ? NAME : null);
    });
    (window as any).qortalRequest = request;
    return request;
  }

  it('recognizes an owner who answers after four minutes', async () => {
    hub(4 * MINUTE);
    (window as any)._qdnName = 'My%20Site';
    const identity = resolveViewerIdentity({ qdnName: NAME }) as Promise<any>;
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    expect((await identity).owner).toBe(true);
  });

  it('lets a like or comment continue after four minutes', async () => {
    hub(4 * MINUTE);
    const account = socialAccount();
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    expect(await account).toEqual({ name: NAME, address: 'Q1' });
  });

  it('gives up when Hub never answers, and can ask again', async () => {
    const request = hub(60 * MINUTE);
    const first = requestActiveAccount() as Promise<any>;
    await vi.advanceTimersByTimeAsync(6 * MINUTE);
    expect((await first).ok).toBe(false);
    void requestActiveAccount();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('opens one dialog for callers that ask together, and a new one later', async () => {
    const request = hub(MINUTE);
    const both = Promise.all([requestActiveAccount(), socialAccount()]);
    await vi.advanceTimersByTimeAsync(MINUTE);
    await both;
    const asked = () => request.mock.calls.filter(([payload]) => payload.action === 'GET_USER_ACCOUNT').length;
    expect(asked()).toBe(1);
    void requestActiveAccount();
    expect(asked()).toBe(2);
  });

  it('shares a refusal without asking again', async () => {
    const request = vi.fn(async () => { throw new Error('User declined request'); });
    (window as any).qortalRequest = request;
    const [a, b] = await Promise.all([requestActiveAccount(), requestActiveAccount()]) as any[];
    expect([a.ok, b.ok]).toEqual([false, false]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('still stops other requests after one minute', async () => {
    (window as any).qortalRequest = () => new Promise(() => {});
    const result = requestQortal({ action: 'GET_ACCOUNT_NAMES', address: 'Q1' }).catch((error: Error) => error.message);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(await result).toContain('timed out');
  });
});

describe('links to names with a space', () => {
  const link = 'qortal://APP/My%20Site';
  const onDocument = vi.fn();
  const request = vi.fn(async (_payload: any) => true);
  beforeEach(() => {
    onDocument.mockReset(); request.mockClear();
    (window as any).qortalRequest = request;
    // Core's own link handler listens here.
    document.addEventListener('click', onDocument);
  });
  afterEach(() => document.removeEventListener('click', onDocument));

  const places: Array<[string, () => HTMLElement]> = [
    ['an article', () => { render(<ContentHtml html={`<p><a href="${link}">Open</a></p>`} />); return screen.getByRole('link', { name: 'Open' }); }],
    ['the footer', () => { render(<SiteFooter config={cmsConfig} />); return screen.getByRole('link'); }],
    ['the site menu', () => { render(<Layout config={{ ...cmsConfig, navigation: [...cmsConfig.navigation, { label: 'Open', href: link }] }} route={{ kind: 'home' } as any} viewer={null} templateVersion="test">x</Layout>); return screen.getByRole('link', { name: 'Open' }); }]
  ];

  it.each(places)('are opened once from %s', (_place, open) => {
    fireEvent.click(open());
    expect(request.mock.calls.map(([payload]) => payload.action)).toEqual(['OPEN_NEW_TAB']);
    expect(onDocument).not.toHaveBeenCalled();
  });

  it.each(places)('are left to Core on a public gateway from %s', (_place, open) => {
    (window as any)._qdnContext = 'gateway';
    fireEvent.click(open());
    expect(request).not.toHaveBeenCalled();
    expect(onDocument).toHaveBeenCalledTimes(1);
  });
});
