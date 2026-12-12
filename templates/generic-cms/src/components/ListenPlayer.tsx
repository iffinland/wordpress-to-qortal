import { useState } from 'react';
import { createQdnResourceUrl } from '../lib/qortal.js';
import { AttachmentIcon } from './AttachmentIcons';
import { DownloadLink, type AttachmentMeta } from './AttachmentView';
import { FloatingPlayer } from './FloatingPlayer';

/** The author's own recording of the article. */
export function ListenPlayer(props: { meta: AttachmentMeta; localUrl?: string }) {
  const { meta } = props;
  const [playing, setPlaying] = useState(false);
  const url = props.localUrl || createQdnResourceUrl(meta.service, meta.name, meta.identifier);
  return (
    <FloatingPlayer active={playing} className="listen--recording">
      <span className="listen__title"><AttachmentIcon kind="audio" />Listen to this article</span>
      <audio
        controls
        preload="none"
        src={url}
        aria-label={'Listen to this article: ' + meta.title}
        className="listen__audio"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <span className="listen__actions"><DownloadLink meta={meta} url={url} label="Download" local={Boolean(props.localUrl)} /></span>
    </FloatingPlayer>
  );
}
