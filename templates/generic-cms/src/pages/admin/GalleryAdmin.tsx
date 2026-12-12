import { useEffect, useMemo, useRef, useState } from 'react';
import type { CmsDataset, Gallery, GalleryImage, ViewerIdentity } from '../../types';
import { StateNotice } from '../../components/StateNotice';
import { deleteGallery, loadGalleryCatalog, publishGalleryDraft } from '../../lib/authoring.js';
import { ScreenTitle } from './AdminShell';
import type { ReactNode } from 'react';
import { cmsConfig } from '../../config/cmsConfig';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';
import { prepareMediaResource, quotePublication } from '../../lib/publish.js';
import { readFileBytes } from '../../lib/mediaBytes.js';
import { ConfirmPublishDialog, type PublishPhase } from '../../components/ConfirmPublishDialog';
import type { PublishRow } from '../../components/PublishProgress';
import { beginPublication, continueInBackground, runningPublication, STILL_CHECKING, useBackgroundCheck, useFinishedPublications } from '../../lib/publicationActivity';
import { MAX_BATCH_IMAGES, gallerySlug, validateGalleryDraft } from '../../lib/gallery.js';
import { createQdnResourceUrl } from '../../lib/qortal.js';
import { sanitizeSlugTyping, slugify, uniqueSlug } from '../../lib/slug.js';

interface LocalImage {
  key: string;
  file: File;
  caption: string;
  preview: string;
}

export function GalleryAdmin(props: {
  identity: ViewerIdentity;
  name: string;
  siteId: string;
  dataset: CmsDataset | null;
  galleries: Gallery[];
  onRefresh: () => void;
}) {
  const scope = storageScope({ deployment: (cmsConfig as any).deployment, identity: props.identity, siteId: props.siteId });
  const [revision, setRevision] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [locals, setLocals] = useState<LocalImage[]>([]);
  const [state, setState] = useState<'idle' | 'publishing' | 'verifying' | 'verified' | 'failed' | 'ambiguous' | 'partial'>('idle');
  const [message, setMessage] = useState('');
  const [fee, setFee] = useState('Checking node fee...');
  const [plan, setPlan] = useState<{ merged: any; resources: any[]; added: number; timestamp: number } | null>(null);
  const [progress, setProgress] = useState<PublishRow[]>([]);
  const openPlan = useRef<unknown>(null);
  openPlan.current = plan;
  // Until a background check ends, the galleries listed here are out of date.
  const checking = useBackgroundCheck('galleries');
  const finishedChecks = useFinishedPublications('galleries');
  useEffect(() => () => { openPlan.current = null; continueInBackground('galleries'); }, []);
  const [planFee, setPlanFee] = useState('Checking node fee...');

  const existingMedia = useMemo(() => {
    const list: GalleryImage[] = [];
    for (const gallery of props.galleries) list.push(...gallery.images);
    if (props.dataset) {
      for (const media of props.dataset.media) {
        if (media.qdn && media.qdn.identifier) {
          list.push({ service: media.qdn.service, name: media.qdn.name || props.name, identifier: media.qdn.identifier, caption: media.alt || '', alt: media.alt || '' } as GalleryImage);
        }
      }
    }
    const seen = new Set<string>();
    return list.filter((image) => {
      const key = image.service + '/' + image.identifier;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [props.galleries, props.dataset, props.name]);

  useEffect(() => {
    let cancelled = false;
    loadGalleryCatalog(props.name).then((result) => {
      if (cancelled) return;
      setRevision(result.ok ? Number(result.catalog.revision) || 0 : 0);
      setCatalogLoading(false);
    });
    quotePublication(1 + MAX_BATCH_IMAGES).then((quote) => { if (!cancelled) setFee(quote.label); }).catch(() => { if (!cancelled) setFee('Fee unavailable.'); });
    return () => { cancelled = true; };
  }, [props.name, finishedChecks]);

  const startNew = () => {
    setEditing({ id: 'gallery-' + Date.now().toString(36), slug: '', title: '', description: '', images: [], slugTouched: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    setLocals([]);
    setState('idle');
    setMessage('');
  };

  const edit = (gallery: Gallery) => {
    if (checking) { setState('idle'); setMessage('The last gallery change is still being checked on QDN. Try again in a moment.'); return; }
    // An existing gallery keeps its published slug when the title changes.
    setEditing({ ...gallery, images: [...gallery.images], slugTouched: true });
    setLocals([]);
    setState('idle');
    setMessage('');
  };

  const takenGallerySlugs = () => new Set(
    props.galleries.filter((gallery) => !editing || gallery.id !== editing.id).map((gallery) => gallery.slug)
  );

  const changeGalleryTitle = (value: string) => {
    if (!editing) return;
    const base = slugify(value);
    const nextSlug = editing.slugTouched || !base ? editing.slug : uniqueSlug(base, takenGallerySlugs());
    setEditing({ ...editing, title: value, slug: nextSlug });
  };

  const regenerateGallerySlug = () => {
    if (!editing) return;
    const base = slugify(editing.title);
    setEditing({ ...editing, slug: base ? uniqueSlug(base, takenGallerySlugs()) : '', slugTouched: false });
  };

  const moveImage = (index: number, delta: number) => {
    if (!editing) return;
    const target = index + delta;
    if (target < 0 || target >= editing.images.length) return;
    const images = [...editing.images];
    const [moved] = images.splice(index, 1);
    images.splice(target, 0, moved);
    setEditing({ ...editing, images });
  };

  const addFiles = (files: FileList | null) => {
    const accepted = Array.from(files || []);
    const room = MAX_BATCH_IMAGES - locals.length;
    if (accepted.length > room) setMessage('A batch can add at most ' + MAX_BATCH_IMAGES + ' images. ' + (accepted.length - room) + ' file(s) were not added.');
    const next = accepted.slice(0, Math.max(0, room)).map((file) => ({
      key: file.name + file.size + file.lastModified,
      file,
      caption: '',
      preview: typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : ''
    }));
    setLocals((current) => [...current, ...next]);
  };

  const addExisting = (image: GalleryImage) => {
    if (!editing) return;
    if (editing.images.some((item: GalleryImage) => item.service === image.service && item.identifier === image.identifier)) {
      setMessage('That image is already in this gallery.');
      return;
    }
    setEditing({ ...editing, images: [...editing.images, { ...image }] });
  };

  const removeImage = (index: number) => setEditing({ ...editing, images: editing.images.filter((_: unknown, itemIndex: number) => itemIndex !== index) });

  // Step 1: capture bytes (before any await that could outlive an Android
  // content URI), compute every resource and open the confirmation dialog.
  const startPublish = async () => {
    if (!editing) return;
    if (locals.length > MAX_BATCH_IMAGES) { setState('failed'); setMessage('A batch can publish at most ' + MAX_BATCH_IMAGES + ' images.'); return; }
    const timestamp = Number(editing.publishTimestamp) || Date.now();
    const added: GalleryImage[] = [];
    const resources: any[] = [];
    try {
      for (const local of locals) {
        const bytes = await readFileBytes(local.file);
        const prepared = await prepareMediaResource({
          name: props.name, bytes, filename: local.file.name, mimeType: local.file.type,
          title: local.caption || local.file.name
        });
        if (!resources.some((item) => item.identifier === prepared.resource.identifier)) resources.push(prepared.resource);
        added.push({
          service: prepared.ref.service, name: prepared.ref.name, identifier: prepared.ref.identifier,
          mimeType: prepared.ref.mimeType, bytes: prepared.ref.bytes, sha256: prepared.ref.sha256,
          caption: local.caption, alt: local.caption || local.file.name
        });
      }
    } catch (error) {
      setState('failed');
      setMessage('An image could not be read from this device. Re-select it and try again. ' + (error instanceof Error ? error.message : String(error)));
      return;
    }
    const seen = new Set<string>();
    const mergedImages = [...editing.images, ...added].filter((image) => {
      const key = image.service + '/' + image.identifier;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const merged = { ...editing, images: mergedImages, updatedAt: new Date(timestamp).toISOString(), publishTimestamp: timestamp };
    merged.slug = merged.slug || gallerySlug(merged.title, props.galleries);
    const validation = validateGalleryDraft(merged, { newImages: locals });
    if (!validation.ok) {
      setState('failed');
      setMessage(validation.errors.join(' '));
      return;
    }
    setState('idle');
    setMessage('');
    setPlan({ merged, resources, added: added.length, timestamp });
    quotePublication(resources.length + 1).then((quote) => setPlanFee(quote.label)).catch(() => setPlanFee('Fee unavailable.'));
  };

  // Step 2: one Hub approval for all images plus the catalog.
  const confirmPublish = async () => {
    if (!plan) return;
    if (runningPublication('galleries')) { setState('failed'); setMessage(STILL_CHECKING); return; }
    const job = beginPublication('galleries', 'Gallery “' + plan.merged.title + '”');
    const open = () => openPlan.current === plan;
    setProgress([]);
    setState('publishing');
    setMessage('Waiting for Qortal Hub approval of the combined publication...');
    const result: any = await publishGalleryDraft({
      identity: props.identity,
      name: props.name,
      siteId: props.siteId,
      gallery: plan.merged,
      newImageCount: plan.added,
      baseRevision: revision,
      storage: createScopedStorage(localStorage, scope),
      now: plan.timestamp,
      extraResources: plan.resources,
      onProgress: (rows: PublishRow[], info?: { published: boolean }) => {
        job.update(rows, info?.published);
        if (!open()) return;
        setProgress(rows);
        if (info?.published) setState('verifying');
      }
    });
    const done = 'Gallery published and verified. ' + plan.added + ' new image(s).';
    job.finish(result.ok, result.ok ? done : result.message || 'Gallery publication could not be confirmed.');
    if (!result.ok) {
      if (!open()) return;
      setState(result.state === 'ambiguous' ? 'ambiguous' : result.state === 'partial' ? 'partial' : 'failed');
      setMessage(result.message || 'Gallery publication failed.');
      return;
    }
    setRevision(result.catalog.revision);
    props.onRefresh();
    if (!open()) return;
    setState('verified');
    setMessage(done);
    setEditing(null);
    setLocals([]);
  };

  /** Close the window. Once everything is sent, the check goes on without it. */
  const closePublishWindow = () => {
    setPlan(null);
    if (state === 'verifying' && continueInBackground('galleries')) { setEditing(null); setLocals([]); setState('idle'); setMessage(''); }
    else if (state === 'verified') setState('idle');
  };

  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const removeGalleryNow = async (gallery: Gallery) => {
    if (runningPublication('galleries')) { setState('failed'); setMessage(STILL_CHECKING); return; }
    setState('publishing');
    setMessage('Waiting for Qortal Hub approval...');
    const result: any = await deleteGallery({
      identity: props.identity, name: props.name, siteId: props.siteId, galleryId: gallery.id,
      baseRevision: revision, storage: createScopedStorage(localStorage, scope)
    });
    setConfirmingDelete(null);
    if (!result.ok) { setState(result.state === 'ambiguous' ? 'ambiguous' : 'failed'); setMessage(result.message || 'The gallery could not be deleted.'); return; }
    setRevision(result.catalog.revision);
    setState('verified');
    setMessage('Gallery “' + gallery.title + '” deleted. Its images stay in the media library.');
    props.onRefresh();
  };
  const box = (id: string, title: string, children: ReactNode) => (
    <section className="wpa-postbox" aria-labelledby={'wpa-gbox-' + id}>
      <h2 id={'wpa-gbox-' + id} className="wpa-postbox__title">{title}</h2>
      <div className="wpa-postbox__inside">{children}</div>
    </section>
  );
  const dialogPhase: PublishPhase = !plan ? 'confirm'
    : state === 'publishing' ? 'publishing'
    : state === 'verifying' ? 'verifying'
    : state === 'verified' ? 'success'
    : state === 'partial' ? 'partial'
    : state === 'ambiguous' ? 'ambiguous'
    : state === 'failed' ? 'error'
    : 'confirm';

  if (catalogLoading) return <p className="wpa-muted">Reading the gallery catalog...</p>;
  const q = query.trim().toLowerCase();
  const listed = props.galleries.filter((gallery) => !q || gallery.title.toLowerCase().includes(q) || gallery.slug.includes(q));
  return (
    <section aria-labelledby="gallery-admin-title">
      <ScreenTitle id="gallery-admin-title" title={!editing ? 'Galleries' : props.galleries.some((gallery) => gallery.id === editing.id) ? 'Edit Gallery' : 'Add New Gallery'} action={{ label: 'Add New Gallery', onClick: startNew }} />
      {state === 'failed' ? <StateNotice state="error" title="Gallery not published" message={message} /> : null}
      {state === 'ambiguous' ? <StateNotice state="partial" title="Publication unconfirmed" message={message + ' It was not resent automatically.'} /> : null}
      {state === 'verified' ? <StateNotice state="partial" title="Galleries updated" message={message} /> : null}
      {state !== 'failed' && state !== 'ambiguous' && state !== 'verified' ? <p className="admin-message" role="status" aria-live="polite">{message}</p> : null}
      {!editing ? (
        <>
          <div className="wpa-tablenav">
            <form className="wpa-search-box" role="search" onSubmit={(event) => event.preventDefault()}>
              <label className="visually-hidden" htmlFor="wpa-gallery-search">Search galleries</label>
              <input id="wpa-gallery-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
            </form>
            <div className="wpa-tablenav__pages"><span className="wpa-tablenav__count">{listed.length} item{listed.length === 1 ? '' : 's'}</span></div>
          </div>
          <table className="wpa-list-table">
            <thead>
              <tr>
                <th scope="col" className="wpa-list-table__thumb"><span className="visually-hidden">Cover</span></th>
                <th scope="col" className="wpa-list-table__primary">Title</th>
                <th scope="col" className="wpa-num">Images</th>
                <th scope="col">Slug</th>
                <th scope="col">Date</th>
              </tr>
            </thead>
            <tbody>
              {listed.length === 0 ? <tr><td colSpan={5} className="wpa-list-table__empty">{props.galleries.length ? 'No galleries found.' : 'No published galleries yet.'}</td></tr> : listed.map((gallery) => {
                const cover = gallery.images[0];
                return (
                  <tr key={gallery.id}>
                    <td className="wpa-list-table__thumb">{cover ? <img src={createQdnResourceUrl(cover.service, cover.name, cover.identifier)} alt="" loading="lazy" /> : null}</td>
                    <td className="wpa-list-table__primary">
                      <strong><button type="button" className="wpa-button-link wpa-row-title" onClick={() => edit(gallery)}>{gallery.title}</button></strong>
                      {confirmingDelete === gallery.id ? (
                        <div className="wpa-inline-edit">
                          <span role="alert">Delete the gallery “{gallery.title}”? Its images stay in the media library.</span>
                          <button type="button" className="button button--danger" onClick={() => removeGalleryNow(gallery)} disabled={state === 'publishing'}>Delete gallery</button>
                          <button type="button" className="wpa-button-secondary" onClick={() => setConfirmingDelete(null)}>Cancel</button>
                        </div>
                      ) : null}
                      <div className="wpa-row-actions">
                        <button type="button" className="wpa-button-link" aria-label={'Edit ' + gallery.title} onClick={() => edit(gallery)}>Edit</button> |{' '}
                        <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Delete ' + gallery.title} onClick={() => setConfirmingDelete(gallery.id)}>Delete</button> |{' '}
                        <a href={'#/gallery/' + encodeURIComponent(gallery.slug)}>View</a>
                      </div>
                    </td>
                    <td className="wpa-num">{gallery.images.length}</td>
                    <td>{gallery.slug}</td>
                    <td>{gallery.updatedAt ? new Date(gallery.updatedAt).toLocaleDateString() : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="wpa-muted">Gallery catalog <code>DOCUMENT / {props.name} / qms-cms-galleries</code>, revision {revision}. Fee estimate per batch: {fee}</p>
        </>
      ) : (
        <div className="wpa-poststuff">
          <div className="wpa-post-body">
            <div className="wpa-titlediv">
              <label className="visually-hidden" htmlFor="wpa-gallery-title">Gallery title</label>
              <input id="wpa-gallery-title" className="wpa-title" value={editing.title} maxLength={120} placeholder="Add gallery title" onChange={(event) => changeGalleryTitle(event.target.value)} />
              <div className="wpa-permalink">
                <label htmlFor="wpa-gallery-slug">Slug</label>
                <input id="wpa-gallery-slug" value={editing.slug} onChange={(event) => setEditing({ ...editing, slug: sanitizeSlugTyping(event.target.value), slugTouched: true })} />
                <button type="button" className="wpa-button-secondary" onClick={regenerateGallerySlug}>Regenerate slug</button>
              </div>
            </div>
            {box('description', 'Description', <label className="wpa-field"><span className="visually-hidden">Description</span><textarea rows={3} value={editing.description} maxLength={600} onChange={(event) => setEditing({ ...editing, description: event.target.value })} /></label>)}
            {box('images', 'Images in this gallery (' + editing.images.length + ')', editing.images.length === 0 ? <p className="wpa-muted">No images yet. Add local images or reuse published media below.</p> : (
              <ul className="gallery-admin-grid">
                {editing.images.map((image: GalleryImage, index: number) => (
                  <li key={image.service + image.identifier}>
                    <img src={createQdnResourceUrl(image.service, image.name, image.identifier)} alt={image.alt || ''} />
                    <label>Caption<input value={image.caption || ''} onChange={(event) => {
                      const images = editing.images.map((item: GalleryImage, itemIndex: number) => itemIndex === index ? { ...item, caption: event.target.value, alt: event.target.value } : item);
                      setEditing({ ...editing, images });
                    }} /></label>
                    <label>Alt text<input value={image.alt || ''} onChange={(event) => {
                      const images = editing.images.map((item: GalleryImage, itemIndex: number) => itemIndex === index ? { ...item, alt: event.target.value } : item);
                      setEditing({ ...editing, images });
                    }} /></label>
                    <div className="wpa-row-actions wpa-row-actions--visible">
                      <button type="button" className="wpa-button-link" aria-label={'Move image ' + (index + 1) + ' up'} onClick={() => moveImage(index, -1)} disabled={index === 0}>Move up</button> |{' '}
                      <button type="button" className="wpa-button-link" aria-label={'Move image ' + (index + 1) + ' down'} onClick={() => moveImage(index, 1)} disabled={index === editing.images.length - 1}>Move down</button> |{' '}
                      <button type="button" className="wpa-button-link wpa-button-link--delete" onClick={() => removeImage(index)}>Remove</button>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
            {box('upload', 'Add a batch of local images (max ' + MAX_BATCH_IMAGES + ')', (
              <>
                <input type="file" multiple accept="image/*" onChange={(event) => addFiles(event.target.files)} aria-describedby="gallery-batch-help" />
                <p id="gallery-batch-help" className="wpa-muted">Selected {locals.length} of {MAX_BATCH_IMAGES}. Add captions before publishing. Android file selection depends on the Hub version; when unavailable, reuse existing QDN images.</p>
                {locals.length > 0 ? (
                  <ul className="gallery-admin-grid">
                    {locals.map((local, index) => (
                      <li key={local.key}>
                        <img src={local.preview} alt="" />
                        <span>{local.file.name}</span>
                        <label>Caption<input value={local.caption} onChange={(event) => setLocals((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, caption: event.target.value } : item))} /></label>
                        <button type="button" className="wpa-button-link wpa-button-link--delete" onClick={() => setLocals((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ))}
            {box('reuse', 'Reuse existing QDN media', existingMedia.length === 0 ? <p className="wpa-muted">No existing media found in the catalog or galleries.</p> : (
              <ul className="gallery-admin-grid gallery-admin-grid--compact">
                {existingMedia.slice(0, 40).map((image) => (
                  <li key={image.service + image.identifier}>
                    <img src={createQdnResourceUrl(image.service, image.name, image.identifier)} alt={image.alt || ''} loading="lazy" />
                    <button type="button" className="wpa-button-secondary" onClick={() => addExisting(image)}>Add</button>
                  </li>
                ))}
              </ul>
            ))}
          </div>
          <div className="wpa-post-sidebar">
            {box('publish', 'Publish', (
              <div className="wpa-submitbox">
                <div className="wpa-minor-publishing">
                  <div className="wpa-misc-pub">Images: <strong>{editing.images.length}</strong>{locals.length ? ' + ' + locals.length + ' new' : ''}</div>
                  <div className="wpa-misc-pub">Fee estimate: <strong>{fee}</strong></div>
                </div>
                <div className="wpa-major-publishing">
                  <button type="button" className="wpa-button-link" onClick={() => { setEditing(null); setLocals([]); }}>← All galleries</button>
                  <button type="button" className="wpa-button-primary" onClick={startPublish} disabled={state === 'publishing'}>Publish gallery…</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {plan ? (
        <ConfirmPublishDialog
          title="Confirm gallery publication"
          phase={dialogPhase}
          progress={progress}
          statusMessage={message}
          onConfirm={confirmPublish}
          onCancel={() => setPlan(null)}
          onClose={closePublishWindow}
        >
          <p className="muted">One Qortal Hub approval publishes every resource below. Publishing is sequential and not atomic; each resource is verified afterwards.</p>
          <ul>
            {plan.resources.map((item) => <li key={item.identifier}>{item.service} / {props.name} / {item.identifier}</li>)}
            <li>DOCUMENT / {props.name} / qms-cms-galleries (revision {revision + 1})</li>
          </ul>
          <dl className="meta-grid">
            <div><dt>Gallery</dt><dd>{plan.merged.title}</dd></div>
            <div><dt>Resources</dt><dd>{plan.resources.length + 1}</dd></div>
            <div><dt>Total fee</dt><dd>{planFee}</dd></div>
            <div><dt>Signer</dt><dd>{props.identity.address}</dd></div>
          </dl>
        </ConfirmPublishDialog>
      ) : null}
    </section>
  );
}


