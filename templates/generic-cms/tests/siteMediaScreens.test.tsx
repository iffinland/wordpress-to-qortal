import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ContentHtml } from '../src/components/ContentHtml';
import { SiteContext } from '../src/components/SiteContext';
import { VideosPage } from '../src/pages/VideosPage';
import { VideosAdmin } from '../src/pages/admin/VideosAdmin';
import { DownloadsAdmin } from '../src/pages/admin/DownloadsAdmin';
import { RichTextEditor } from '../src/pages/admin/RichTextEditor';
import { Layout } from '../src/components/Layout';
import { cmsConfig } from '../src/config/cmsConfig';
import { VIDEOS } from '../src/lib/videos.js';
import { DOWNLOADS } from '../src/lib/downloads.js';
import { publishBatch, readRemoteJson } from '../src/lib/publish.js';
import { captureAttachment } from '../src/lib/attachmentCapture.js';
import { ownerIdentity } from './support/fixtures';

vi.mock('../src/lib/qortal.js', async (original) => ({ ...(await original() as object), getQdnResourceStatus: vi.fn(async () => ({ status: 'NOT_PUBLISHED' })) }));
vi.mock('../src/lib/publish.js', async (original) => ({ ...(await original() as object), publishBatch: vi.fn(), readRemoteJson: vi.fn(), quotePublication: vi.fn(async () => ({ label: '0.02 QORT' })) }));
vi.mock('../src/lib/attachmentCapture.js', () => ({ captureAttachment: vi.fn() }));

const video = (id: string, more = {}): any => VIDEOS.normalize({ id, title: 'Video ' + id, date: '2026-01-0' + id, description: 'About ' + id, video: { service: 'VIDEO', name: 'Demo', identifier: 'v' + id }, ...more });
const project: any = DOWNLOADS.normalize({ id: 'tool', title: 'Tool', releases: [
  { id: 'r1', version: '1.0.0', date: '2026-01-01', files: [{ service: 'FILE', name: 'Demo', identifier: 'old', filename: 'tool-1.deb' }] },
  { id: 'r2', version: '2.0.0', date: '2026-02-01', files: [{ service: 'FILE', name: 'Demo', identifier: 'new', filename: 'tool-2.deb', sha256: 'b'.repeat(64) }, { url: 'https://example.org/tool.dmg' }] }
] });
const site = (more = {}) => ({ siteName: 'Demo', readAloud: true, loadDownloads: vi.fn(async () => [project]), shareUrl: () => '', ...more });
const admin = { identity: { ...ownerIdentity, owner: true } as any, name: 'Demo', siteId: 'site', onRefresh: vi.fn() };

beforeEach(() => {
  vi.mocked(readRemoteJson).mockReset().mockResolvedValue(null);
  vi.mocked(publishBatch).mockReset().mockResolvedValue({ ok: true } as any);
  vi.mocked(captureAttachment).mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('download list in a page', () => {
  const html = '<div data-qms-downloads="1" data-source="site">Downloads</div>';
  it('shows the newest version first, older ones folded and web links to copy', async () => {
    const value = site();
    render(<SiteContext.Provider value={value}><ContentHtml html={html} /></SiteContext.Provider>);
    const section = await screen.findByRole('region', { name: 'Tool' });
    expect(within(section).getByText(/Version 2\.0\.0/)).toBeTruthy();
    expect(within(section).getByText('Older versions (1)')).toBeTruthy();
    expect(within(section).getByRole('button', { name: 'Copy the link to tool.dmg' })).toBeTruthy();
    expect(section.querySelector('a[download="tool-2.deb"]')!.getAttribute('href')).toContain('/arbitrary/FILE/Demo/new');
  });
  it('tells a failed read from an empty list and can try again', async () => {
    const value = site({ loadDownloads: vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue([]) });
    render(<SiteContext.Provider value={value}><ContentHtml html={html} /></SiteContext.Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('There is nothing to download yet.')).toBeTruthy();
  });
});

describe('listening to a post', () => {
  const recording = '<div data-qms-attachment="1" data-kind="audio" data-service="AUDIO" data-name="Demo" data-identifier="rec" data-filename="rec.mp3" data-title="Rec" data-narration="1">Rec</div>';
  function speech(voices: any[]) {
    const spoken: any[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text; } });
    vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: (item: any) => spoken.push(item), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
    return spoken;
  }
  it('reads block by block, pauses and continues at the same place', () => {
    const spoken = speech([{ voiceURI: 'a', name: 'Anna', lang: 'en', default: true }]);
    const view = render(<SiteContext.Provider value={site()}><ContentHtml listen html="<p>First.</p><p>Second.</p>" /></SiteContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(spoken.map((item) => item.text)).toEqual(['First.']);
    act(() => spoken[0].onend());
    expect(view.container.querySelector('.is-being-read')!.textContent).toBe('Second.');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(spoken.map((item) => item.text)).toEqual(['First.', 'Second.', 'Second.']);
    act(() => spoken[2].onend());
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });
  it('offers nothing without a voice, when the owner turned it off, or outside posts', () => {
    speech([]);
    const { unmount } = render(<SiteContext.Provider value={site()}><ContentHtml listen html="<p>Text</p>" /></SiteContext.Provider>);
    expect(screen.queryByText('Listen to this article')).toBeNull();
    unmount();
    speech([{ voiceURI: 'a', name: 'Anna', lang: 'en' }]);
    render(<><SiteContext.Provider value={site({ readAloud: false })}><ContentHtml listen html="<p>Text</p>" /></SiteContext.Provider><SiteContext.Provider value={site()}><ContentHtml html="<p>Text</p>" /></SiteContext.Provider></>);
    expect(screen.queryByText('Listen to this article')).toBeNull();
  });
  it("shows the author's recording instead of the device voice", () => {
    speech([{ voiceURI: 'a', name: 'Anna', lang: 'en' }]);
    const view = render(<SiteContext.Provider value={site()}><ContentHtml listen html={recording + '<p>Text</p>'} /></SiteContext.Provider>);
    expect(screen.getAllByText('Listen to this article')).toHaveLength(1);
    expect(view.container.querySelector('audio')!.getAttribute('src')).toContain('/arbitrary/AUDIO/Demo/rec');
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  });
});

describe('Videos page', () => {
  const videos = [video('1', { playlist: 'Guides' }), video('2'), video('3', { playlist: 'Guides' })];
  it('searches and filters the grid', () => {
    render(<VideosPage videos={videos} loading={false} config={cmsConfig} />);
    const titles = () => screen.getAllByRole('link').map((link) => link.textContent);
    expect(titles()).toEqual(['Video 3', 'Video 2', 'Video 1']);
    fireEvent.change(screen.getByLabelText('Playlist'), { target: { value: 'Guides' } });
    expect(titles()).toEqual(['Video 3', 'Video 1']);
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'nothing' } });
    expect(screen.getByText('No videos match')).toBeTruthy();
  });
  it('plays one video and offers more of the same playlist', async () => {
    render(<VideosPage videos={videos} loading={false} slug="video-1" config={cmsConfig} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Video 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play video: Video 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share video' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'More from Guides' })).toBeTruthy();
    await act(async () => undefined);
  });
  it('adds itself to the menu only when there are videos, and only once', () => {
    const layout = (more: any) => <Layout config={cmsConfig} route={{ kind: 'home' }} viewer={null} templateVersion="1" {...more}>x</Layout>;
    const { rerender } = render(layout({}));
    expect(screen.queryByRole('link', { name: 'Videos' })).toBeNull();
    rerender(layout({ hasVideos: true }));
    expect(screen.getAllByRole('link', { name: 'Videos' })).toHaveLength(1);
    rerender(layout({ hasVideos: true, config: { ...cmsConfig, navigation: [{ label: 'Films', href: '#/videos' }] } }));
    expect(screen.queryByRole('link', { name: 'Videos' })).toBeNull();
  });
});

const captured = (kind: string, service: string, filename: string): any => ({ ok: true, kind, service, identifier: 'att-' + filename.replace(/\W/g, '-'), filename, title: filename, mime: '', size: 5, sha256: 'c'.repeat(64), blob: new Blob(['x']), poster: null, posterIdentifier: '' });
const file = (name: string) => new File(['x'], name);
async function approve() {
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: /publish|approve|confirm/i }));
  await waitFor(() => expect(publishBatch).toHaveBeenCalledTimes(1));
  return (vi.mocked(publishBatch).mock.calls as any[])[0][0].resources as any[];
}

describe('video administration', () => {
  it('publishes an uploaded video and the list in one batch', async () => {
    vi.mocked(captureAttachment).mockResolvedValue(captured('video', 'VIDEO', 'clip.mp4'));
    render(<VideosAdmin {...admin} />);
    await screen.findByText(/No videos yet/);
    fireEvent.click(screen.getByRole('button', { name: 'Add New Video' }));
    fireEvent.change(screen.getByLabelText('Upload from this device'), { target: { files: [file('clip.mp4')] } });
    await screen.findByText(/Ready: clip\.mp4/);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'My clip' } });
    const sent = await approve();
    expect(sent.map((entry) => entry.service || 'DOCUMENT')).toEqual(['VIDEO', 'DOCUMENT']);
    expect(sent[1].document.videos[0]).toMatchObject({ title: 'My clip', slug: 'my-clip', video: { name: 'Demo', identifier: 'att-clip-mp4' } });
    await waitFor(() => expect(admin.onRefresh).toHaveBeenCalled());
  });
  it('refuses a file that is not a video, and a missing title', async () => {
    vi.mocked(captureAttachment).mockResolvedValue(captured('text', 'FILE', 'a.txt'));
    render(<VideosAdmin {...admin} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add New Video' }));
    fireEvent.change(screen.getByLabelText('Upload from this device'), { target: { files: [file('a.txt')] } });
    expect((await screen.findByRole('alert')).textContent).toContain('Choose a video file');
    await waitFor(() => expect((screen.getByRole('button', { name: 'Publish' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.getByRole('alert').textContent).toContain('title');
  });
});

describe('download administration', () => {
  it('adds a version with a file and a web link to a published program', async () => {
    vi.mocked(readRemoteJson).mockResolvedValue({ schema: DOWNLOADS.schema, version: 1, revision: 2, projects: [project] });
    vi.mocked(captureAttachment).mockResolvedValue(captured('program', 'FILE', 'tool-3.deb'));
    render(<DownloadsAdmin {...admin} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add a version of Tool' }));
    fireEvent.change(screen.getByLabelText('Version number'), { target: { value: '3.0.0' } });
    fireEvent.change(screen.getByLabelText('Add files'), { target: { files: [file('tool-3.deb')] } });
    await screen.findByText(/The files are ready/);
    fireEvent.change(screen.getByLabelText(/Or add a web link/), { target: { value: 'https://github.com/a/b/releases/download/v3/tool-3.dmg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect((screen.getByLabelText('System for tool-3.deb') as HTMLInputElement).value).toBe('Linux');
    const sent = await approve();
    expect(sent).toHaveLength(2);
    expect(sent[1].document.revision).toBe(3);
    const releases = sent[1].document.projects[0].releases;
    expect(releases.map((entry: any) => entry.version)).toEqual(['3.0.0', '2.0.0', '1.0.0']);
    expect(releases[0].files).toHaveLength(2);
  });
});

describe('editor blocks', () => {
  it('keeps a download list and a spoken version through editing', async () => {
    const onChange = vi.fn();
    const value = site();
    const html = '<p>Text</p><div data-qms-downloads="1" data-source="site">Downloads</div><div data-qms-attachment="1" data-kind="audio" data-service="AUDIO" data-name="Demo" data-identifier="rec" data-filename="rec.mp3" data-title="Rec">Rec</div>';
    const last = () => onChange.mock.calls[onChange.mock.calls.length - 1][0];
    render(<SiteContext.Provider value={value}><RichTextEditor value={html} onChange={onChange} onInsertMedia={() => undefined} qdnName="Demo" /></SiteContext.Provider>);
    expect(await screen.findByRole('region', { name: 'Tool' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit: download list' }));
    await screen.findByRole('option', { name: 'Tool' });
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'tool' } });
    await waitFor(() => expect(last()).toContain('data-item="tool"'));
  });
  it('marks a recording as the spoken version', async () => {
    const html = '<div data-qms-attachment="1" data-kind="audio" data-service="AUDIO" data-name="Demo" data-identifier="rec" data-filename="rec.mp3" data-title="Rec">Rec</div><p>Text</p>';
    const onChange = vi.fn();
    render(<RichTextEditor value={html} onChange={onChange} onInsertMedia={() => undefined} qdnName="Demo" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit: rec.mp3' }));
    fireEvent.click(screen.getByLabelText(/spoken version of the text/));
    await waitFor(() => expect(onChange.mock.calls[0][0]).toContain('data-narration="1"'));
    expect(await screen.findByText('Listen to this article')).toBeTruthy();
  });
});
