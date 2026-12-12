import { useContext, useEffect, useState } from 'react';
import { copyText } from '../lib/clipboard.js';
import { SiteContext } from './SiteContext';

export function ShareIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></svg>;
}

/** Copies the full qortal:// address of one place on this site. */
export function ShareLink(props: {
  /** "#/posts/my-post" */
  route: string;
  /** What the link opens, for screen readers: 'the post "Title"'. */
  target: string;
  label?: string;
  /** Small version for cards. */
  compact?: boolean;
}) {
  const url = useContext(SiteContext).shareUrl(props.route);
  const [state, setState] = useState<'' | 'copied' | 'manual'>('');
  useEffect(() => {
    if (state !== 'copied') return undefined;
    const timer = window.setTimeout(() => setState(''), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  if (!url) return null;
  const label = props.label || 'Share';
  return (
    <div className={'share-link' + (props.compact ? ' share-link--compact' : '')}>
      <button type="button" title="Copy link" aria-label={label + ': copy the link to ' + props.target} onClick={() => { void copyText(url).then((done: boolean) => setState(done ? 'copied' : 'manual')); }}>
        <ShareIcon /><span>{state === 'copied' ? 'Link copied' : label}</span>
      </button>
      <span className="visually-hidden" role="status">{state === 'copied' ? 'Link copied' : ''}</span>
      {state === 'manual' ? (
        <label className="share-link__manual">Copy this link
          <input readOnly value={url} ref={(input) => input?.select()} onFocus={(event) => event.currentTarget.select()} />
        </label>
      ) : null}
    </div>
  );
}
