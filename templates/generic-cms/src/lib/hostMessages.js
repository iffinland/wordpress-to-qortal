import { linkedRoute } from './routes.js';
import { hasUnsavedWork } from '../hooks/useUnsavedGuard.js';

/**
 * Messages that Qortal Hub and GO send to the site. GO shows the site in a
 * frame and sends from the parent window; desktop Hub sends from the site's
 * own window and marks the message with `requestedHandler: 'UI'`.
 */
function isFromHost(event) {
  return window.parent !== window
    ? event.source === window.parent
    : event.source === window && event.data.requestedHandler === 'UI';
}

const validTheme = (value) => (value === 'light' || value === 'dark' ? value : '');

/** Theme that Hub opened the site with, or '' outside Hub and on a gateway. */
export function hostTheme() {
  return typeof window === 'undefined' || window._qdnContext === 'gateway' ? '' : validTheme(window._qdnTheme);
}

// Core reports the first page to Hub without its "#/" part, so it is kept here.
const firstRoute = typeof window === 'undefined' ? '' : linkedRoute(window.location.search, window.location.hash) || window.location.hash;

/** The "#/" route of an address that Hub asks for, such as "/index.html#/posts". */
export function routeFromHostPath(path, first = firstRoute) {
  const hashAt = path.indexOf('#');
  const hash = hashAt >= 0 ? path.slice(hashAt) : '';
  const queryAt = path.indexOf('?');
  const linked = hash || queryAt < 0 ? '' : linkedRoute(path.slice(queryAt), '');
  // A history entry starts with "/". Without it, a link opens the site itself.
  const route = hash || linked || (path.startsWith('/') ? first : '');
  return route.startsWith('#/') ? route : '#/';
}

/** Core notices this as a page change to the page already shown. */
function repeatRoute() {
  window.history.replaceState(window.history.state, '', window.location.href);
}

function openRoute(route) {
  // Before a step back Hub tells Core to leave the next page change out of its
  // history. There must be one, or Core leaves out a later one.
  if (window.location.hash === route) repeatRoute();
  else window.location.hash = route;
}

/**
 * Follow Hub's Back button and theme.
 * @param {{ onThemeChange: (theme: 'light' | 'dark', changed: boolean) => void }} handlers
 * @returns {() => void} stops listening
 */
export function listenToHost({ onThemeChange }) {
  let theme = hostTheme();
  let asking = false;
  const receive = (event) => {
    if (!event.data || typeof event.data !== 'object' || !isFromHost(event)) return;
    const { action, path } = event.data;
    if (action === 'NAVIGATE_TO_PATH' && typeof path === 'string') {
      // Without this answer within a second Hub loads the whole site again.
      window.parent.postMessage({ action: 'NAVIGATION_SUCCESS', path }, '*');
      const route = routeFromHostPath(path);
      if (!hasUnsavedWork()) { openRoute(route); return; }
      if (asking) return;
      asking = true;
      // After the answer has left: the question stops everything else.
      window.setTimeout(() => {
        asking = false;
        if (window.confirm('You have unsaved changes. Leave this page without saving them?')) { openRoute(route); return; }
        // Hub has already stepped back: put this page back into its history.
        repeatRoute();
        repeatRoute();
      }, 50);
    } else if (action === 'THEME_CHANGED' && validTheme(event.data.theme)) {
      // Hub also sends its theme when the site opens. Only a real change counts
      // against the theme that the visitor chose on the site.
      const changed = Boolean(theme) && theme !== event.data.theme;
      theme = event.data.theme;
      onThemeChange(theme, changed);
    }
  };
  window.addEventListener('message', receive);
  return () => window.removeEventListener('message', receive);
}
