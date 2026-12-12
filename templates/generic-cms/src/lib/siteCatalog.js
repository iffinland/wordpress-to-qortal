/**
 * Small owner-published catalogs: one DOCUMENT that lists items, such as the
 * videos or the downloads of a site. Adding an item rewrites only this
 * document; the files it points to are separate QDN resources.
 *
 * @typedef {{ schema: string, identifier: string, list: string, label: string, normalize: (raw: any) => any }} CatalogKind
 */
import { createQdnResourceUrl, getQdnResourceStatus } from './qortal.js';
import { publishBatch, readRemoteJson } from './publish.js';

const REF_ID = /^[A-Za-z0-9_-]{1,64}$/;
const EXISTS = new Set(['READY', 'DOWNLOADED', 'DOWNLOADING', 'BUILDING', 'MISSING_DATA', 'PUBLISHED']);

export function plainText(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max);
}

export function isoDate(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
}

/** A QDN reference with only known fields, or null. */
export function resourceRef(raw, services) {
  if (!raw || typeof raw !== 'object') return null;
  const service = String(raw.service || '').toUpperCase();
  const identifier = String(raw.identifier || '');
  const name = plainText(raw.name, 40);
  if (!services.includes(service) || !REF_ID.test(identifier) || !name) return null;
  return { service, name, identifier };
}

export const refUrl = (ref) => (ref ? createQdnResourceUrl(ref.service, ref.name, ref.identifier) : '');

/** Is this resource published at all, in whatever state this node holds it? */
export async function isPublished(service, name, identifier) {
  const status = await getQdnResourceStatus(service, name, identifier);
  return Boolean(status && EXISTS.has(status.status));
}

export function emptyCatalog(kind, siteId = 'site') {
  return { schema: kind.schema, version: 1, revision: 0, site_id: String(siteId || 'site'), updated_at: null, [kind.list]: [] };
}

export function readCatalog(kind, payload) {
  const fail = (message) => ({ ok: false, errors: [message], catalog: null, items: [] });
  if (!payload || typeof payload !== 'object') return fail('The catalog is not an object.');
  if (payload.schema !== kind.schema) return fail(payload.error || 'Unsupported catalog format.');
  if (Number(payload.version) > 1) return fail('The catalog is newer than this site version.');
  if (!Array.isArray(payload[kind.list])) return fail('The catalog list is missing.');
  return { ok: true, errors: [], catalog: payload, items: payload[kind.list].map(kind.normalize).filter(Boolean) };
}

/** Read for editing: "not readable right now" must never look like "empty". */
export async function loadCatalogForEdit(kind, name, siteId) {
  const payload = await readRemoteJson('DOCUMENT', name, kind.identifier);
  if (payload) return readCatalog(kind, payload);
  if (await isPublished('DOCUMENT', name, kind.identifier)) {
    return { ok: false, errors: ['The published ' + kind.label + ' list is still loading from QDN. Try again in a moment.'], catalog: null, items: [] };
  }
  return { ok: true, errors: [], catalog: emptyCatalog(kind, siteId), items: [] };
}

/** change(items) returns the next list, or null when its item is gone. */
export function nextCatalog(kind, catalog, baseRevision, change, now = Date.now()) {
  const revision = Number(catalog.revision) || 0;
  if (revision !== (Number(baseRevision) || 0)) {
    return { ok: false, state: 'conflict', message: 'The published list changed since this screen was opened. Reload before publishing, so nothing is overwritten.' };
  }
  // Untouched entries keep their published form, including fields a newer version may have added.
  const items = change([...catalog[kind.list]]);
  if (!items) return { ok: false, state: 'invalid', message: 'This entry is no longer published. Reload.' };
  return { ok: true, catalog: { ...catalog, revision: revision + 1, updated_at: new Date(now).toISOString(), [kind.list]: items } };
}

export const withItem = (item) => (items) => (items.some((entry) => entry.id === item.id)
  ? items.map((entry) => (entry.id === item.id ? item : entry))
  : [item, ...items]);
export const withoutItem = (id) => (items) => (items.some((entry) => entry.id === id) ? items.filter((entry) => entry.id !== id) : null);

/** New files and the list go out in one Hub approval. */
export async function publishCatalogChange({ kind, identity, name, siteId, baseRevision, change, storage, resources = /** @type {any[]} */ ([]), now = Date.now(), onProgress = undefined }) {
  const remote = await loadCatalogForEdit(kind, name, siteId);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: remote.errors.join(' ') };
  const next = nextCatalog(kind, remote.catalog, baseRevision, change, now);
  if (!next.ok) return next;
  const result = await publishBatch({
    identity, name, storage, onProgress,
    resources: [...resources, {
      stage: 'catalog', identifier: kind.identifier, document: next.catalog,
      title: kind.label + ' list, revision ' + next.catalog.revision, description: 'Published by the owner of ' + name + '.'
    }]
  });
  return { ...result, catalog: next.catalog };
}
