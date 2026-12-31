import type { MediaMap } from './types';

// The preview can show content published by any Qortal name, so only plain
// article markup is kept: everything not listed here is removed.
const TAGS = new Set((
  'a abbr audio b blockquote br caption cite code col colgroup dd del details div dl dt em figcaption figure ' +
  'h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s small source span strong sub summary sup table tbody ' +
  'td tfoot th thead time tr u ul video'
).split(' '));
// Removed together with what is inside them; other unknown tags keep their text.
const DROPPED = 'script,style,iframe,frame,frameset,object,embed,applet,form,input,button,textarea,select,' +
  'meta,link,base,math,svg,template,noscript,noembed,noframes,xmp,plaintext,title';
const ATTRIBUTES = new Set((
  'alt class colspan controls datetime dir height href lang poster preload reversed rowspan scope src start title width'
).split(' '));
const URL_ATTRIBUTES = new Set(['href', 'src', 'poster']);

/** The URL if it is safe to open or load, otherwise an empty string. */
export function safeUrl(value: string): string {
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
  const scheme = /^([^/?#]*?):/.exec(compact)?.[1];
  if (scheme === undefined) return value.trim();
  return /^(https?|mailto|tel|qortal)$/i.test(scheme) ? value.trim() : '';
}

function sanitize(root: HTMLElement): void {
  for (const element of Array.from(root.querySelectorAll(DROPPED))) element.remove();
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (!TAGS.has(element.localName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    for (const { name, value } of Array.from(element.attributes)) {
      if (!ATTRIBUTES.has(name) || (URL_ATTRIBUTES.has(name) && !safeUrl(value))) element.removeAttribute(name);
    }
  }
}

export function rewriteHtmlMedia(
  contentHtml: string,
  mediaMap: MediaMap,
  resolveMediaUrl: (sourceUrl: string, mediaMap: MediaMap) => string
): string {
  const { body } = new DOMParser().parseFromString(contentHtml, 'text/html');

  for (const image of Array.from(body.querySelectorAll('img'))) {
    const source = image.getAttribute('src');
    if (source) image.setAttribute('src', resolveMediaUrl(source, mediaMap));
  }
  for (const link of Array.from(body.querySelectorAll('a[href]'))) {
    link.setAttribute('href', resolveMediaUrl(link.getAttribute('href') || '', mediaMap));
  }

  sanitize(body);

  // Added after the clean-up, which removes attributes that it does not know.
  for (const image of Array.from(body.querySelectorAll('img'))) image.setAttribute('loading', 'lazy');
  for (const link of Array.from(body.querySelectorAll('a[href]'))) {
    if (/^https?:/i.test(link.getAttribute('href') || '')) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  }
  return body.innerHTML;
}
