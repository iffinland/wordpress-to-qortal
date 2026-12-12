import { useEffect, useRef } from 'react';
import type { Editor } from '@tiptap/react';
import { captureAttachment } from '../../../lib/attachmentCapture.js';
import { MAX_PUBLIC_NODE_BYTES, formatBytes, normalizeAttachmentMeta } from '../../../lib/attachments.js';
import { insertBlockAt, trackPosition } from './insertBlock';

export interface AttachmentCapture {
  identifier: string; kind: string; service: string; filename: string; mime: string; size: number;
  sha256: string; blob: Blob | null; title: string;
  poster: { bytes: Uint8Array; mimeType: string; filename: string; sha256: string } | null;
  posterIdentifier: string;
}
export interface AttachmentStore extends Map<string, AttachmentCapture> {
  ready?: Promise<unknown>;
  save?: (capture: AttachmentCapture) => Promise<boolean>;
}

/**
 * Returns a function that reads files and puts them into the text at `pos`.
 * A large file takes a while to read, so the place is tracked while the user
 * keeps writing.
 */
export function useAttachFiles(props: { editor: Editor | null; qdnName: string; store: AttachmentStore; publicNode: boolean; onStatus: (message: string, error?: boolean) => void }) {
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, [props.editor, props.store, props.qdnName]);
  return async (files: File[], pos: number, options: { narration?: boolean } = {}) => {
    const { editor, store, onStatus } = props;
    if (!editor || files.length === 0) return;
    const current = generation.current;
    const stale = () => current !== generation.current || editor.isDestroyed;
    const anchor = trackPosition(editor, pos);
    const failed: string[] = [];
    try {
      for (const file of files) {
        onStatus('Reading "' + file.name + '"…');
        const result: any = await captureAttachment(file, {
          publicNode: props.publicNode,
          onProgress: (fraction: number) => onStatus('Reading "' + file.name + '": ' + Math.round(fraction * 100) + '%')
        });
        if (stale()) return;
        if (!result.ok) { failed.push(result.message); onStatus(failed.join(' '), true); continue; }
        if (options.narration && result.kind !== 'audio') { failed.push('Choose an audio file, such as MP3, for the spoken version.'); onStatus(failed.join(' '), true); continue; }
        store.set(result.identifier, result);
        const saved = store.save ? await store.save(result) : false;
        if (stale()) return;
        const meta = normalizeAttachmentMeta({
          kind: result.kind, service: result.service, name: props.qdnName, identifier: result.identifier,
          filename: result.filename, title: result.title, mime: result.mime, size: result.size,
          sha256: result.sha256, poster: result.posterIdentifier, narration: Boolean(options.narration)
        });
        if (!meta) { failed.push('The file "' + result.filename + '" could not be attached under this QDN name.'); onStatus(failed.join(' '), true); continue; }
        anchor.pos = insertBlockAt(editor, anchor.pos, editor.schema.nodes.attachment.create(meta));
        const message = 'Attached "' + result.filename + '" (' + formatBytes(result.size) + '). It is published together with the post.'
          + (saved ? ' The file is saved with your local draft.' : ' Browser file storage is unavailable or full: keep this editor open until publication, or re-attach after reopening.')
          + (result.size > MAX_PUBLIC_NODE_BYTES ? ' A file over 500 MB can only be published through your own Qortal node, which needs free disk space of about 2.2 times the file size.' : '');
        onStatus(failed.length ? message + ' ' + failed.join(' ') : message, failed.length > 0);
      }
    } finally {
      anchor.release();
    }
  };
}
