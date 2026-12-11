import { useEffect, useMemo, useState } from 'react';
import type { CmsDataset, Gallery, ViewerIdentity } from '../../types';
import { createQdnResourceUrl, searchQdnResources } from '../../lib/qortal.js';
import { publishMediaFile } from '../../lib/publish.js';
import { loadNativeIndex, publishCatalogChange } from '../../lib/authoring.js';
import { mediaOverride } from '../../lib/nativeCatalog.js';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';
import { StateNotice } from '../../components/StateNotice';
import { ScreenTitle } from './AdminShell';

type LibraryItem = { key: string; service: string; name: string; identifier: string; label: string; source: string; mimeType?: string | null; alt?: string | null };
const itemKey = (service: string, name: string, identifier: string) => service + '/' + name + '/' + identifier;

/** Media library: every image and file the catalog and galleries reference,
 * QDN search for more, and uploads that publish each file once to QDN.
 * Uploads are recorded in the owner's CMS index so they stay in the library.
 * Edit changes the title and alternative text; Delete removes a file from the
 * library and the site catalog (QDN files themselves cannot be deleted) and
 * can be undone from the Deleted view. */
export function MediaLibrary(props: {
  identity: ViewerIdentity;
  name: string;
  siteId?: string;
  deployment?: any;
  dataset: CmsDataset | null;
  galleries: Gallery[];
  onRefresh?: () => void;
}) {
  const scope = useMemo(() => storageScope({ deployment: props.deployment, identity: props.identity, siteId: props.siteId || '' }), [props.deployment, props.identity, props.siteId]);
  const [uploaderOpen, setUploaderOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [state, setState] = useState<'idle' | 'publishing' | 'failed' | 'done'>('idle');
  const [message, setMessage] = useState('');
  const [uploaded, setUploaded] = useState<LibraryItem[]>([]);
  const [remote, setRemote] = useState<LibraryItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<'all' | 'IMAGE' | 'other' | 'deleted'>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LibraryItem | null>(null);
  const [copied, setCopied] = useState(false);
  const [index, setIndex] = useState<any>(null);
  const [details, setDetails] = useState({ title: '', alt: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const canEdit = Boolean(props.identity.owner && scope);

  useEffect(() => {
    let cancelled = false;
    loadNativeIndex(props.name, props.siteId || '').then((result: any) => { if (!cancelled && result.ok) setIndex(result.index); }).catch(() => {});
    return () => { cancelled = true; };
  }, [props.name, props.siteId]);

  const overrides = (index && index.overrides) || (props.dataset as any)?.catalogOverrides || {};
  const deletedKeys = useMemo(() => Object.keys((overrides && overrides.media) || {}).filter((key) => overrides.media[key] && overrides.media[key].deleted), [overrides]);

  const library = useMemo(() => {
    const list: LibraryItem[] = [...uploaded];
    const files = Array.isArray(index && index.media) ? index.media : [];
    for (const file of files) {
      if (file && file.service && file.identifier) list.push({ key: itemKey(file.service, file.name || props.name, file.identifier), service: file.service, name: file.name || props.name, identifier: file.identifier, label: file.title || file.identifier, source: 'media library', mimeType: file.mime_type || null });
    }
    for (const media of props.dataset ? props.dataset.media : []) {
      if (media.qdn && media.qdn.identifier) {
        const name = media.qdn.name || props.name;
        list.push({ key: itemKey(media.qdn.service, name, media.qdn.identifier), service: media.qdn.service, name, identifier: media.qdn.identifier, label: (media as any).title || media.alt || media.qdn.identifier, alt: media.alt || null, source: media.role === 'library' ? 'media library' : (media.role || 'content') });
      }
    }
    for (const gallery of props.galleries) {
      for (const image of gallery.images) {
        list.push({ key: itemKey(image.service, image.name, image.identifier), service: image.service, name: image.name, identifier: image.identifier, label: image.caption || image.alt || gallery.title, alt: image.alt || null, source: 'gallery: ' + gallery.title, mimeType: image.mimeType || null });
      }
    }
    list.push(...remote);
    const seen = new Set<string>();
    return list
      .filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)))
      .map((item) => {
        const change = mediaOverride(overrides, item);
        return change && !change.deleted ? { ...item, label: change.title || item.label, alt: change.alt || item.alt } : item;
      });
  }, [uploaded, remote, props.dataset, props.galleries, props.name, index, overrides]);

  const isDeleted = (item: LibraryItem) => Boolean((mediaOverride(overrides, item) || {}).deleted);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (filter === 'deleted') {
      return deletedKeys.map((key) => {
        const [service, name, ...rest] = key.split('/');
        const identifier = rest.join('/');
        const known = library.find((item) => item.key === key);
        return known || { key, service, name, identifier, label: identifier, source: 'deleted' };
      }).filter((item) => !q || item.label.toLowerCase().includes(q) || item.identifier.toLowerCase().includes(q));
    }
    return library.filter((item) => !isDeleted(item)
      && (filter === 'all' || (filter === 'IMAGE' ? item.service === 'IMAGE' : item.service !== 'IMAGE'))
      && (!q || item.label.toLowerCase().includes(q) || item.identifier.toLowerCase().includes(q)));
  }, [library, filter, query, deletedKeys]);

  const openDetails = (item: LibraryItem) => {
    setSelected(item);
    setConfirmDelete(false);
    setDetails({ title: item.label === item.identifier ? '' : item.label, alt: item.alt || '' });
  };

  const change = async (payload: any, done: string) => {
    if (!scope || !props.identity.owner) { setMessage('Only the site owner can change the media library.'); setState('failed'); return false; }
    setBusy(true);
    setState('publishing');
    setMessage('Waiting for Qortal Hub approval...');
    const result: any = await publishCatalogChange({
      identity: props.identity, name: props.name, siteId: props.siteId || '',
      baseRevision: Number(index && index.revision) || 0,
      storage: createScopedStorage(localStorage, scope) as any,
      change: payload
    });
    setBusy(false);
    if (result.index) setIndex(result.index);
    setState(result.ok ? 'done' : 'failed');
    setMessage(result.ok ? done : (result.message || 'The change could not be confirmed.'));
    if (result.ok && props.onRefresh) props.onRefresh();
    return Boolean(result.ok);
  };

  const refOf = (item: LibraryItem) => ({ service: item.service, name: item.name, identifier: item.identifier });
  const saveDetails = async () => {
    if (!selected) return;
    if (await change({ kind: 'media', ref: refOf(selected), title: details.title, alt: details.alt }, 'Media details updated.')) {
      setSelected({ ...selected, label: details.title || selected.identifier, alt: details.alt });
    }
  };
  const deleteSelected = async () => {
    if (!selected) return;
    if (await change({ kind: 'media', ref: refOf(selected), deleted: true }, 'Media file deleted from the library. Restore it from the Deleted view.')) setSelected(null);
  };
  const restore = async (item: LibraryItem) => {
    if (await change({ kind: 'media', ref: refOf(item), restore: true }, 'Media file restored.')) setSelected(null);
  };

  const searchQdn = async () => {
    setSearching(true);
    setMessage('');
    const results = await searchQdnResources({ service: 'IMAGE', name: props.name, query, limit: 40 });
    setRemote(results.map((item: any) => {
      const name = item.name || props.name;
      const service = item.service || 'IMAGE';
      return { key: itemKey(service, name, item.identifier), service, name, identifier: item.identifier, label: item.title || item.description || item.identifier, source: 'QDN search', mimeType: item.mimeType || null };
    }));
    if (results.length === 0) setMessage('No further QDN images matched. Hub may be unavailable, or nothing more is published under this name.');
    setSearching(false);
  };

  const upload = async () => {
    if (files.length === 0) return;
    setState('publishing');
    setMessage('Waiting for Qortal Hub approval for each file...');
    const added: LibraryItem[] = [];
    for (const file of files) {
      const result = await publishMediaFile({ identity: props.identity, name: props.name, file, storage: createScopedStorage(localStorage, scope) as any });
      if (!result.ok || !result.ref) {
        setUploaded((current) => [...added, ...current]);
        setState('failed');
        setMessage('Stopped after ' + added.length + ' file(s): ' + result.message);
        return;
      }
      added.push({ key: itemKey(result.ref.service, result.ref.name, result.ref.identifier), service: result.ref.service, name: result.ref.name, identifier: result.ref.identifier, label: file.name.replace(/\.[^.]+$/, ''), source: 'uploaded now', mimeType: result.ref.mimeType });
    }
    setUploaded((current) => [...added, ...current]);
    setFiles([]);
    setState('done');
    setMessage('Published ' + added.length + ' file(s). They can now be inserted into posts.');
    if (props.identity.owner && added.length) {
      // One more approval records the files in the library, so they stay listed after a reload.
      await change({ kind: 'media-add', files: added.map((item) => ({ service: item.service, name: item.name, identifier: item.identifier, title: item.label, mime_type: item.mimeType || null })) }, 'Published ' + added.length + ' file(s) and added them to the media library.');
    }
  };

  const copyUrl = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setCopied(false); }
  };

  return (
    <section aria-labelledby="wpa-media-title">
      <ScreenTitle id="wpa-media-title" title="Media Library" action={{ label: 'Add New Media File', onClick: () => setUploaderOpen(!uploaderOpen) }} />

      {uploaderOpen ? (
        <div className="wpa-uploader">
          <p className="wpa-uploader__title">Select files to publish to QDN</p>
          <input type="file" multiple accept="image/*,video/*,audio/*,application/pdf" aria-label="Files to upload" onChange={(event) => setFiles(Array.from(event.target.files || []).slice(0, 10))} />
          {files.length > 0 ? <p>{files.length} file(s) selected: {files.map((file) => file.name).join(', ')}</p> : null}
          <p><button type="button" className="wpa-button-primary" onClick={upload} disabled={files.length === 0 || state === 'publishing'}>{state === 'publishing' ? 'Publishing…' : 'Publish ' + files.length + ' file(s)'}</button></p>
          <p className="wpa-muted">Up to 10 files at a time. Each file is a separate QDN publication approved in Qortal Hub; identical files are reused by content hash.</p>
        </div>
      ) : null}
      {message ? <StateNotice state={state === 'failed' ? 'error' : 'partial'} title={state === 'failed' ? 'Media not published' : 'Media'} message={message} /> : null}

      <div className="wpa-media-toolbar">
        <label className="visually-hidden" htmlFor="wpa-media-filter">Filter by type</label>
        <select id="wpa-media-filter" value={filter} onChange={(event) => setFilter(event.target.value as any)}>
          <option value="all">All media items</option>
          <option value="IMAGE">Images</option>
          <option value="other">Video, audio and files</option>
          {deletedKeys.length ? <option value="deleted">Deleted ({deletedKeys.length})</option> : null}
        </select>
        <span className="wpa-media-toolbar__count">{shown.length} item{shown.length === 1 ? '' : 's'}</span>
        <span className="wpa-bar__spacer" />
        <label className="visually-hidden" htmlFor="wpa-media-search">Search media</label>
        <input id="wpa-media-search" type="search" placeholder="Search media" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="button" className="wpa-button-secondary" onClick={searchQdn} disabled={searching}>{searching ? 'Searching…' : 'Search QDN'}</button>
      </div>

      {shown.length === 0 ? <p className="wpa-muted">No media items found.</p> : (
        <ul className="wpa-media-grid">
          {shown.map((item) => (
            <li key={item.key}>
              <button type="button" className={'wpa-media-grid__item' + (selected?.key === item.key ? ' is-selected' : '')} onClick={() => openDetails(item)} aria-label={'Details for ' + item.label}>
                {item.service === 'IMAGE'
                  ? <img src={createQdnResourceUrl(item.service, item.name, item.identifier)} alt="" loading="lazy" />
                  : <span className="wpa-media-grid__file">{item.service}<small>{item.label}</small></span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected ? (
        <div className="wpa-modal" role="dialog" aria-modal="true" aria-labelledby="wpa-attachment-title">
          <div className="wpa-modal__frame">
            <div className="wpa-modal__head">
              <h2 id="wpa-attachment-title">Attachment details</h2>
              <button type="button" className="wpa-modal__close" onClick={() => setSelected(null)} aria-label="Close dialog">×</button>
            </div>
            <div className="wpa-attachment">
              <div className="wpa-attachment__preview">
                {selected.service === 'IMAGE' ? <img src={createQdnResourceUrl(selected.service, selected.name, selected.identifier)} alt={selected.label} /> : <span className="wpa-media-grid__file">{selected.service}</span>}
              </div>
              <div className="wpa-attachment__info">
                <table className="wpa-form-table wpa-form-table--compact">
                  <tbody>
                    <tr><th scope="row">Service</th><td>{selected.service}</td></tr>
                    <tr><th scope="row">Publisher</th><td>{selected.name}</td></tr>
                    <tr><th scope="row">Identifier</th><td><code>{selected.identifier}</code></td></tr>
                    <tr><th scope="row">Used in</th><td>{selected.source}</td></tr>
                  </tbody>
                </table>
                {filter === 'deleted' ? (
                  <p><button type="button" className="wpa-button-primary" onClick={() => restore(selected)} disabled={busy || !canEdit}>Restore to library</button></p>
                ) : (
                  <form onSubmit={(event) => { event.preventDefault(); void saveDetails(); }}>
                    <label className="wpa-field">Title
                      <input value={details.title} maxLength={200} onChange={(event) => setDetails({ ...details, title: event.target.value })} disabled={!canEdit} />
                    </label>
                    {selected.service === 'IMAGE' ? (
                      <label className="wpa-field">Alternative text
                        <input value={details.alt} maxLength={300} onChange={(event) => setDetails({ ...details, alt: event.target.value })} disabled={!canEdit} />
                      </label>
                    ) : null}
                    {canEdit ? <p><button type="submit" className="wpa-button-primary" disabled={busy}>Update</button></p> : <p className="wpa-muted">Only the site owner can edit media details.</p>}
                  </form>
                )}
                <label className="wpa-field">File URL
                  <input readOnly value={createQdnResourceUrl(selected.service, selected.name, selected.identifier)} onFocus={(event) => event.currentTarget.select()} />
                </label>
                <p>
                  <button type="button" className="wpa-button-secondary" onClick={() => copyUrl(createQdnResourceUrl(selected.service, selected.name, selected.identifier))}>{copied ? 'Copied!' : 'Copy URL to clipboard'}</button>{' '}
                  <a href={createQdnResourceUrl(selected.service, selected.name, selected.identifier)} target="_blank" rel="noreferrer">View media file</a>
                </p>
                {filter !== 'deleted' && canEdit ? (
                  confirmDelete ? (
                    <p className="wpa-inline-edit" role="alert">
                      Delete this file from the library? Posts that already use it keep working.{' '}
                      <button type="button" className="button button--danger" onClick={deleteSelected} disabled={busy}>Delete file</button>
                      <button type="button" className="wpa-button-secondary" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</button>
                    </p>
                  ) : <p><button type="button" className="wpa-button-link wpa-button-link--delete" onClick={() => setConfirmDelete(true)}>Delete from library</button></p>
                ) : null}
                <p className="wpa-muted">QDN files themselves cannot be erased. Delete removes the file from this library and the site catalog; gallery images are removed in Galleries.</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
