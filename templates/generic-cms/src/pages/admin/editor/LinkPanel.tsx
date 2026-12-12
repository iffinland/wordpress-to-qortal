import { useEffect, useRef, useState } from 'react';
import { parseQortalLink } from '../../../lib/links.js';

export type LinkCheck = { href: string; note: string; error?: undefined } | { href?: undefined; note?: undefined; error: string };

/** What a typed address becomes and what it does for a reader. */
export function checkLink(value: string): LinkCheck {
  const raw = value.trim();
  if (!raw) return { error: '' };
  if (raw.startsWith('#/')) return { href: raw, note: 'Opens a page of this site.' };
  if (/^qortal:/i.test(raw)) {
    return parseQortalLink(raw)
      ? { href: raw, note: 'Opens in a new tab inside Qortal.' }
      : { error: 'This Qortal link is not complete. Example: qortal://APP/Name or qortal://WEBSITE/Name' };
  }
  const address = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/:]+:\d/.test(raw) ? raw : 'https://' + raw;
  try {
    const parsed = new URL(address);
    if (!['http:', 'https:'].includes(parsed.protocol)) return { error: 'Only https://, http://, qortal:// and #/ addresses can be used.' };
    if (/\s/.test(raw) || !/\.|^localhost$/.test(parsed.hostname)) return { error: 'This is not a web address yet.' };
    return { href: address, note: 'Copied to the reader’s clipboard, because web pages do not open inside Qortal. A note next to the link confirms the copy.' };
  } catch {
    return { error: 'This is not a web address yet.' };
  }
}

export function LinkPanel(props: {
  href: string;
  needsText: boolean;
  onApply: (href: string, text: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(props.href);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  const check = checkLink(value);
  const apply = () => { if (check.href) props.onApply(check.href, text.trim()); };
  return (
    <div
      className="link-panel"
      role="dialog"
      aria-label="Link"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); props.onClose(); }
        if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') { event.preventDefault(); apply(); }
      }}
    >
      {props.needsText ? <label>Text<input value={text} onChange={(event) => setText(event.target.value)} placeholder="Shown to the reader" /></label> : null}
      <label>Address<input ref={input} value={value} onChange={(event) => setValue(event.target.value)} placeholder="https://… or qortal://…" autoComplete="off" spellCheck={false} /></label>
      <p className={'link-panel__note' + (check.error ? ' link-panel__note--error' : '')} role="status">{check.error || check.note || 'Paste a web address or a Qortal link.'}</p>
      <div className="link-panel__actions">
        <button type="button" className="button" onClick={apply} disabled={!check.href}>Save link</button>
        {props.href ? <button type="button" className="button button--ghost" onClick={props.onRemove}>Remove link</button> : null}
        <button type="button" className="button button--ghost" onClick={props.onClose}>Cancel</button>
      </div>
    </div>
  );
}
