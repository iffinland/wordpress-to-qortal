import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AttachmentIcon, FileTypeIcon, PlayIcon } from './AttachmentIcons';
import { AttachmentDialog } from './AttachmentDialog';
import { ChatLinkButton } from './ChatLinkButton';
import { extensionOf, formatBytes } from '../lib/attachments.js';
import { createQdnResourceUrl, hasQortalBridge, saveQdnFile } from '../lib/qortal.js';
import { copyText } from '../lib/clipboard.js';
import { markdownToSafeHtml } from '../lib/miniMarkdown.js';

export const PREVIEW_TEXT_CAP = 256 * 1024;
const PDF_MAX_BYTES = 25 * 1024 * 1024;
/** Larger text files are not opened by themselves; the reader presses Preview. */
const SNIPPET_MAX_FILE_BYTES = 256 * 1024;
const SNIPPET_BYTES = 2048;
const SNIPPET_LINES = 4;

export interface AttachmentMeta {
  kind: string; service: string; identifier: string; name: string; filename: string; title: string;
  mime: string; size: number; poster: string; preview: 'txt' | 'md' | 'pdf' | null; sha256?: string; narration?: boolean;
}

/** Read at most `cap` bytes of a response as text. */
async function fetchCapped(url: string, cap: number) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('The file could not be loaded (HTTP ' + response.status + ').');
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !response.body.getReader) {
    const text = await response.text();
    return { text: text.slice(0, cap), truncated: text.length > cap, total: text.length };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (received >= cap) { truncated = true; await reader.cancel(); break; }
  }
  const merged = new Uint8Array(Math.min(received, cap));
  let offset = 0;
  for (const chunk of chunks) {
    const take = Math.min(chunk.length, merged.length - offset);
    if (take <= 0) break;
    merged.set(chunk.subarray(0, take), offset);
    offset += take;
  }
  return { text: new TextDecoder('utf-8', { fatal: false }).decode(merged), truncated, total };
}

/** The pages as drawn by pdf.js, or the extracted text when they cannot be drawn. */
function PdfPreview(props: { meta: AttachmentMeta; url: string }) {
  const { meta, url } = props;
  const pagesRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<{ phase: 'loading' | 'pages' | 'text' | 'error'; text?: string; truncated?: boolean; message?: string }>({ phase: 'loading' });
  useEffect(() => {
    let cancelled = false;
    const container = pagesRef.current;
    (async () => {
      try {
        if (meta.size > PDF_MAX_BYTES) throw new Error('This PDF is too large to preview (' + formatBytes(meta.size) + ').');
        const response = await fetch(url);
        if (!response.ok) throw new Error('The file could not be loaded (HTTP ' + response.status + ').');
        const bytes = new Uint8Array(await response.arrayBuffer());
        const pdf = await import('../lib/pdfText.js');
        try {
          if (!container) throw new Error('The preview was closed.');
          const result = await pdf.renderPdfPages(bytes, container, {
            cancelled: () => cancelled,
            onPage: () => { if (!cancelled) setState((current) => (current.phase === 'loading' ? { phase: 'pages' } : current)); }
          });
          if (!cancelled) setState({ phase: 'pages', truncated: result.truncated });
        } catch {
          if (cancelled) return;
          if (container) container.replaceChildren();
          const result = await pdf.extractPdfText(bytes);
          if (!result.text) throw new Error('No readable text was found. This PDF may be scanned images.');
          if (!cancelled) setState({ phase: 'text', text: result.text, truncated: result.truncated });
        }
      } catch (error) {
        if (!cancelled) setState({ phase: 'error', message: error instanceof Error ? error.message : 'The preview could not be created.' });
      }
    })();
    return () => { cancelled = true; if (container) container.replaceChildren(); };
  }, [url, meta.size]);
  return (
    <>
      {state.phase === 'loading' ? <p role="status" aria-busy="true">Loading preview…</p> : null}
      {state.phase === 'error' ? <p role="alert">{state.message} Use Download to open the file on your device.</p> : null}
      {state.truncated ? <p className="muted" role="status">Showing the first pages only.</p> : null}
      <div ref={pagesRef} className="attachment-preview attachment-preview--pdf" />
      {state.phase === 'text' ? <pre className="attachment-preview attachment-preview--text">{state.text}</pre> : null}
    </>
  );
}

function PreviewBody(props: { meta: AttachmentMeta; url: string }) {
  const { meta, url } = props;
  const [state, setState] = useState<{ phase: 'loading' | 'ready' | 'error'; text?: string; html?: string; truncated?: boolean; message?: string }>({ phase: 'loading' });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchCapped(url, PREVIEW_TEXT_CAP);
        if (cancelled) return;
        if (meta.preview === 'md') setState({ phase: 'ready', html: markdownToSafeHtml(result.text), truncated: result.truncated });
        else setState({ phase: 'ready', text: result.text, truncated: result.truncated });
      } catch (error) {
        if (!cancelled) setState({ phase: 'error', message: error instanceof Error ? error.message : 'The preview could not be created.' });
      }
    })();
    return () => { cancelled = true; };
  }, [url, meta.preview]);

  if (state.phase === 'loading') return <p role="status" aria-busy="true">Loading preview…</p>;
  if (state.phase === 'error') return <p role="alert">{state.message} Use Download to open the file on your device.</p>;
  return (
    <>
      {state.truncated ? <p className="muted" role="status">{'Showing the first ' + formatBytes(PREVIEW_TEXT_CAP) + ' only. Use Download full file for the rest.'}</p> : null}
      {state.html != null
        ? <div className="attachment-preview attachment-preview--md" dangerouslySetInnerHTML={{ __html: state.html }} />
        : <pre className="attachment-preview attachment-preview--text">{state.text}</pre>}
    </>
  );
}

/** The first lines of a small text file, read only once the card is on screen. */
function TextSnippet(props: { url: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      fetchCapped(props.url, SNIPPET_BYTES)
        .then((result) => { if (!cancelled) setText(result.text.split(/\r?\n/).slice(0, SNIPPET_LINES).join('\n').trim()); })
        .catch(() => undefined); // The Preview button reports a missing file.
    });
    observer.observe(element);
    return () => { cancelled = true; observer.disconnect(); };
  }, [props.url]);
  return <div ref={ref}>{text ? <pre className="attachment__snippet">{text}</pre> : null}</div>;
}

/**
 * Download through Qortal Hub when it is there: Hub streams the file from its
 * own node and keeps the file name. In a browser the link works by itself.
 */
export function DownloadLink(props: { meta: AttachmentMeta; url: string; label: string; local: boolean }) {
  const { meta, url, label } = props;
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const busy = useRef(false);
  const save = async (event: React.MouseEvent) => {
    if (props.local || !hasQortalBridge()) return;
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setStatus({ text: 'Confirm the download in Qortal Hub.', error: false });
    const result = await saveQdnFile(meta, meta.filename);
    busy.current = false;
    setStatus(result.ok ? { text: 'Saved by Qortal Hub.', error: false } : { text: 'The file was not saved. ' + result.message, error: true });
  };
  return (
    <>
      <a className="button button--ghost attachment__download" href={url} download={meta.filename} rel="noopener noreferrer" aria-label={label + ' ' + meta.filename} onClick={(event) => { void save(event); }}>{label}</a>
      {status ? <span className={'attachment__status' + (status.error ? ' attachment__status--error' : '')} role={status.error ? 'alert' : 'status'}>{status.text}</span> : null}
    </>
  );
}

export function ChecksumButton(props: { sha256: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) return undefined;
    const timer = window.setTimeout(() => setCopied(null), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <button type="button" className="button button--ghost" title={props.sha256} onClick={() => { void copyText(props.sha256).then(setCopied); }}>Copy SHA-256</button>
      {copied === null ? null : <span className="attachment__status" role="status">{copied ? 'Checksum copied.' : 'Copy it by hand: ' + props.sha256}</span>}
    </>
  );
}

/**
 * @param localUrl the editor passes the picked file here, because an
 * attachment is on QDN only after the post is published.
 */
export function AttachmentView(props: { meta: AttachmentMeta; localUrl?: string; localPosterUrl?: string }) {
  const { meta } = props;
  const url = props.localUrl || createQdnResourceUrl(meta.service, meta.name, meta.identifier);
  const posterUrl = props.localPosterUrl || (meta.poster ? createQdnResourceUrl('IMAGE', meta.name, meta.poster) : '');
  const [playing, setPlaying] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [large, setLarge] = useState<{ from: number } | null>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const largeRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => { if (playing && videoRef.current) { const p = videoRef.current.play(); if (p && p.catch) p.catch(() => undefined); } }, [playing]);
  useEffect(() => { setPosterFailed(false); }, [posterUrl]);

  const download = (label: string) => <DownloadLink meta={meta} url={url} label={label} local={Boolean(props.localUrl)} />;
  // The window belongs to the page, not to the paragraph or table cell around the card.
  const overlay = (dialog: React.ReactElement) => createPortal(dialog, document.querySelector('.wpa') || document.querySelector('.qms-app') || document.body);

  if (meta.kind === 'audio') {
    return (
      <div className="attachment attachment--audio">
        <div className="attachment__head">
          <AttachmentIcon kind="audio" />
          <span className="attachment__info">
            <span className="attachment__title">{meta.title}</span>
            {meta.size ? <span className="attachment__meta">{formatBytes(meta.size)}</span> : null}
          </span>
        </div>
        <audio controls preload="none" src={url} aria-label={meta.title} className="attachment__audio" />
        <div className="attachment__actions">{download('Download')}</div>
      </div>
    );
  }

  if (meta.kind === 'video') {
    const openLarge = () => {
      const from = videoRef.current ? videoRef.current.currentTime || 0 : 0;
      if (videoRef.current) videoRef.current.pause();
      setLarge({ from });
    };
    const closeLarge = () => {
      if (largeRef.current && videoRef.current) videoRef.current.currentTime = largeRef.current.currentTime || 0;
      setLarge(null);
    };
    return (
      <div className="attachment attachment--video">
        <div className="attachment__media">
          {playing ? (
            <video ref={videoRef} controls playsInline preload="none" poster={posterUrl || undefined} src={url} aria-label={meta.title} className="attachment__video" />
          ) : (
            <button type="button" className="attachment__poster" onClick={() => setPlaying(true)} aria-label={'Play video: ' + meta.title}>
              {posterUrl && !posterFailed
                ? <img src={posterUrl} alt="" loading="lazy" onError={() => setPosterFailed(true)} />
                : <span className="attachment__placeholder" aria-hidden="true" />}
              <span className="attachment__play"><PlayIcon /></span>
            </button>
          )}
        </div>
        <div className="attachment__caption">
          <p className="attachment__title">{meta.title}</p>
          <div className="attachment__actions">
            <button type="button" className="button button--ghost" onClick={openLarge}>Larger view</button>
            {download('Download')}
            {/* A picked file is not on QDN yet, so chat could not play it. */}
            {props.localUrl ? null : <ChatLinkButton compact video={meta} title={meta.title} />}
          </div>
        </div>
        {large ? overlay(
          <AttachmentDialog title={meta.title} wide onClose={closeLarge} footer={<LargeVideoActions videoRef={largeRef}>{download('Download')}</LargeVideoActions>}>
            <video
              ref={largeRef}
              controls
              autoPlay
              playsInline
              poster={posterUrl || undefined}
              src={url}
              aria-label={meta.title}
              className="attachment-dialog__video"
              onLoadedMetadata={(event) => { if (large.from) event.currentTarget.currentTime = large.from; }}
            />
          </AttachmentDialog>
        ) : null}
      </div>
    );
  }

  return (
    <div className={'attachment attachment--file attachment--' + meta.kind}>
      <div className="attachment__head">
        <FileTypeIcon kind={meta.kind} ext={extensionOf(meta.filename)} />
        <span className="attachment__info">
          <span className="attachment__title">{meta.title}</span>
          <span className="attachment__meta">{meta.filename}{meta.size ? ' · ' + formatBytes(meta.size) : ''}</span>
        </span>
      </div>
      {(meta.preview === 'txt' || meta.preview === 'md') && meta.size > 0 && meta.size <= SNIPPET_MAX_FILE_BYTES ? <TextSnippet url={url} /> : null}
      {meta.kind === 'program' ? <p className="attachment__warning">This is a program. Open it only if you trust the publisher.</p> : null}
      <div className="attachment__actions">
        {meta.preview ? <button type="button" className="button button--ghost" onClick={() => setPreviewOpen(true)}>Preview</button> : null}
        {download('Download')}
        {meta.sha256 && (meta.kind === 'program' || meta.kind === 'archive') ? <ChecksumButton sha256={meta.sha256} /> : null}
      </div>
      {previewOpen ? overlay(
        <AttachmentDialog
          title={meta.title}
          wide={meta.preview === 'pdf'}
          onClose={() => setPreviewOpen(false)}
          footer={download('Download full file')}
        >
          {meta.preview === 'pdf' ? <PdfPreview meta={meta} url={url} /> : <PreviewBody meta={meta} url={url} />}
        </AttachmentDialog>
      ) : null}
    </div>
  );
}

function LargeVideoActions(props: { videoRef: React.RefObject<HTMLVideoElement | null>; children: React.ReactNode }) {
  const [message, setMessage] = useState('');
  const fullScreen = async () => {
    try {
      if (!props.videoRef.current) return;
      await props.videoRef.current.requestFullscreen();
    } catch {
      setMessage('Full screen is not available here.');
    }
  };
  return (
    <>
      {message ? <span className="attachment__status" role="status">{message}</span> : null}
      <button type="button" className="button button--ghost" onClick={() => { void fullScreen(); }}>Full screen</button>
      {props.children}
    </>
  );
}
