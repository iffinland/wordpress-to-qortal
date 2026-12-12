import { useEffect, useRef, useState } from 'react';
import type { SiteVideo, ViewerIdentity } from '../../types';
import { StateNotice } from '../../components/StateNotice';
import { ScreenTitle } from './AdminShell';
import { CatalogDialog } from './CatalogDialog';
import { captureFile } from './captureFile';
import { useCatalogAdmin } from './useCatalogAdmin';
import { VIDEOS, playlistsOf, resolveVideoLink } from '../../lib/videos.js';
import { refUrl, withItem, withoutItem } from '../../lib/siteCatalog.js';
import { formatBytes, isPublicGatewayUrl } from '../../lib/attachments.js';
import { prepareMediaResource } from '../../lib/publish.js';
import { readFileBytes } from '../../lib/mediaBytes.js';
import { getTrustedNodeUrl } from '../../lib/qortal.js';
import { slugify, uniqueSlug } from '../../lib/slug.js';
import { videoHref } from '../../lib/routes.js';

type Draft = SiteVideo & { isNew: boolean };
const today = () => new Date().toISOString().slice(0, 10);
const emptyDraft = (): Draft => ({
  id: 'video-' + Date.now().toString(36), slug: '', title: '', description: '', playlist: '', date: today(), isNew: true,
  video: { service: '', name: '', identifier: '', filename: '', size: 0, mime: '', sha256: '' }, poster: null, createdAt: new Date().toISOString(), updatedAt: ''
});

export function VideosAdmin(props: { identity: ViewerIdentity; name: string; siteId: string; deployment?: any; onRefresh: () => void }) {
  const admin = useCatalogAdmin<SiteVideo>({ kind: VIDEOS, ...props });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [link, setLink] = useState('');
  const [notice, setNotice] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState<any>(null);
  const [poster, setPoster] = useState<{ resource: any; preview: string } | null>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);
  useEffect(() => () => { if (poster) URL.revokeObjectURL(poster.preview); }, [poster]);

  const open = (next: Draft | null) => { generation.current += 1; setDraft(next); setVideo(null); setPoster(null); setLink(''); setBusy(false); setNotice({ text: '', error: false }); };
  const change = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current));
  const work = async (task: (stale: () => boolean) => Promise<void>) => {
    const current = generation.current;
    setBusy(true);
    try { await task(() => current !== generation.current); }
    catch (error) { if (current === generation.current) setNotice({ text: error instanceof Error ? error.message : String(error), error: true }); }
    finally { if (current === generation.current) setBusy(false); }
  };
  const useImage = async (bytes: Uint8Array, filename: string, mimeType: string) => {
    const prepared: any = await prepareMediaResource({ name: props.name, bytes, filename, mimeType, title: filename });
    return { resource: prepared.resource, preview: URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeType })) };
  };

  const pickVideo = (file: File | undefined) => { if (file) void work(async (stale) => {
    const result = await captureFile(file, { publicNode: isPublicGatewayUrl(getTrustedNodeUrl()), onProgress: (text) => { if (!stale()) setNotice({ text, error: false }); } });
    if (result.capture.kind !== 'video') throw new Error('Choose a video file, such as MP4 or WebM.');
    const frame = result.capture.poster ? await useImage(result.capture.poster.bytes, result.capture.poster.filename, result.capture.poster.mimeType) : null;
    if (stale()) return;
    const { capture } = result;
    setVideo(result.resource);
    if (!poster && frame) setPoster(frame);
    setDraft((current) => (current ? {
      ...current, title: current.title || capture.title,
      video: { service: 'VIDEO', name: props.name, identifier: capture.identifier, filename: capture.filename, size: capture.size, mime: capture.mime, sha256: capture.sha256 }
    } : current));
    setNotice({ text: 'Ready: ' + capture.filename + ' (' + formatBytes(capture.size) + ').', error: false });
  }); };
  const useLink = () => void work(async (stale) => {
    const found: any = await resolveVideoLink(link);
    if (stale()) return;
    setVideo(null);
    setDraft((current) => (current ? {
      ...current, title: current.title || found.title, description: current.description || found.description,
      video: { filename: 'video.mp4', size: 0, mime: '', sha256: '', ...found.video }
    } : current));
    setNotice({ text: 'Video found. It stays where it is and is not uploaded again.', error: false });
  });
  const pickPoster = (file: File | undefined) => { if (file) void work(async (stale) => {
    if (!/^image\/(jpeg|png|webp|gif|avif)$/i.test(file.type) || file.size > 10 * 1024 * 1024) throw new Error('Choose a JPEG, PNG, WebP, GIF or AVIF image of at most 10 MB.');
    const image = await useImage(await readFileBytes(file) as Uint8Array, file.name, file.type);
    if (!stale()) setPoster(image);
  }); };

  const publish = () => {
    if (!draft) return;
    if (!draft.title.trim()) { setNotice({ text: 'Give the video a title.', error: true }); return; }
    if (!draft.video.identifier) { setNotice({ text: 'Choose a video file or paste a link first.', error: true }); return; }
    const { isNew, ...entry } = draft;
    const taken = new Set(admin.items.filter((item) => item.id !== entry.id).map((item) => item.slug));
    const item = {
      ...entry,
      slug: entry.slug || uniqueSlug(slugify(entry.title) || 'video', taken),
      poster: poster ? { service: poster.resource.service, name: props.name, identifier: poster.resource.identifier } : entry.poster,
      updatedAt: new Date().toISOString()
    };
    admin.ask({
      title: isNew ? 'Publish this video' : 'Update this video',
      summary: [item.title, video ? 'Video file: ' + draft.video.filename + ' (' + formatBytes(draft.video.size) + ')' : 'The video file is already on QDN', ...(poster ? ['Cover image'] : []), 'The video list of this site'],
      change: withItem(item), resources: [...(video ? [video] : []), ...(poster ? [poster.resource] : [])],
      done: 'The video is on the Videos page.'
    });
  };
  const remove = (item: SiteVideo) => admin.ask({
    title: 'Remove this video from the site', summary: [item.title, 'It disappears from the Videos page. The file itself stays on QDN, because QDN files cannot be deleted.'],
    change: withoutItem(item.id), resources: [], done: 'The video was removed from the Videos page.'
  });

  const cover = poster ? poster.preview : draft ? refUrl(draft.poster) : '';
  return (
    <section aria-labelledby="videos-admin-title">
      <ScreenTitle id="videos-admin-title" title={!draft ? 'Videos' : draft.isNew ? 'Add New Video' : 'Edit Video'} action={draft ? undefined : { label: 'Add New Video', onClick: () => open(emptyDraft()) }} />
      {admin.loadState === 'error' ? <><StateNotice state="error" title="The video list could not be read" message={admin.message} /><button type="button" className="button" onClick={admin.reload}>Try again</button></> : null}
      {admin.loadState === 'loading' ? <p className="wpa-muted">Reading the video list...</p> : null}
      {admin.loadState === 'ready' && !draft ? (
        <table className="wpa-list-table">
          <thead><tr><th scope="col" className="wpa-list-table__thumb"><span className="visually-hidden">Cover</span></th><th scope="col" className="wpa-list-table__primary">Title</th><th scope="col">Playlist</th><th scope="col">Date</th></tr></thead>
          <tbody>
            {admin.items.length === 0 ? <tr><td colSpan={4} className="wpa-list-table__empty">No videos yet. They get their own page, which appears in the menu after the first video.</td></tr> : admin.items.map((item) => (
              <tr key={item.id}>
                <td className="wpa-list-table__thumb">{item.poster ? <img src={refUrl(item.poster)} alt="" loading="lazy" /> : null}</td>
                <td className="wpa-list-table__primary">
                  <strong><button type="button" className="wpa-button-link wpa-row-title" onClick={() => open({ ...item, date: item.date.slice(0, 10), isNew: false })}>{item.title}</button></strong>
                  <div className="wpa-row-actions">
                    <button type="button" className="wpa-button-link" aria-label={'Edit ' + item.title} onClick={() => open({ ...item, date: item.date.slice(0, 10), isNew: false })}>Edit</button> |{' '}
                    <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Remove ' + item.title} onClick={() => remove(item)}>Remove</button> |{' '}
                    <a href={videoHref(item.slug)}>View</a>
                  </div>
                </td>
                <td>{item.playlist || '—'}</td>
                <td>{item.date ? new Date(item.date).toLocaleDateString() : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {draft ? (
        <div className="catalog-form">
          <label>Title<input value={draft.title} maxLength={160} onChange={(event) => change({ title: event.target.value })} /></label>
          <fieldset>
            <legend>Video</legend>
            <label>Upload from this device<input type="file" accept="video/*,.mp4,.m4v,.webm,.mov,.ogv,.mkv" disabled={busy} onChange={(event) => { pickVideo(event.target.files?.[0]); event.target.value = ''; }} /></label>
            <p className="wpa-muted">MP4 plays on most devices. At most 2000 MB.</p>
            <label>Or use a video that is already on Qortal<input value={link} placeholder="qortal://APP/Q-Tube/video/…" onChange={(event) => setLink(event.target.value)} /></label>
            <button type="button" className="wpa-button-secondary" disabled={busy || !link.trim()} onClick={useLink}>Find video</button>
            {draft.video.identifier ? <p>Chosen: <strong>{draft.video.filename}</strong>{draft.video.size ? ' · ' + formatBytes(draft.video.size) : ''}</p> : null}
          </fieldset>
          <label>Description<textarea rows={6} maxLength={5000} value={draft.description} onChange={(event) => change({ description: event.target.value })} /></label>
          <label>Playlist (optional)<input list="video-playlists" maxLength={60} value={draft.playlist} onChange={(event) => change({ playlist: event.target.value })} /></label>
          <datalist id="video-playlists">{playlistsOf(admin.items).map((name) => <option key={name} value={name} />)}</datalist>
          <label>Date<input type="date" value={draft.date} onChange={(event) => change({ date: event.target.value })} /></label>
          <label>Cover image (optional, otherwise a frame of an uploaded video)<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" disabled={busy} onChange={(event) => { pickPoster(event.target.files?.[0]); event.target.value = ''; }} /></label>
          {cover ? <img className="catalog-form__cover" src={cover} alt="Cover" /> : null}
          {notice.text ? <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'catalog-form__error' : ''}>{notice.text}</p> : null}
          <p className="catalog-form__actions">
            <button type="button" className="button" disabled={busy} onClick={publish}>Publish</button>
            <button type="button" className="wpa-button-secondary" onClick={() => open(null)}>Cancel</button>
          </p>
        </div>
      ) : null}
      <CatalogDialog admin={admin} name={props.name} onDone={() => open(null)} />
    </section>
  );
}
