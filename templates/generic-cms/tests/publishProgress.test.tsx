import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { publishBatch, readPending, recordPending, resourceKey, serialiseJsonDocument } from '../src/lib/publish.js';
import { readPublishStatus, summarizeProgress } from '../src/lib/publishStatus.js';
import { sha256Hex } from '../src/lib/qortal.js';
import { PublicationActivity } from '../src/components/PublicationActivity';
import { PublishProgress } from '../src/components/PublishProgress';
import { EditorPage } from '../src/pages/admin/EditorPage';
import { useCatalogAdmin } from '../src/pages/admin/useCatalogAdmin';
import { CatalogDialog } from '../src/pages/admin/CatalogDialog';
import { VIDEOS } from '../src/lib/videos.js';
import { normalizeContentPayload } from '../src/lib/manifest.js';
import { loadFixture, ownerIdentity } from './support/fixtures';
import type { CmsContentItem, CmsDataset } from '../src/types';

const publishNative = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/authoring.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/authoring.js')>()),
  publishNativePostDraft: publishNative
}));

/** What Hub sends to the app while it publishes. */
const hubSays = (identifier: string, extra: Record<string, unknown> = {}, service = 'DOCUMENT') => window.dispatchEvent(new MessageEvent('message', {
  data: { action: 'PUBLISH_STATUS', publishLocation: { name: encodeURIComponent('QortalDemo'), identifier: encodeURIComponent(identifier), service }, processed: false, requestedHandler: 'UI', ...extra }
}));

/** A Hub whose batch request stays open until the test answers it. */
function installHub() {
  const calls: any[] = [];
  const onQdn = new Map<string, string>();
  let answer: (value: unknown) => void = () => undefined;
  let refuse: (error: Error) => void = () => undefined;
  let sent: any[] = [];
  (window as any).qortalRequest = vi.fn((payload: any) => {
    calls.push(payload);
    switch (payload.action) {
      case 'GET_USER_ACCOUNT': return Promise.resolve({ address: ownerIdentity.address });
      case 'GET_ACCOUNT_NAMES': return Promise.resolve([{ name: 'QortalDemo' }]);
      case 'GET_PRIMARY_NAME': return Promise.resolve('QortalDemo');
      case 'GET_QDN_RESOURCE_STATUS': return Promise.resolve({ status: onQdn.has(payload.identifier) ? 'READY' : 'NOT_FOUND' });
      case 'FETCH_QDN_RESOURCE': return Promise.resolve(onQdn.get(payload.identifier) ?? null);
      case 'PUBLISH_MULTIPLE_QDN_RESOURCES':
        sent = payload.resources;
        return new Promise((resolve, reject) => { answer = resolve; refuse = reject; });
      default: return Promise.resolve(null);
    }
  });
  return {
    calls, onQdn,
    arrive: (identifier: string) => onQdn.set(identifier, sent.find((item) => item.identifier === identifier).data64 || 'file'),
    answer: (value: unknown = [{ signature: 's' }]) => answer(value),
    refuse: (message: string) => refuse(new Error(message)),
    asked: () => calls.filter((call) => call.action === 'PUBLISH_MULTIPLE_QDN_RESOURCES').length
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/names/')
    ? { ok: true, status: 200, json: async () => ({ name: 'QortalDemo', owner: ownerIdentity.address }) }
    : { ok: false, status: 404, json: async () => ({}) }));
});
afterEach(() => { cleanup(); delete (window as any).qortalRequest; vi.unstubAllGlobals(); localStorage.clear(); publishNative.mockReset(); });

const resources = () => [
  { stage: 'content', identifier: 'res a', document: { a: 1 } },
  { stage: 'index', identifier: 'res-b', document: { b: 2 } }
];
function start(hub: ReturnType<typeof installHub>, extra: any = {}) {
  const seen: Array<{ rows: any[]; published: boolean }> = [];
  const result = publishBatch({
    identity: ownerIdentity, name: 'QortalDemo', storage: localStorage, verifyTimeoutMs: 800, resources: resources(),
    onProgress: ((rows: any[], info: any) => seen.push({ rows, published: info.published })) as any, ...extra
  });
  return { seen, result, last: () => seen[seen.length - 1], approved: () => waitFor(() => expect(hub.asked()).toBe(1)) };
}

describe('progress messages from Hub', () => {
  it('reads a status message and ignores every other message', () => {
    expect(readPublishStatus({ action: 'PUBLISH_STATUS', publishLocation: { name: 'My%20Site', identifier: 'a%2Fb', service: 'VIDEO' }, chunks: 2, totalChunks: 5 }))
      .toEqual({ service: 'VIDEO', name: 'My Site', identifier: 'a/b', chunks: 2, totalChunks: 5, retry: false, processed: false });
    expect(readPublishStatus({ action: 'THEME_CHANGED' })).toBeNull();
    expect(readPublishStatus({ action: 'PUBLISH_STATUS' })).toBeNull();
    expect(readPublishStatus('text')).toBeNull();
  });

  it('measures the total by file size, not by the number of resources', () => {
    const rows = [
      { state: 'sending', file: true, size: 98 * 1024 * 1024, chunks: 10, totalChunks: 20 },
      { state: 'remote-verified' }, { state: 'queued' }
    ];
    const summary = summarizeProgress(rows as any);
    expect(summary).toMatchObject({ total: 3, sent: 1, verified: 1, started: true });
    expect(summary.percent).toBeGreaterThan(40);
    expect(summary.percent).toBeLessThan(50);
  });

  it('shows the file bar, a retry and the final states', () => {
    render(<PublishProgress rows={[
      { stage: 'attachment', identifier: 'f', state: 'sending', file: true, label: 'movie.mp4', size: 10 * 1024 * 1024, chunks: 1, totalChunks: 2 },
      { stage: 'attachment', identifier: 'g', state: 'sending', file: true, label: 'other.zip', size: 5, chunks: 1, totalChunks: 2, retry: true },
      { stage: 'index', identifier: 'i', state: 'verifying' }
    ]} />);
    expect(screen.getByRole('progressbar', { name: 'movie.mp4' }).getAttribute('aria-valuenow')).toBe('50');
    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items[0]).toContain('50% of 10.0 MB');
    expect(items[1]).toContain('trying again');
    expect(items[2]).toBe('Post list: sent, checking…');
  });
});

describe('checking while Hub is still sending', () => {
  it('verifies a resource as soon as the node took it and then reports that everything is sent', async () => {
    const hub = installHub();
    const run = start(hub);
    await run.approved();
    hubSays('res a', { chunks: 1, totalChunks: 1 });
    expect(run.last().rows.map((row) => row.state)).toEqual(['sending', 'queued']);
    hub.arrive('res a');
    hubSays('res a', { processed: true });
    await waitFor(() => expect(run.last().rows.map((row) => row.state)).toEqual(['remote-verified', 'queued']));
    expect(run.last().published).toBe(false);
    expect(readPending(localStorage).map((entry: any) => entry.identifier)).toEqual(['res-b']);

    hub.answer();
    await waitFor(() => expect(run.last().published).toBe(true));
    expect(run.last().rows.map((row) => row.state)).toEqual(['remote-verified', 'verifying']);
    hub.arrive('res-b');
    expect((await run.result).ok).toBe(true);
    expect(hub.asked()).toBe(1);
    expect(readPending(localStorage)).toHaveLength(0);
  });

  it('checks again after Hub finished when the early check ran out of time', async () => {
    const hub = installHub();
    const run = start(hub, { verifyTimeoutMs: 100 });
    await run.approved();
    hubSays('res a', { processed: true });
    await new Promise((resolve) => setTimeout(resolve, 900));
    hub.arrive('res a'); hub.arrive('res-b');
    hub.answer();
    expect((await run.result).ok).toBe(true);
  });

  it('keeps what arrived when the request ends without an answer, and never resends', async () => {
    const hub = installHub();
    const run = start(hub);
    await run.approved();
    hub.arrive('res a');
    hubSays('res a', { processed: true });
    // Looks like a refusal, but the node already took one resource.
    hub.refuse('Request cancelled');
    const result: any = await run.result;
    expect(result.state).toBe('ambiguous');
    expect(result.results.map((row: any) => row.state)).toEqual(['remote-verified', 'ambiguous']);
    expect(readPending(localStorage).map((entry: any) => entry.identifier)).toEqual(['res-b']);
    expect(hub.asked()).toBe(1);
  });

  it('does not call it published when Hub reports a failed resource', async () => {
    const hub = installHub();
    const run = start(hub);
    await run.approved();
    hub.arrive('res a');
    hub.answer({ error: { unsuccessfulPublishes: [{ identifier: 'res-b' }] } });
    const result: any = await run.result;
    expect(result.state).toBe('partial');
    expect(run.seen.every((entry) => !entry.published)).toBe(true);
  });
});

describe('an unconfirmed earlier change', () => {
  const key = resourceKey('DOCUMENT', 'QortalDemo', 'list');
  const park = async (hub: ReturnType<typeof installHub>, arrived: boolean) => {
    const bytes = serialiseJsonDocument({ revision: 4, items: ['old'] });
    recordPending(localStorage, { key, service: 'DOCUMENT', name: 'QortalDemo', identifier: 'list', sha256: await sha256Hex(bytes) });
    if (arrived) hub.onQdn.set('list', btoa(String.fromCharCode(...bytes)));
  };
  const publish = (hub: any, revision: number) => start(hub, { resources: [{ stage: 'catalog', identifier: 'list', document: { revision, items: ['new'] } }] });

  it('still blocks other content while it has not arrived', async () => {
    const hub = installHub(); await park(hub, false);
    expect((await publish(hub, 5).result).state).toBe('ambiguous');
    expect(hub.asked()).toBe(0);
    expect(readPending(localStorage)).toHaveLength(1);
  });
  it('lets a change built on it go out once it has arrived', async () => {
    const hub = installHub(); await park(hub, true);
    const run = publish(hub, 5);
    await run.approved();
    hub.arrive('list'); hub.answer();
    expect((await run.result).ok).toBe(true);
  });
  it('asks to reload when the new change was built on an older list', async () => {
    const hub = installHub(); await park(hub, true);
    const result: any = await publish(hub, 4).result;
    expect(result.state).toBe('conflict');
    expect(result.message).toContain('Nothing was sent');
    expect(hub.asked()).toBe(0);
  });
});

// Each case runs the whole editor, which takes seconds on a busy machine.
describe('closing the window while the check goes on', { timeout: 20000 }, () => {
  let dataset: CmsDataset;
  let hello: any;
  beforeAll(async () => {
    dataset = (await loadFixture()).dataset;
    hello = (await import('../fixtures/content/post-hello.json')).default;
  });

  const rows = (state: string) => [{ stage: 'content', identifier: 'c', state }, { stage: 'index', identifier: 'i', state }];
  async function publishAndClose() {
    let finish: (value: unknown) => void = () => undefined;
    let report: any;
    publishNative.mockImplementation((options: any) => { report = options.onProgress; return new Promise((resolve) => { finish = resolve; }); });
    const item = dataset.posts.find((entry) => entry.id === 'post-hello') as CmsContentItem;
    const onRefresh = vi.fn();
    const view = (
      <><PublicationActivity /><EditorPage identity={ownerIdentity} name="QortalDemo" siteId="site-fixture" galleries={[]} onRefresh={onRefresh}
        dataset={{ ...dataset, posts: [...dataset.posts, { ...item, id: 'cms-1', native: true, title: 'CMS existing', slug: 'cms-existing', legacy: undefined }] }}
        loadContent={async (entry) => normalizeContentPayload(hello, entry) as any} /></>
    );
    const page = render(view);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit CMS existing' }));
    await screen.findByLabelText('Title');
    fireEvent.click(screen.getByRole('button', { name: 'Publish post…' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm publish' }));
    await waitFor(() => expect(publishNative).toHaveBeenCalled());
    act(() => report(rows('sending'), { published: false }));
    const sending = await screen.findByRole('dialog', { name: 'Publishing…' });
    expect(sending.textContent).toContain('Approved. Qortal Hub is sending');
    expect(within(sending).queryByRole('button')).toBeNull();
    act(() => report(rows('verifying'), { published: true }));
    const checking = await screen.findByRole('dialog', { name: 'Published — checking' });
    fireEvent.click(within(checking).getByRole('button', { name: 'Close' }));
    return { page, onRefresh, finish: async (value: unknown) => { await act(async () => { finish(value); }); } };
  }
  const drafts = () => Object.keys(localStorage).filter((key) => key.includes('qms-cms-post-drafts')).flatMap((key) => JSON.parse(localStorage.getItem(key)!).drafts);
  const good = { ok: true, state: 'remote-verified', index: { revision: 4 }, contentIdentifier: 'id', slugAliases: [], entry: { id: 'cms-1' } };

  it('returns to the list, guards the item and finishes the draft later', async () => {
    const { finish, onRefresh } = await publishAndClose();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/published, checking…/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit CMS existing' }));
    expect(await screen.findByText(/still being checked on QDN/)).toBeTruthy();
    expect(screen.queryByLabelText('Title')).toBeNull();

    // Another post can be written meanwhile, and its text survives the end of the check.
    fireEvent.click(screen.getByRole('button', { name: 'Add New Post' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Second post' } });
    await finish(good);
    expect(await screen.findByText(/published and checked/)).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Second post');
    const saved = drafts();
    expect(saved.find((draft: any) => draft.title === 'Second post').publicationState).toBe('draft');
    expect(saved.filter((draft: any) => draft.publicationState === 'published')).toHaveLength(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/published and checked/)).toBeNull();
  });

  it('reports an unconfirmed check and keeps the draft for another try', async () => {
    const { finish } = await publishAndClose();
    await finish({ ok: false, state: 'ambiguous', message: 'QDN has not confirmed it yet.' });
    expect((await screen.findByRole('alert')).textContent).toContain('choose Publish again');
    expect(drafts()[0]).toMatchObject({ publicationState: 'ambiguous', publishTimestamp: expect.any(Number) });
    expect(publishNative).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  });

  it('finishes the draft when the whole screen was left', async () => {
    const { page, finish } = await publishAndClose();
    page.unmount();
    await finish(good);
    expect(drafts()[0].publicationState).toBe('published');
    render(<PublicationActivity />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  });

  it('lets the video list be closed too and hides the outdated list until the check ends', async () => {
    const hub = installHub();
    const nodeRead = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const list = String(url).includes('qms-cms-videos') ? hub.onQdn.get('qms-cms-videos') : undefined;
      return list ? { ok: true, status: 200, text: async () => atob(list), json: async () => JSON.parse(atob(list)) } : nodeRead(url);
    }));
    function Screen() {
      const admin = useCatalogAdmin<any>({ kind: VIDEOS, identity: ownerIdentity, name: 'QortalDemo', siteId: 'site-fixture', onRefresh: () => undefined });
      return <><PublicationActivity /><p>List: {admin.loadState}</p><CatalogDialog admin={admin} name="QortalDemo" />
        <button type="button" onClick={() => admin.ask({ title: 'Publish the video', summary: ['One'], change: (items) => items, resources: [], done: 'The video is on the page.' })}>Ask</button></>;
    }
    render(<Screen />);
    await screen.findByText('List: ready');
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm publish' }));
    await waitFor(() => expect(hub.asked()).toBe(1));
    await act(async () => { hub.answer(); });
    const checking = await screen.findByRole('dialog', { name: 'Published — checking' });
    fireEvent.click(within(checking).getByRole('button', { name: 'Close' }));
    expect(screen.getByText('List: loading')).toBeTruthy();
    hub.arrive('qms-cms-videos');
    expect(await screen.findByText('The video is on the page.', {}, { timeout: 5000 })).toBeTruthy();
    await screen.findByText('List: ready');
    expect(hub.asked()).toBe(1);
  });
});
