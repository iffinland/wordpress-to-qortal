import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadCatalogForEdit, nextCatalog, publishCatalogChange, readCatalog, withItem, withoutItem } from '../src/lib/siteCatalog.js';
import { VIDEOS, descriptionHtml, filterVideos, playlistsOf, resolveVideoLink } from '../src/lib/videos.js';
import { DOWNLOADS, DOWNLOAD_PAGE_HTML, normalizeDownloadBlock, normalizeDownloadFile, preferQdnCopies, projectsFromRegistry, systemOf } from '../src/lib/downloads.js';
import { pickVoice, speechPieces, splitSpeech } from '../src/lib/readAloud.js';
import { sanitizeHtml } from '../src/lib/sanitize.js';
import { markdownFromHtml } from '../src/lib/crossPublish/subwire.js';
import { parseHashRoute, videoHref } from '../src/lib/routes.js';
import { getQdnResourceStatus } from '../src/lib/qortal.js';
import { publishBatch, readRemoteJson } from '../src/lib/publish.js';

vi.mock('../src/lib/qortal.js', async (original) => ({ ...(await original() as object), getQdnResourceStatus: vi.fn() }));
vi.mock('../src/lib/publish.js', async (original) => ({ ...(await original() as object), publishBatch: vi.fn(), readRemoteJson: vi.fn() }));

const sha = 'a'.repeat(64);
const video = (id: string, more = {}) => ({ id, title: 'Video ' + id, date: '2026-01-0' + id, video: { service: 'VIDEO', name: 'Demo', identifier: 'v' + id }, ...more });

beforeEach(() => {
  vi.mocked(readRemoteJson).mockReset().mockResolvedValue(null);
  vi.mocked(getQdnResourceStatus).mockReset().mockResolvedValue({ status: 'NOT_PUBLISHED' } as any);
  vi.mocked(publishBatch).mockReset().mockResolvedValue({ ok: true } as any);
});

describe('owner catalogs', () => {
  it('never treats a published but unreadable list as empty', async () => {
    expect((await loadCatalogForEdit(VIDEOS, 'Demo', 'site')).ok).toBe(true);
    vi.mocked(getQdnResourceStatus).mockResolvedValue({ status: 'DOWNLOADING' } as any);
    expect((await loadCatalogForEdit(VIDEOS, 'Demo', 'site')).ok).toBe(false);
    const result = await publishCatalogChange({ kind: VIDEOS, identity: {}, name: 'Demo', siteId: 'site', baseRevision: 0, change: withItem(video('1')), storage: null } as any);
    expect(result.ok).toBe(false);
    expect(publishBatch).not.toHaveBeenCalled();
  });
  it('publishes the files and the list together and keeps unknown fields of other entries', async () => {
    const other = { ...video('1'), future: 'kept' };
    vi.mocked(readRemoteJson).mockResolvedValue({ schema: VIDEOS.schema, version: 1, revision: 4, videos: [other] });
    const file = { stage: 'attachment', identifier: 'v2' };
    const result: any = await publishCatalogChange({ kind: VIDEOS, identity: {}, name: 'Demo', siteId: 'site', baseRevision: 4, change: withItem(video('2')), resources: [file], storage: null } as any);
    const sent = (vi.mocked(publishBatch).mock.calls as any[])[0][0].resources as any[];
    expect(sent.map((entry) => entry.identifier)).toEqual(['v2', 'qms-cms-videos']);
    expect(sent[1].document.videos[1]).toEqual(other);
    expect(result.catalog.revision).toBe(5);
  });
  it('stops on a changed revision and on a removed entry', () => {
    const catalog = { revision: 3, videos: [video('1')] };
    expect(nextCatalog(VIDEOS, catalog, 2, withItem(video('1'))).state).toBe('conflict');
    expect(nextCatalog(VIDEOS, catalog, 3, withoutItem('9')).state).toBe('invalid');
  });
  it('rejects foreign formats and drops entries without a video', () => {
    expect(readCatalog(VIDEOS, { schema: 'x', videos: [] }).ok).toBe(false);
    expect(readCatalog(VIDEOS, { schema: VIDEOS.schema, videos: [video('1'), { id: '2', title: 'No file' }, null] }).items).toHaveLength(1);
  });
});

describe('videos', () => {
  const items = readCatalog(VIDEOS, { schema: VIDEOS.schema, videos: [video('1', { playlist: 'Guides' }), video('3', { description: 'wallet setup' }), video('2', { playlist: 'Guides' })] }).items;
  it('searches, sorts and filters by playlist', () => {
    const ids = (options: any) => filterVideos(items, options).map((item: any) => item.id);
    expect(ids({})).toEqual(['3', '2', '1']);
    expect(ids({ sort: 'oldest' })).toEqual(['1', '2', '3']);
    expect(ids({ playlist: 'Guides' })).toEqual(['2', '1']);
    expect(ids({ query: 'SETUP wallet' })).toEqual(['3']);
    expect(playlistsOf(items)).toEqual(['Guides']);
  });
  it('turns a plain description into safe text with links', () => {
    expect(descriptionHtml('Hi <b>\nsee https://example.org/a.\n\nEnd')).toBe('<p>Hi &lt;b&gt;<br>see <a href="https://example.org/a">https://example.org/a</a>.</p><p>End</p>');
  });
  it('finds the video behind a Q-Tube link', async () => {
    const read = vi.fn(async () => ({ title: 'Tour', fullDescription: 'Text', filename: 'tour.mp4', fileSize: 9, videoType: 'video/mp4', videoReference: { service: 'VIDEO', name: 'Ann', identifier: 'qtube_vid_x' } })) as any;
    const found: any = await resolveVideoLink('qortal://APP/Q-Tube/video/Ann/qtube_vid_x_metadata', read);
    expect(read).toHaveBeenCalledWith('DOCUMENT', 'Ann', 'qtube_vid_x_metadata');
    expect(found).toMatchObject({ title: 'Tour', video: { name: 'Ann', identifier: 'qtube_vid_x', size: 9 } });
    expect((await resolveVideoLink('qortal://VIDEO/Ann/clip', read) as any).video.identifier).toBe('clip');
    await expect(resolveVideoLink('https://example.org', read)).rejects.toThrow();
  });
  it('has its own addresses', () => {
    expect(parseHashRoute(videoHref('my-video'))).toMatchObject({ kind: 'videos', slug: 'my-video' });
    expect(parseHashRoute('#/videos')).toMatchObject({ kind: 'videos' });
  });
});

describe('downloads', () => {
  it('names the system of a file', () => {
    expect(['a-Setup.exe', 'a-win-x64.zip', 'a-darwin-arm64.zip', 'a.dmg', 'a_amd64.deb', 'a.AppImage', 'a.apk', 'a.pdf'].map((name) => systemOf(name)))
      .toEqual(['Windows', 'Windows', 'macOS', 'macOS', 'Linux', 'Linux', 'Android', '']);
  });
  it('accepts QDN files and https links only', () => {
    expect(normalizeDownloadFile({ url: 'javascript:alert(1)' })).toBeNull();
    expect(normalizeDownloadFile({ url: 'https://example.org/v1/tool.zip' })).toMatchObject({ filename: 'tool.zip', identifier: '' });
    expect(normalizeDownloadFile({ service: 'FILE', name: 'Demo', identifier: 'f1', filename: 'x.deb' })).toMatchObject({ system: 'Linux' });
  });
  it('shows the newest version first', () => {
    const [project] = readCatalog(DOWNLOADS, { schema: DOWNLOADS.schema, projects: [{ id: 'p', title: 'P', releases: [{ version: '1', date: '2026-01-01' }, { version: '2', date: '2026-02-01' }] }] }).items;
    expect(project.releases.map((release: any) => release.version)).toEqual(['2', '1']);
  });
  it('reads a release list and prefers a copy of the same file on QDN', async () => {
    const document = { schema: 'qms-update-registry@1', components: { tool: { displayName: 'Tool', version: '1.2.0', releaseDate: '2026-03-01', artifacts: [{ name: 'tool.deb', bytes: 5, sha256: sha, url: 'https://example.org/tool.deb', platform: 'linux-x64' }] } } };
    const projects: any = projectsFromRegistry(document);
    expect(projects[0]).toMatchObject({ id: 'tool', title: 'Tool', releases: [{ version: '1.2.0' }] });
    expect(projectsFromRegistry({ schema: 'other' })).toBeNull();
    const preferred: any = await preferQdnCopies(projects[0], 'Demo', async () => true);
    expect(preferred.releases[0].files[0]).toMatchObject({ service: 'FILE', name: 'Demo', identifier: 'qms-cms-att-' + sha.slice(0, 32) });
    expect((await preferQdnCopies(projects[0], 'Demo', async () => false) as any).releases[0].files[0].identifier).toBe('');
  });
  it('keeps the block through the sanitizer, without foreign attributes', () => {
    expect(sanitizeHtml(DOWNLOAD_PAGE_HTML)).toContain('data-qms-downloads="1"');
    const dirty = sanitizeHtml('<div data-qms-downloads="1" data-source="qdn" data-name="Demo" data-identifier="list" data-evil="1" onclick="x()">x</div>');
    expect(dirty).toContain('data-identifier="list"');
    expect(dirty).not.toMatch(/evil|onclick/);
    expect(normalizeDownloadBlock({ item: '"><script>' })).toBeNull();
  });
  it('leaves no stray word in an article shared to another app', () => {
    expect(markdownFromHtml('<p>Text</p><div data-qms-downloads="1" data-source="site">Downloads</div>')).not.toContain('Downloads');
  });
});

describe('reading aloud', () => {
  it('cuts long text into short pieces without losing words', () => {
    const text = 'Word '.repeat(90) + 'end. Next one!';
    const pieces = splitSpeech(text);
    expect(pieces.every((piece: string) => piece.length <= 220)).toBe(true);
    expect(pieces.join(' ')).toBe(text);
  });
  it('reads every block once and skips files and code', () => {
    const root = document.createElement('div');
    root.innerHTML = '<h2>Title</h2><ul><li><p>One</p></li><li>Two<ul><li>Three</li></ul></li></ul><blockquote><p>Said</p></blockquote><pre>code</pre><div class="qms-attachment"><p>File</p></div>';
    expect(speechPieces(root).map((piece: any) => piece.text)).toEqual(['Title', 'One', 'Two', 'Three', 'Said']);
  });
  it('uses the chosen voice, then the device default', () => {
    const voices: any[] = [{ voiceURI: 'a' }, { voiceURI: 'b', default: true }];
    expect(pickVoice(voices, 'a')).toBe(voices[0]);
    expect(pickVoice(voices, 'gone')).toBe(voices[1]);
    expect(pickVoice([], '')).toBeNull();
  });
});
