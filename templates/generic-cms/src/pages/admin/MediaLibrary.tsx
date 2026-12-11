import { useMemo, useState } from 'react';
import type { CmsDataset, Gallery, ViewerIdentity } from '../../types';
import { createQdnResourceUrl, searchQdnResources } from '../../lib/qortal.js';
import { publishMediaFile } from '../../lib/publish.js';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';
import { StateNotice } from '../../components/StateNotice';
import { ScreenTitle } from './AdminShell';

type LibraryItem = { key: string; service: string; name: string; identifier: string; label: string; source: string; mimeType?: string | null };
const itemKey = (service: string, name: string, identifier: string) => service + '/' + name + '/' + identifier;

/** Media library: every image and file the catalog and galleries reference,
 * QDN search for more, and uploads that publish each file once to QDN. */
export function MediaLibrary(props: {
  identity: ViewerIdentity;
  name: string;
  siteId?: string;
  deployment?: any;
  dataset: CmsDataset | null;
  galleries: Gallery[];
}) {
  const scope = useMemo(() => storageScope({ deployment: props.deployment, identity: props.identity, siteId: props.siteId || '' }), [props.deployment, props.identity, props.siteId]);
  const [uploaderOpen, setUploaderOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [state, setState] = useState<'idle' | 'publishing' | 'failed' | 'done'>('idle');
  const [message, setMessage] = useState('');
  const [uploaded, setUploaded] = useState<LibraryItem[]>([]);
  const [remote, setRemote] = useState<LibraryItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<'all' | 'IMAGE' | 'other'>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LibraryItem | null>(null);
  const [copied, setCopied] = useState(false);

  const library = useMemo(() => {
    const list: LibraryItem[] = [...uploaded];
    for (const media of props.dataset ? props.dataset.media : []) {
      if (media.qdn && media.qdn.identifier) {
        const name = media.qdn.name || props.name;
        list.push({ key: itemKey(media.qdn.service, name, media.qdn.identifier), service: media.qdn.service, name, identifier: media.qdn.identifier, label: media.alt || media.qdn.identifier, source: media.role || 'content' });
      }
    }
    for (const gallery of props.galleries) {
      for (const image of gallery.images) {
        list.push({ key: itemKey(image.service, image.name, image.identifier), service: image.service, name: image.name, identifier: image.identifier, label: image.caption || image.alt || gallery.title, source: 'gallery: ' + gallery.title, mimeType: image.mimeType || null });
      }
    }
    list.push(...remote);
    const seen = new Set<string>();
    return list.filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)));
  }, [uploaded, remote, props.dataset, props.galleries, props.name]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return library.filter((item) => (filter === 'all' || (filter === 'IMAGE' ? item.service === 'IMAGE' : item.service !== 'IMAGE'))
      && (!q || item.label.toLowerCase().includes(q) || item.identifier.toLowerCase().includes(q)));
  }, [library, filter, query]);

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
              <button type="button" className={'wpa-media-grid__item' + (selected?.key === item.key ? ' is-selected' : '')} onClick={() => setSelected(item)} aria-label={'Details for ' + item.label}>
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
                    <tr><th scope="row">Title</th><td>{selected.label}</td></tr>
                    <tr><th scope="row">Service</th><td>{selected.service}</td></tr>
                    <tr><th scope="row">Publisher</th><td>{selected.name}</td></tr>
                    <tr><th scope="row">Identifier</th><td><code>{selected.identifier}</code></td></tr>
                    <tr><th scope="row">Used in</th><td>{selected.source}</td></tr>
                  </tbody>
                </table>
                <label className="wpa-field">File URL
                  <input readOnly value={createQdnResourceUrl(selected.service, selected.name, selected.identifier)} onFocus={(event) => event.currentTarget.select()} />
                </label>
                <p>
                  <button type="button" className="wpa-button-secondary" onClick={() => copyUrl(createQdnResourceUrl(selected.service, selected.name, selected.identifier))}>{copied ? 'Copied!' : 'Copy URL to clipboard'}</button>{' '}
                  <a href={createQdnResourceUrl(selected.service, selected.name, selected.identifier)} target="_blank" rel="noreferrer">View media file</a>
                </p>
                <p className="wpa-muted">QDN files cannot be deleted. Remove a file from posts and galleries to stop showing it.</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
