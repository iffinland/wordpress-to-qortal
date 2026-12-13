import { useEffect, useState } from 'react';
import { copyText } from '../lib/clipboard.js';
import { videoChatLink } from '../lib/chatEmbed.js';

function ChatIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" /></svg>;
}

/** Copies a link that plays the video inside a Qortal chat message. */
export function ChatLinkButton(props: {
  video: { service: string; name: string; identifier: string; filename?: string; mime?: string };
  title: string;
  /** Small version for cards. */
  compact?: boolean;
}) {
  const link = videoChatLink(props.video);
  const [state, setState] = useState<'' | 'copied' | 'manual'>('');
  useEffect(() => {
    if (state !== 'copied') return undefined;
    const timer = window.setTimeout(() => setState(''), 4000);
    return () => window.clearTimeout(timer);
  }, [state]);
  if (!link) return null;
  return (
    <div className={'share-link chat-link' + (props.compact ? ' share-link--compact' : '')}>
      <button type="button" title="Copy a link that plays this video in Qortal chat" aria-label={'Copy for chat: ' + props.title} onClick={() => { void copyText(link).then((done: boolean) => setState(done ? 'copied' : 'manual')); }}>
        <ChatIcon /><span>{state === 'copied' ? 'Copied. Paste in chat' : 'Copy for chat'}</span>
      </button>
      <span className="visually-hidden" role="status">{state === 'copied' ? 'Copied. Paste it into a Qortal chat.' : ''}</span>
      {state === 'manual' ? (
        <label className="share-link__manual">Copy this link and paste it in chat
          <input readOnly value={link} ref={(input) => input?.select()} onFocus={(event) => event.currentTarget.select()} />
        </label>
      ) : null}
    </div>
  );
}
