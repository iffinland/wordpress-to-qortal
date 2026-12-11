/**
 * Owner-configured source exclusions (content.excludedSources).
 *
 * An excluded WordPress item is never shown, whichever catalog or reader it
 * arrives through: the legacy cr-qdn indexes (by wp-<id> or old URL), a
 * Publisher catalog (through its url-map index), or a directly read Publisher
 * content document (by source URL or src_wordpress_<type>-<id>). Nothing is
 * deleted from QDN; the CMS only declines to read and show the item.
 */

function normalizeUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return '';
    const host = url.hostname.toLowerCase().replace(/^www\./, '') + (url.port ? ':' + url.port : '');
    const path = url.pathname.replace(/\/+$/, '') + '/';
    return host + path.toLowerCase();
  } catch {
    return '';
  }
}

function sourceNumber(value) {
  const match = /^(?:wp-|src_wordpress_(?:post|page|attachment)-)?(\d+)$/.exec(String(value || '').trim());
  return match ? match[1] : '';
}

export function createSourceDenylist(entries) {
  const urls = new Set();
  const ids = new Set();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry !== 'object') continue;
    const url = normalizeUrl(entry.sourceUrl);
    if (url) urls.add(url);
    const id = sourceNumber(entry.legacyId);
    if (id) ids.add(id);
  }
  const deniesUrl = (value) => urls.size > 0 && urls.has(normalizeUrl(value));
  const deniesSourceId = (value) => ids.size > 0 && ids.has(sourceNumber(value));
  return {
    empty: urls.size === 0 && ids.size === 0,
    hasUrls: urls.size > 0,
    deniesUrl,
    deniesSourceId,
    /** A normalized catalog item. */
    deniesItem(item) {
      if (!item) return false;
      return deniesSourceId(item.id) || deniesUrl(item.legacy && item.legacy.oldUrl);
    },
    /** A raw qms-qdn-content@1 (or legacy) content document. */
    deniesContent(raw) {
      if (!raw || typeof raw !== 'object') return false;
      const identity = raw.identity || {};
      return deniesSourceId(raw.id) || deniesSourceId(raw.source_id)
        || deniesUrl(identity.old_url) || deniesUrl(identity.canonical_url) || deniesUrl(raw.old_url);
    }
  };
}

export function validateExcludedSources(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return ['content.excludedSources must be an array.'];
  const errors = [];
  value.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') { errors.push('content.excludedSources[' + index + '] must be an object.'); return; }
    if (!normalizeUrl(entry.sourceUrl) && !sourceNumber(entry.legacyId)) {
      errors.push('content.excludedSources[' + index + '] needs a valid sourceUrl or legacyId (wp-<number>).');
    }
  });
  return errors;
}
