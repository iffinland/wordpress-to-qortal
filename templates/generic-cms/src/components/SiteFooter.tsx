import { useState } from 'react';
import type { MouseEvent } from 'react';
import type { CmsTemplateConfig } from '../types';
import { openQortalLink, takeQortalClick } from '../lib/qortal.js';
import { QORTAL_ATTRIBUTION_LINK } from '../lib/links.js';

export const ATTRIBUTION_LINK = QORTAL_ATTRIBUTION_LINK;
const ATTRIBUTION_LABEL = 'Qortal Migration Studio CMS';

/**
 * Attribution is independent of the owner-editable footer text. It opens the
 * Qortal Web Builders site through the Hub OPEN_NEW_TAB bridge action; outside
 * Hub the destination is shown and copied so it can be pasted manually.
 *
 * Owner-only diagnostics (template version and update checks) deliberately do
 * not live here: the public footer contains only footer text and attribution.
 */
export function SiteFooter(props: { config: CmsTemplateConfig }) {
  const [fallback, setFallback] = useState('');
  const label = ATTRIBUTION_LABEL + ' — open Qortal Web Builders in a new tab';
  const open = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) {
      if (!takeQortalClick(event)) return;
      const result = await openQortalLink(ATTRIBUTION_LINK);
      if (result.ok) {
        setFallback('');
        return;
      }
      setFallback(result.message + ' Link: ' + ATTRIBUTION_LINK);
    }
  };
  return (
    <footer className="site-footer">
      {props.config.site.footerText ? <p className="site-footer__text">{props.config.site.footerText}</p> : null}
      <p className="site-footer__meta">
        <a
          className="site-footer__attribution"
          href={ATTRIBUTION_LINK}
          target="_blank"
          rel="noopener noreferrer"
          onClick={open}
          aria-label={label}
        >
          {ATTRIBUTION_LABEL}
        </a>
      </p>
      {fallback ? <p className="site-footer__fallback" role="status">{fallback}</p> : null}
    </footer>
  );
}
