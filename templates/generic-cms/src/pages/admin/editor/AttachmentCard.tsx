import { createContext, useContext, useEffect, useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { AttachmentView, type AttachmentMeta } from '../../../components/AttachmentView';
import { ListenPlayer } from '../../../components/ListenPlayer';
import { normalizeAttachmentMeta } from '../../../lib/attachments.js';
import { readFileBytes } from '../../../lib/mediaBytes.js';
import { sha256Hex } from '../../../lib/qortal.js';
import { BlockFrame } from './BlockFrame';
import type { AttachmentCapture, AttachmentStore } from './AttachmentTools';

const MAX_POSTER_BYTES = 10 * 1024 * 1024;

export const AttachmentEditorContext = createContext<{ store: AttachmentStore | null; onStatus: (message: string, error?: boolean) => void }>({ store: null, onStatus: () => undefined });

function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob || typeof URL.createObjectURL !== 'function') { setUrl(''); return undefined; }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** An attachment in the editor looks and works as it will in the published post. */
export function AttachmentCard(view: NodeViewProps) {
  const { store, onStatus } = useContext(AttachmentEditorContext);
  const meta = normalizeAttachmentMeta(view.node.attrs);
  const identifier = meta ? meta.identifier : '';
  const [capture, setCapture] = useState<AttachmentCapture | undefined>(() => store?.get(identifier));
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null);

  // A reopened draft reads its files from browser storage after the first render.
  useEffect(() => {
    let cancelled = false;
    setCapture(store?.get(identifier));
    void store?.ready?.then(() => { if (!cancelled) setCapture(store.get(identifier)); });
    return () => { cancelled = true; };
  }, [store, identifier]);
  const poster = capture?.poster || null;
  useEffect(() => { setPosterBlob(poster ? new Blob([poster.bytes as BlobPart], { type: poster.mimeType }) : null); }, [poster]);
  const localUrl = useObjectUrl(capture?.blob || null);
  const localPosterUrl = useObjectUrl(posterBlob);

  if (!meta) return <BlockFrame view={view} label="attachment" settings={null}><p>This attachment is not valid. Remove it and attach the file again.</p></BlockFrame>;

  const setPoster = async (file: File | undefined) => {
    if (!file || !store) return;
    if (!/^image\/(jpeg|png|webp|gif|avif)$/i.test(file.type)) { onStatus('The poster must be a JPEG, PNG, WebP, GIF or AVIF image.', true); return; }
    if (file.size > MAX_POSTER_BYTES) { onStatus('The poster image can be at most 10 MB.', true); return; }
    try {
      const bytes = await readFileBytes(file);
      const sha256 = await sha256Hex(bytes);
      if (view.editor.isDestroyed) return;
      const current = store.get(identifier) || { ...meta, blob: null, poster: null, posterIdentifier: '' } as AttachmentCapture;
      const next = { ...current, poster: { bytes, mimeType: file.type, filename: file.name, sha256 }, posterIdentifier: ('qms-cms-media-' + sha256.slice(0, 32)).slice(0, 64) };
      store.set(identifier, next);
      const saved = store.save ? await store.save(next) : false;
      if (view.editor.isDestroyed) return;
      setCapture(next);
      view.updateAttributes({ poster: next.posterIdentifier });
      onStatus((saved ? 'Poster saved locally for ' : 'Poster available in this editor session for ') + meta.title + '.');
    } catch {
      onStatus('The poster image could not be read. Re-select it.', true);
    }
  };

  return (
    <BlockFrame
      view={view}
      label={meta.filename}
      settings={(
        <>
          <label>Display title
            <input value={String(view.node.attrs.title || '')} maxLength={120} placeholder={meta.title} onChange={(event) => view.updateAttributes({ title: event.target.value })} />
          </label>
          {meta.kind === 'audio' ? (
            <label className="checkbox-label">
              <input type="checkbox" checked={meta.narration} onChange={(event) => view.updateAttributes({ narration: event.target.checked })} />
              This is the spoken version of the text. Readers see "Listen to this article".
            </label>
          ) : null}
          {meta.kind === 'video' ? (
            <label>Poster image (optional, otherwise a frame from the video is used)
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => { void setPoster(event.target.files ? event.target.files[0] : undefined); event.target.value = ''; }} />
            </label>
          ) : null}
          <p className="muted">{capture?.blob ? 'The file is published together with the post.' : 'The published file will be checked on QDN.'}</p>
        </>
      )}
    >
      {meta.narration
        ? <ListenPlayer meta={meta as AttachmentMeta} localUrl={localUrl || undefined} />
        : <AttachmentView meta={meta as AttachmentMeta} localUrl={localUrl || undefined} localPosterUrl={localPosterUrl || undefined} />}
    </BlockFrame>
  );
}
