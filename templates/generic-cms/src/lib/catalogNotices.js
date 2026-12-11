import { canMutate } from './ownership.js';

/**
 * Catalog diagnostics (a stale catalog, skipped conflicting slugs, partial
 * coauthor content) are for the site owner, not for visitors. They are shown
 * only in the admin view, and only to the verified owner of the hosting name.
 * Returns the notice state and list to render, or null.
 * @returns {{ state: 'partial' | 'stale', notices: any[] } | null}
 */
export function ownerCatalogNotices({ adminRequested, identity, dataset }) {
  if (!adminRequested || !dataset || !canMutate(identity)) return null;
  if (dataset.state !== 'partial' && dataset.state !== 'stale') return null;
  /** @type {'partial' | 'stale'} */
  const state = dataset.state === 'partial' ? 'partial' : 'stale';
  return { state, notices: dataset.notices || [] };
}
