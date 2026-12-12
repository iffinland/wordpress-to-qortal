import { editorialCatalogSiteId, editorialContentSiteId, assertSharedDraftFresh } from './collaboration.js';
import {
  buildNativeContentPayload,
  emptyNativeIndex,
  mergeTermDefinitions,
  NATIVE_CONTENT_SCHEMA,
  NATIVE_INDEX_IDENTIFIER,
  nativeContentIdentifier,
  nativeEntryFromDraft,
  readNativeIndex,
  removeNativeEntry,
  upsertNativeEntry
} from './nativeCatalog.js';
import {
  buildSettingsDocument,
  detectSettingsConflict,
  mergeSettingsIntoConfig,
  readSettingsDocument,
  SITE_SETTINGS_IDENTIFIER
} from './settings.js';
import {
  emptyGalleryCatalog,
  GALLERY_CATALOG_IDENTIFIER,
  readGalleryCatalog,
  upsertGallery,
  removeGallery,
  validateGalleryDraft
} from './gallery.js';
import {
  fetchPublishedSettings,
  publishBatch,
  publishJsonResource,
  readRemoteJson,
  serialiseJsonDocument
} from './publish.js';
import { sha256Hex } from './qortal.js';
import {
  createSearchEntryFromDraft,
  emptySearchIndex,
  readSearchIndex,
  removeSearchEntry,
  SEARCH_INDEX_IDENTIFIER,
  upsertSearchEntry
} from './search.js';
import {
  createOverlayEntry,
  emptyOverlay,
  findOverlayEntry,
  markOverlayConflict,
  OVERLAY_IDENTIFIER,
  overlayContentIdentifier,
  readOverlay,
  removeOverlayEntry,
  upsertOverlayEntry
} from './overlay.js';
import { applyAssignment, readSections, removePostFromSections, SECTIONS_IDENTIFIER } from './sections.js';
import { assertSlugChangeAllowed } from './slugField.js';
import { mergeAliases, slugify } from './slug.js';
import { featuredMediaEntry, resolveFeaturedImage } from './featuredImage.js';


function describeBatch(batch) {
  const byStage = {};
  for (const entry of batch.results || []) byStage[entry.stage] = entry;
  const failed = (batch.results || []).find((entry) => !entry.ok);
  return { byStage, failed };
}

/** Map a batch outcome to the legacy per-stage result shape used by the editor. */
function batchOutcome(batch, extras) {
  const { byStage, failed } = describeBatch(batch);
  const stageResults = {
    contentResult: byStage.content,
    indexResult: byStage.index,
    overlayResult: byStage.overlay,
    searchResult: byStage.search,
    sectionsResult: byStage.sections,
    mediaResult: byStage.media,
    batchResults: batch.results || [],
    fallbackUsed: Boolean(batch.fallbackUsed)
  };
  if (batch.ok) return { ok: true, state: 'remote-verified', ...stageResults, ...extras };
  const stage = failed ? failed.stage : undefined;
  const detail = stage === 'search' || stage === 'sections'
    ? (stage === 'search' ? 'The post and catalog entry were verified, but the search index was not confirmed: ' : 'The post was verified, but the page assignments were not confirmed: ') + (batch.message || 'unknown error') + ' Republish after verification so the site stays consistent.'
    : batch.message;
  return {
    ok: false,
    state: batch.state,
    stage,
    message: detail,
    searchPending: batch.state === 'partial' && (stage === 'search' || stage === 'sections'),
    ...stageResults,
    ...extras
  };
}

/** Build the optional sections-document resource. Returns { error } or { resource, doc }. */
async function buildSectionsStage({ name, siteId, assignment, baseRevision, now }) {
  if (!assignment) return { resource: null };
  const remote = await loadSectionsDocument(name, siteId);
  if (!remote.ok) return { error: { ok: false, state: 'invalid-remote', stage: 'sections', message: 'The published sections document is invalid and was not overwritten: ' + remote.errors.join(' ') } };
  const updated = applyAssignment(remote.doc, assignment, { baseRevision: Math.max(Number(baseRevision) || 0, Number(remote.doc.revision) || 0), siteId, now });
  if (!updated.ok) return { error: { ok: false, state: 'conflict', stage: 'sections', message: updated.message } };
  return {
    doc: updated.doc,
    resource: {
      stage: 'sections', identifier: SECTIONS_IDENTIFIER, document: updated.doc,
      title: 'CMS sections revision ' + updated.doc.revision,
      description: 'Owner-published page assignments for ' + name + '.'
    }
  };
}

export async function loadPublishedSettings(name) {
  const payload = await fetchPublishedSettings(name);
  if (!payload) return { ok: true, settings: null, errors: [] };
  return readSettingsDocument(payload);
}

export async function publishSettingsDraft({ identity, name, draft, baseRevision, storage, timestamp, onProgress = /** @type {any} */ (undefined) }) {
  const remotePayload = await fetchPublishedSettings(name);
  const remote = remotePayload ? readSettingsDocument(remotePayload) : { ok: true, settings: null };
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: 'Published settings are invalid and were not overwritten: ' + remote.errors.join(' ') };
  const remoteSettings = remote.ok ? remote.settings : null;
  const conflict = detectSettingsConflict(remoteSettings, baseRevision);
  if (conflict.conflict) return { ok: false, state: 'conflict', message: conflict.message };
  const document = await buildSettingsDocument({ draft, baseRevision, identity, now: timestamp || Date.now() });
  const batch = await publishBatch({
    identity, name, storage, onProgress,
    resources: [{
      stage: 'settings', identifier: SITE_SETTINGS_IDENTIFIER, document,
      title: 'CMS site settings revision ' + document.revision,
      description: 'Owner-published CMS settings for ' + name + '.'
    }]
  });
  const result = batch.results && batch.results[0] ? { ...batch.results[0], ok: batch.ok, state: batch.state, message: batch.message } : { ok: false, state: batch.state, message: batch.message };
  return { ...result, document };
}

export async function loadNativeIndex(name, siteId = '') {
  const payload = await readRemoteJson('DOCUMENT', name, 'qms-cms-native-index');
  if (!payload) return { ok: true, index: emptyNativeIndex(editorialCatalogSiteId(name,siteId)), errors: [] };
  return readNativeIndex(payload);
}

export async function publishNativePostDraft({ identity, name, siteId, draft, baseRevision, storage, author, timestamp, extraResources = /** @type {any[]} */ ([]), sectionsAssignment = /** @type {any} */ (null), onProgress = /** @type {any} */ (undefined) }) {
  try { await assertSharedDraftFresh(identity,draft); } catch (error) { return {ok:false,state:'source-conflict',message:error.message}; }
  const remote = await loadNativeIndex(name, siteId);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: remote.errors.join(' ') };
  const index = remote.index;
  const conflict = Number(index.revision) > Number(baseRevision || 0);
  if (conflict) {
    return { ok: false, state: 'conflict', message: 'CMS content moved from revision ' + baseRevision + ' to ' + index.revision + '. Reload before publishing.' };
  }
  const nextSlug = slugify(draft.slug || draft.title);
  const previousSlug = String(draft.originalSlug || '');
  const slugChanged = Boolean(previousSlug && previousSlug !== nextSlug);
  // A published slug may only change as an explicit advanced action. The old
  // content resource is never overwritten or deleted; the old URL becomes an alias.
  const slugGuard = assertSlugChangeAllowed({
    publishedSlug: previousSlug,
    nextSlug,
    confirmed: draft.slugChangeConfirmed === true
  });
  if (!slugGuard.ok) {
    return { ok: false, state: 'slug-change-requires-confirmation', message: slugGuard.message };
  }
  const slugAliases = mergeAliases(draft.slugAliases, previousSlug, nextSlug);
  const contentIdentifier = slugChanged
    ? nativeContentIdentifier(editorialContentSiteId(identity,siteId), nextSlug)
    : (draft.contentIdentifier || nativeContentIdentifier(editorialContentSiteId(identity,siteId), nextSlug));
  const now = Number(timestamp) || Date.now();
  const featured = draft.featuredImageResolved || resolveFeaturedImage(draft, null, { name });
  const mediaDocument = {
    featured: featuredMediaEntry(featured, name),
    images: Array.isArray(draft.media) ? draft.media : [],
    audio: [],
    video: [],
    documents: [],
    embeds: [],
    attachments: []
  };
  const htmlBytes = new TextEncoder().encode(JSON.stringify({ html: draft.html || '', featured: featured.ref || featured.url || null }));
  const contentHash = 'sha256:' + await sha256Hex(htmlBytes);
  const payload = buildNativeContentPayload({ ...draft, author: author || draft.author, featuredImageResolved: featured, mediaDocument }, { contentIdentifier, qdnName: name, contentHash, now });
  const stages = [];
  if (Array.isArray(extraResources)) stages.push(...extraResources);
  stages.push({
    stage: 'content', identifier: contentIdentifier, document: payload,
    title: draft.title,
    description: 'CMS-authored content for ' + name + '.'
  });
  const built = nativeEntryFromDraft({ ...draft, slug: nextSlug, slugAliases, featuredImageResolved: featured }, { siteId, qdnName: name, contentIdentifier, contentHash, now });
  const updated = upsertNativeEntry(index, built.entry, {
    baseRevision, siteId, identity, now,
    categories: built.categories, tags: built.tags
  });
  if (!updated.ok) return { ok: false, state: 'conflict', message: updated.message, stage: 'index' };
  stages.push({
    stage: 'index', identifier: 'qms-cms-native-index', document: updated.index,
    title: 'CMS content index revision ' + updated.index.revision,
    description: 'CMS-authored content supplement for ' + name + '. Imported QMS content is not modified.'
  });

  // The full-text index is a separate versioned document, computed before the
  // single approval so nothing is published when it is invalid.
  const searchEntry = createSearchEntryFromDraft({
    ...draft,
    status: 'published',
    html: draft.html,
    excerpt: draft.excerpt,
    updatedAt: new Date(now).toISOString()
  });
  const remoteSearchRaw = await readRemoteJson('DOCUMENT', name, SEARCH_INDEX_IDENTIFIER);
  const remoteSearch = remoteSearchRaw ? readSearchIndex(remoteSearchRaw) : { ok: true, index: emptySearchIndex(siteId), errors: [] };
  if (!remoteSearch.ok) {
    return { ok: false, state: 'invalid-remote', stage: 'search', message: 'The published search index is invalid and was not overwritten. Rebuild it before publishing.' };
  }
  const searchBase = slugChanged
    ? removeSearchEntry(remoteSearch.index, { id: draft.id, type: draft.type, slug: previousSlug }, { now }).index
    : remoteSearch.index;
  const upserted = upsertSearchEntry(searchBase, { ...searchEntry, slug: nextSlug }, { now });
  if (!upserted.ok) return { ok: false, state: 'invalid', stage: 'search', message: upserted.message };
  stages.push({
    stage: 'search', identifier: SEARCH_INDEX_IDENTIFIER, document: upserted.index,
    title: 'Search index revision ' + upserted.index.revision,
    description: 'Full-text search index for CMS-authored and imported content on ' + name + '.'
  });
  const sectionsStage = await buildSectionsStage({
    name, siteId, now,
    assignment: sectionsAssignment ? { ...sectionsAssignment, postId: built.entry.id } : null,
    baseRevision: sectionsAssignment ? sectionsAssignment.baseRevision : 0
  });
  if (sectionsStage.error) return sectionsStage.error;
  if (sectionsStage.resource) stages.push(sectionsStage.resource);

  const batch = await publishBatch({ identity, name, resources: stages, storage, onProgress });
  return batchOutcome(batch, {
    index: updated.index,
    sections: sectionsStage.doc || null,
    contentIdentifier,
    contentHash,
    slugAliases,
    entry: built.entry
  });
}

/**
 * Owner-only removal of a CMS-authored item from the public catalog.
 *
 * QDN resources are mutable, not erasable: the existing content resource is
 * overwritten in place with a tombstone that keeps its stable identifier, the
 * native index and search index stop listing the item, and page assignments
 * are cleaned. Historical versions and any copies outside this CMS are not
 * claimed to be physically erased.
 */
export async function deleteNativePost(options) {
  const { identity, name, siteId, item, baseRevision, storage, timestamp, onProgress } = options;
  if (!item || item.native !== true || item.sourceKind !== 'cms-authored') {
    return {
      ok: false,
      state: 'unsupported',
      message: 'Only CMS-authored posts and pages can be removed from this catalog. Imported WordPress content is never modified or deleted by the CMS.'
    };
  }
  const remote = await loadNativeIndex(name, siteId);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: remote.errors.join(' ') };
  const index = remote.index;
  if (Number(index.revision) > Number(baseRevision || 0)) {
    return {
      ok: false,
      state: 'conflict',
      message: 'CMS content moved from revision ' + baseRevision + ' to ' + index.revision + '. Reload before deleting.'
    };
  }
  const entry = (Array.isArray(index.entries) ? index.entries : []).find((candidate) => String(candidate.id) === String(item.id));
  if (!entry) {
    return { ok: false, state: 'invalid', message: 'This item is no longer present in the published CMS index. Refresh before deleting.' };
  }
  const contentIdentifier = (item.contentRef && item.contentRef.identifier)
    || (entry.qdn && entry.qdn.identifier)
    || '';
  if (!contentIdentifier) {
    return { ok: false, state: 'invalid', message: 'The published content identifier is missing, so the tombstone cannot preserve the item identity.' };
  }
  const now = Number(timestamp) || Date.now();
  const iso = new Date(now).toISOString();
  const updated = removeNativeEntry(index, item.id, { baseRevision, siteId, now });
  if (!updated.ok) return { ok: false, state: 'conflict', message: updated.message, stage: 'index' };

  const tombstone = {
    schema: NATIVE_CONTENT_SCHEMA,
    version: 1,
    id: String(item.id),
    content_type: item.type === 'page' ? 'page' : 'post',
    source: { adapter: 'qms-cms-native', key: item.slug },
    identity: { slug: item.slug, old_url: null, canonical_url: null, parent_key: null, menu_order: null },
    title: item.title,
    dates: { published_at: item.publishedAt || item.createdAt || iso, modified_at: iso },
    publication_status: 'deleted',
    deleted_at: iso,
    body: { format: 'html', html: '', text: '', excerpt_html: '', excerpt_text: '', summary: '' },
    authors: [],
    terms: { categories: [], tags: [] },
    media: { featured: null, images: [], audio: [], video: [], documents: [], embeds: [], attachments: [] },
    links: { internal: [], external: [], external_media: [] },
    content_hash: null,
    qdn: { service: 'DOCUMENT', name, identifier: contentIdentifier }
  };

  const stages = [{
    stage: 'content',
    identifier: contentIdentifier,
    document: tombstone,
    title: 'Deleted: ' + item.title,
    description: 'Tombstone for removed CMS content on ' + name + '. The resource identifier is unchanged; historical QDN versions are not erased.'
  }, {
    stage: 'index',
    identifier: 'qms-cms-native-index',
    document: updated.index,
    title: 'CMS content index revision ' + updated.index.revision,
    description: 'CMS-authored content supplement for ' + name + ' after removing ' + item.slug + '.'
  }];

  const remoteSearchRaw = await readRemoteJson('DOCUMENT', name, SEARCH_INDEX_IDENTIFIER);
  const remoteSearch = remoteSearchRaw ? readSearchIndex(remoteSearchRaw) : { ok: true, index: emptySearchIndex(siteId), errors: [] };
  if (!remoteSearch.ok) {
    return {
      ok: false,
      state: 'invalid-remote',
      stage: 'search',
      message: 'The published search index is invalid and was not overwritten. The post was not removed. Rebuild search before deleting.'
    };
  }
  const cleaned = removeSearchEntry(remoteSearch.index, { id: item.id, type: item.type, slug: item.slug }, { now });
  stages.push({
    stage: 'search',
    identifier: SEARCH_INDEX_IDENTIFIER,
    document: cleaned.index,
    title: 'Search index revision ' + cleaned.index.revision,
    description: 'Search index cleanup after removing ' + item.slug + ' on ' + name + '.'
  });

  let sectionsDoc = null;
  let sectionsSkipped = '';
  const sectionsResult = await loadSectionsDocument(name, siteId);
  if (!sectionsResult.ok) {
    sectionsSkipped = 'Page assignments were not changed because the published sections document is invalid. The deleted post stays hidden by the catalog.';
  } else {
    const removal = removePostFromSections(sectionsResult.doc, item.id, {
      baseRevision: Number(sectionsResult.doc.revision) || 0,
      siteId,
      now
    });
    if (!removal.ok) {
      return { ok: false, state: 'conflict', stage: 'sections', message: removal.message };
    }
    if (removal.changed) {
      sectionsDoc = removal.doc;
      stages.push({
        stage: 'sections',
        identifier: SECTIONS_IDENTIFIER,
        document: removal.doc,
        title: 'CMS sections revision ' + removal.doc.revision,
        description: 'Page assignments after removing ' + item.slug + ' on ' + name + '.'
      });
    }
  }

  const batch = await publishBatch({ identity, name, resources: stages, storage, onProgress });
  const byStage = {};
  for (const result of batch.results || []) byStage[result.stage] = result;
  const extras = {
    index: updated.index,
    sections: sectionsDoc,
    contentIdentifier,
    tombstone,
    results: batch.results || [],
    sectionsSkipped
  };
  if (batch.ok) {
    return {
      ok: true,
      state: 'remote-verified',
      message: 'The CMS catalog, search and page assignments no longer list this item, and its content resource carries a deletion tombstone. Historical QDN versions are not physically erased.',
      ...extras
    };
  }
  const stage = Object.keys(byStage).find((key) => byStage[key] && !byStage[key].ok) || 'unknown';
  const stateMessage = 'Removal was not fully confirmed (stage: ' + stage + '). It was not resent automatically. ' + (batch.message || '');
  return { ok: false, state: batch.state || 'failed', stage, message: stateMessage, ...extras };
}

/**
 * Owner-side category/tag maintenance.
 *
 * Renaming keeps the stable term id and slug, so every existing CMS-authored
 * entry follows automatically. Deleting removes the definition and strips the
 * id from all CMS-authored entries. Imported WordPress content is read-only:
 * a term that is present in the imported taxonomy or used by imported items is
 * refused instead of being silently rewritten.
 */
export async function publishTaxonomyChange(options) {
  const { identity, name, siteId, kind, action, termId, newName, baseRevision, storage, timestamp, usedByImported = false } = options;
  if (kind !== 'categories' && kind !== 'tags') {
    return { ok: false, state: 'invalid', message: 'Unknown taxonomy kind.' };
  }
  if (action !== 'rename' && action !== 'delete' && action !== 'create') {
    return { ok: false, state: 'invalid', message: 'Unknown taxonomy action.' };
  }
  if (usedByImported && action !== 'create') {
    return {
      ok: false,
      state: 'unsupported',
      message: 'This ' + (kind === 'categories' ? 'category' : 'tag') + ' is used by imported WordPress content. Imported content is read-only; rename or remove it there first, or keep the term.'
    };
  }
  const remote = await loadNativeIndex(name, siteId);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: remote.errors.join(' ') };
  const index = remote.index;
  if (Number(index.revision) > Number(baseRevision || 0)) {
    return {
      ok: false,
      state: 'conflict',
      message: 'Taxonomy moved from revision ' + baseRevision + ' to ' + index.revision + '. Reload before saving.'
    };
  }
  const listKey = kind === 'categories' ? 'categories' : 'tags';
  const idsKey = kind === 'categories' ? 'category_ids' : 'tag_ids';
  const terms = Array.isArray(index[listKey]) ? index[listKey] : [];
  const now = Number(timestamp) || Date.now();
  if (action === 'create') {
    // A new CMS term uses the same id scheme as a term typed in the editor,
    // so posts that later name it bind to this term.
    const clean = String(newName || '').trim();
    if (!clean) return { ok: false, state: 'invalid', message: 'A name is required.' };
    if (clean.length > 80) return { ok: false, state: 'invalid', message: 'A term name must be 80 characters or fewer.' };
    const slug = slugify(String(options.slug || '').trim() || clean);
    if (!slug) return { ok: false, state: 'invalid', message: 'The name must contain letters or digits.' };
    const existing = [...terms, ...(Array.isArray(options.catalogTerms) ? options.catalogTerms : [])];
    if (existing.some((term) => String(term.name).toLowerCase() === clean.toLowerCase() || String(term.slug) === slug)) {
      return { ok: false, state: 'invalid', message: 'A ' + (kind === 'categories' ? 'category' : 'tag') + ' with this name or slug already exists.' };
    }
    const term = { id: (kind === 'categories' ? 'cms-category-' : 'cms-tag-') + slug, name: clean, slug };
    const created = {
      ...index,
      revision: (Number(index.revision) || 0) + 1,
      updated_at: new Date(now).toISOString(),
      [listKey]: [...terms, term]
    };
    const published = await publishJsonResource({
      identity,
      name,
      identifier: NATIVE_INDEX_IDENTIFIER,
      document: created,
      title: 'CMS content index revision ' + created.revision,
      description: 'Owner-managed ' + kind + ' for ' + name + '.',
      storage
    });
    return { ...published, index: created, term, removedId: null };
  }
  const target = terms.find((term) => String(term.id) === String(termId));
  if (!target) {
    return { ok: false, state: 'invalid', message: 'This term is no longer present in the published CMS index. Reload.' };
  }
  let nextTerms;
  let nextEntries = Array.isArray(index.entries) ? index.entries : [];
  if (action === 'rename') {
    const clean = String(newName || '').trim();
    if (!clean) return { ok: false, state: 'invalid', message: 'A name is required.' };
    if (clean.length > 80) return { ok: false, state: 'invalid', message: 'A term name must be 80 characters or fewer.' };
    if (terms.some((term) => String(term.id) !== String(termId) && String(term.name).toLowerCase() === clean.toLowerCase())) {
      return { ok: false, state: 'invalid', message: 'Another term already uses this name.' };
    }
    const nextSlug = options.slug === undefined ? null : slugify(String(options.slug || '').trim() || clean);
    if (nextSlug !== null) {
      if (!nextSlug) return { ok: false, state: 'invalid', message: 'The slug must contain letters or digits.' };
      const others = [...terms, ...(Array.isArray(options.catalogTerms) ? options.catalogTerms : [])].filter((term) => String(term.id) !== String(termId));
      if (others.some((term) => String(term.slug) === nextSlug)) return { ok: false, state: 'invalid', message: 'Another term already uses this slug.' };
    }
    nextTerms = terms.map((term) => (String(term.id) === String(termId)
      ? { ...term, name: clean, ...(nextSlug ? { slug: nextSlug } : {}) }
      : term));
  } else {
    nextTerms = terms.filter((term) => String(term.id) !== String(termId));
    nextEntries = nextEntries.map((entry) => ({
      ...entry,
      [idsKey]: (Array.isArray(entry[idsKey]) ? entry[idsKey] : []).filter((id) => String(id) !== String(termId))
    }));
  }
  const nextIndex = {
    ...index,
    revision: (Number(index.revision) || 0) + 1,
    updated_at: new Date(now).toISOString(),
    [listKey]: nextTerms,
    entries: nextEntries
  };
  const result = await publishJsonResource({
    identity,
    name,
    identifier: NATIVE_INDEX_IDENTIFIER,
    document: nextIndex,
    title: 'CMS content index revision ' + nextIndex.revision,
    description: 'Owner-managed ' + kind + ' for ' + name + '.',
    storage
  });
  return {
    ...result,
    index: nextIndex,
    term: action === 'rename' ? { ...target, name: String(newName || '').trim() } : null,
    removedId: action === 'delete' ? String(termId) : null
  };
}

const MAX_LIBRARY_FILES = 2000;

/**
 * Owner edits to imported or shared catalog data, stored as overrides in the
 * owner's native index. Imported QDN resources are never modified.
 *
 * change:
 *   { kind: 'categories'|'tags', termId, name, slug }  edit a term
 *   { kind: 'categories'|'tags', termId, deleted: true }  hide a term
 *   { kind: 'media', ref, title, alt } / { kind: 'media', ref, deleted: true }
 *   { kind: 'media-add', files: [{ service, name, identifier, title, mime_type }] }
 *   any of the above with restore: true drops the override
 */
export async function publishCatalogChange(options) {
  const { identity, name, siteId, baseRevision, storage, timestamp, change } = options;
  if (!change || typeof change !== 'object') return { ok: false, state: 'invalid', message: 'No change was given.' };
  const remote = await loadNativeIndex(name, siteId);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: remote.errors.join(' ') };
  const index = remote.index;
  if (Number(index.revision) > Number(baseRevision || 0)) {
    return { ok: false, state: 'conflict', message: 'The CMS index moved from revision ' + baseRevision + ' to ' + index.revision + '. Reload before saving.', index };
  }
  const now = Number(timestamp) || Date.now();
  const overrides = index.overrides && typeof index.overrides === 'object' && !Array.isArray(index.overrides) ? { ...index.overrides } : {};
  let media = Array.isArray(index.media) ? [...index.media] : [];
  let summary = '';
  if (change.kind === 'categories' || change.kind === 'tags') {
    const id = String(change.termId || '');
    if (!id) return { ok: false, state: 'invalid', message: 'No term was given.' };
    const map = { ...(overrides[change.kind] || {}) };
    if (change.restore) {
      delete map[id];
      summary = 'Restore a term';
    } else if (change.deleted) {
      // The name is kept so the Hidden view can list and restore the term.
      map[id] = { deleted: true, name: String(change.name || '').slice(0, 80), slug: String(change.slug || '').slice(0, 80) };
      summary = 'Hide a term';
    } else {
      const clean = String(change.name || '').trim();
      if (!clean) return { ok: false, state: 'invalid', message: 'A name is required.' };
      if (clean.length > 80) return { ok: false, state: 'invalid', message: 'A term name must be 80 characters or fewer.' };
      const slug = slugify(String(change.slug || '').trim() || clean);
      if (!slug) return { ok: false, state: 'invalid', message: 'The slug must contain letters or digits.' };
      const others = (Array.isArray(options.catalogTerms) ? options.catalogTerms : []).filter((term) => String(term.id) !== id);
      if (others.some((term) => String(term.slug) === slug)) return { ok: false, state: 'invalid', message: 'Another term already uses this slug.' };
      if (others.some((term) => String(term.name).toLowerCase() === clean.toLowerCase())) return { ok: false, state: 'invalid', message: 'Another term already uses this name.' };
      map[id] = { name: clean, slug };
      summary = 'Edit a term';
    }
    overrides[change.kind] = map;
  } else if (change.kind === 'media') {
    const ref = change.ref || {};
    if (!ref.service || !ref.identifier) return { ok: false, state: 'invalid', message: 'No media file was given.' };
    const key = String(ref.service) + '/' + String(ref.name || '') + '/' + String(ref.identifier);
    const map = { ...(overrides.media || {}) };
    if (change.restore) delete map[key];
    else if (change.deleted) map[key] = { deleted: true };
    else {
      const title = String(change.title || '').trim();
      const alt = String(change.alt || '').trim();
      if (title.length > 200 || alt.length > 300) return { ok: false, state: 'invalid', message: 'The title or alternative text is too long.' };
      map[key] = { title, alt };
    }
    overrides.media = map;
    summary = change.restore ? 'Restore a media file' : change.deleted ? 'Remove a media file from the library' : 'Edit media details';
  } else if (change.kind === 'media-add') {
    const files = (Array.isArray(change.files) ? change.files : []).filter((file) => file && file.service && file.identifier);
    if (!files.length) return { ok: false, state: 'invalid', message: 'No media files were given.' };
    const keyOf = (file) => file.service + '/' + (file.name || '') + '/' + file.identifier;
    const seen = new Set(media.map(keyOf));
    for (const file of files) {
      if (seen.has(keyOf(file))) continue;
      seen.add(keyOf(file));
      media.push({ service: String(file.service), name: String(file.name || name), identifier: String(file.identifier), title: String(file.title || '').slice(0, 200), mime_type: file.mime_type || null, uploaded_at: new Date(now).toISOString() });
    }
    if (media.length > MAX_LIBRARY_FILES) media = media.slice(media.length - MAX_LIBRARY_FILES);
    summary = 'Add ' + files.length + ' file(s) to the media library';
  } else {
    return { ok: false, state: 'invalid', message: 'Unknown catalog change.' };
  }
  const nextIndex = {
    ...index,
    revision: (Number(index.revision) || 0) + 1,
    updated_at: new Date(now).toISOString(),
    overrides,
    media
  };
  const result = await publishJsonResource({
    identity,
    name,
    identifier: NATIVE_INDEX_IDENTIFIER,
    document: nextIndex,
    title: 'CMS content index revision ' + nextIndex.revision,
    description: summary + ' for ' + name + '.',
    storage
  });
  return { ...result, index: result.ok ? nextIndex : index };
}

export async function loadGalleryCatalog(name) {
  const payload = await readRemoteJson('DOCUMENT', name, GALLERY_CATALOG_IDENTIFIER);
  if (!payload) return { ok: true, catalog: emptyGalleryCatalog(), errors: [] };
  return readGalleryCatalog(payload);
}

export async function publishGalleryDraft({ identity, name, siteId, gallery, newImageCount, baseRevision, storage, now, extraResources = /** @type {any[]} */ ([]), onProgress = /** @type {any} */ (undefined) }) {
  const remote = await loadGalleryCatalog(name);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: 'Published galleries are invalid and were not overwritten: ' + remote.errors.join(' ') };
  if (Number(baseRevision) > 0 && !Number(remote.catalog.revision)) return { ok: false, state: 'invalid-remote', message: 'The published galleries could not be read right now, so nothing was published. Try again in a moment.' };
  const validation = validateGalleryDraft(gallery, { newImages: new Array(Number(newImageCount) || 0) });
  if (!validation.ok) return { ok: false, state: 'invalid', message: validation.errors.join(' ') };
  const updated = upsertGallery(remote.catalog, gallery, { baseRevision, siteId, identity, now: now || Date.now() });
  if (!updated.ok) return { ok: false, state: 'conflict', message: updated.message };
  const batch = await publishBatch({
    identity, name, storage, onProgress,
    resources: [
      ...(Array.isArray(extraResources) ? extraResources : []),
      {
        stage: 'catalog', identifier: GALLERY_CATALOG_IDENTIFIER, document: updated.catalog,
        title: 'Gallery catalog revision ' + updated.catalog.revision,
        description: 'Owner-published gallery catalog for ' + name + '.'
      }
    ]
  });
  const mediaFailed = (batch.results || []).filter((entry) => entry.stage !== 'catalog' && !entry.ok);
  return { ok: batch.ok, state: batch.state, message: batch.message, results: batch.results, fallbackUsed: Boolean(batch.fallbackUsed), failedImages: mediaFailed.map((entry) => entry.identifier), catalog: updated.catalog };
}

/** Remove one gallery from the catalog. Its image files stay on QDN and in the media library. */
export async function deleteGallery({ identity, name, siteId, galleryId, baseRevision, storage, now = Date.now() }) {
  const remote = await loadGalleryCatalog(name);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: 'Published galleries are invalid and were not overwritten: ' + remote.errors.join(' ') };
  if (!(remote.catalog.galleries || []).some((item) => item.id === galleryId)) return { ok: false, state: 'invalid', message: 'This gallery is no longer published. Reload.' };
  const updated = removeGallery(remote.catalog, galleryId, { baseRevision, siteId, now: now || Date.now() });
  if (!updated.ok) return { ok: false, state: 'conflict', message: updated.message };
  const result = await publishJsonResource({
    identity, name, identifier: GALLERY_CATALOG_IDENTIFIER, document: updated.catalog,
    title: 'Gallery catalog revision ' + updated.catalog.revision,
    description: 'Owner-published gallery catalog for ' + name + '.',
    storage
  });
  return { ...result, catalog: updated.catalog };
}

export function applyPublishedSettings(config, settings, qdnName) {
  return mergeSettingsIntoConfig(config, settings, { qdnName });
}

export function mergeTermsForDraft(existing, values) {
  return mergeTermDefinitions(existing, values);
}

export async function loadOverlay(name) {
  const payload = await readRemoteJson('DOCUMENT', name, OVERLAY_IDENTIFIER);
  if (!payload) return { ok: true, overlay: emptyOverlay(), errors: [] };
  return readOverlay(payload);
}

/**
 * Publish an owner edit of imported WordPress content.
 *
 * Order: CMS content resource (qms-qdn-content@1) -> edit overlay document ->
 * shared search index. Imported resources are never written. An open upstream
 * conflict blocks publication until the owner explicitly resolves it.
 */
export async function publishOverlayDraft(options) {
  const { identity, name, siteId, draft, baseRevision, storage, author, timestamp } = options;
  try { await assertSharedDraftFresh(identity,draft); } catch (error) { return {ok:false,state:'source-conflict',message:error.message}; }
  const remote = await loadOverlay(name);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: 'The published edit overlay is invalid and was not overwritten: ' + remote.errors.join(' ') };
  const overlay = remote.overlay;
  if (Number(overlay.revision) > Number(baseRevision || 0)) {
    return { ok: false, state: 'conflict', message: 'Local edits moved from revision ' + baseRevision + ' to ' + overlay.revision + '. Reload before publishing.' };
  }
  const existing = findOverlayEntry(overlay, draft.sourceItemId);
  const nextSlug = slugify(draft.slug || draft.title);
  const previousSlug = String(draft.originalSlug || draft.sourceSlug || '');
  const slugGuard = assertSlugChangeAllowed({
    publishedSlug: previousSlug,
    nextSlug,
    confirmed: draft.slugChangeConfirmed === true
  });
  if (!slugGuard.ok) {
    return { ok: false, state: 'slug-change-requires-confirmation', message: slugGuard.message };
  }
  if (existing && existing.conflict_state === 'open' && draft.conflictResolved !== true) {
    return {
      ok: false,
      state: 'source-conflict',
      message: 'The WordPress source changed after this local edit. Review the conflict and choose Keep my edits or Accept upstream before publishing.'
    };
  }
  const now = Number(timestamp) || Date.now();
  const contentIdentifier = overlayContentIdentifier(editorialContentSiteId(identity,siteId), draft.sourceItemId);
  const featured = draft.featuredImageResolved || resolveFeaturedImage(draft, null, { name });
  const mediaDocument = {
    featured: featuredMediaEntry(featured, name),
    images: Array.isArray(draft.media) ? draft.media : [],
    audio: [],
    video: [],
    documents: [],
    embeds: [],
    attachments: []
  };
  const htmlBytes = new TextEncoder().encode(JSON.stringify({ html: draft.html || '', featured: featured.ref || featured.url || null }));
  const contentHash = 'sha256:' + await sha256Hex(htmlBytes);
  const payload = buildNativeContentPayload(
    { ...draft, slug: nextSlug, author: author || draft.author, featuredImageResolved: featured, mediaDocument },
    { contentIdentifier, qdnName: name, contentHash, now }
  );
  // Provenance: same qms-qdn-content@1 schema, explicit WordPress source mapping.
  payload.source = {
    adapter: 'wordpress-overlay',
    key: String(draft.sourceItemId),
    source_adapter: 'wordpress',
    source_id: draft.sourceId == null ? null : draft.sourceId,
    source_slug: draft.sourceSlug || previousSlug,
    source_modified_at: draft.sourceModifiedAt || null,
    imported_content: draft.sourceRef || null
  };
  const stages = [];
  if (Array.isArray(options.extraResources)) stages.push(...options.extraResources);
  stages.push({
    stage: 'content', identifier: contentIdentifier, document: payload,
    title: draft.title,
    description: 'Owner edit of imported WordPress content for ' + name + '. The imported resource is unchanged.'
  });
  const entry = createOverlayEntry({
    item: {
      id: draft.sourceItemId,
      type: draft.type,
      slug: draft.sourceSlug || previousSlug,
      title: draft.sourceTitle || draft.title,
      categoryIds: draft.sourceCategoryIds || [],
      tagIds: draft.sourceTagIds || [],
      legacy: { sourceId: draft.sourceId, oldUrl: draft.sourceOldUrl },
      updatedAt: draft.sourceModifiedAt || null
    },
    content: { title: draft.title, html: draft.html || '', excerpt: draft.excerpt || '', modifiedAt: draft.sourceModifiedAt || null },
    draft: { ...draft, slug: nextSlug, slugAliases: mergeAliases(draft.slugAliases, previousSlug, nextSlug) },
    contentRef: { service: 'DOCUMENT', name, identifier: contentIdentifier },
    contentHash,
    featuredImage: featured,
    baseSourceHash: draft.baseSourceHash || '',
    identity,
    now
  });
  const updated = upsertOverlayEntry(overlay, entry, { baseRevision, siteId, identity, now });
  if (!updated.ok) return { ok: false, state: 'conflict', message: updated.message, stage: 'overlay' };
  stages.push({
    stage: 'overlay', identifier: OVERLAY_IDENTIFIER, document: updated.overlay,
    title: 'CMS edit overlay revision ' + updated.overlay.revision,
    description: 'Owner edits of imported WordPress content for ' + name + '. Imported resources are not modified.'
  });
  const searchEntry = createSearchEntryFromDraft({ ...draft, status: 'published', html: draft.html, excerpt: draft.excerpt, slug: nextSlug });
  const remoteSearchRaw = await readRemoteJson('DOCUMENT', name, SEARCH_INDEX_IDENTIFIER);
  const remoteSearch = remoteSearchRaw ? readSearchIndex(remoteSearchRaw) : { ok: true, index: emptySearchIndex(siteId), errors: [] };
  if (!remoteSearch.ok) {
    return { ok: false, state: 'invalid-remote', stage: 'search', message: 'The published search index is invalid and was not overwritten.' };
  }
  const searchBase = previousSlug && previousSlug !== nextSlug
    ? removeSearchEntry(remoteSearch.index, { id: draft.sourceItemId, type: draft.type, slug: previousSlug }, { now }).index
    : remoteSearch.index;
  const upserted = upsertSearchEntry(searchBase, { ...searchEntry, id: draft.sourceItemId, slug: nextSlug }, { now });
  if (!upserted.ok) return { ok: false, state: 'invalid', stage: 'search', message: upserted.message };
  stages.push({
    stage: 'search', identifier: SEARCH_INDEX_IDENTIFIER, document: upserted.index,
    title: 'Search index revision ' + upserted.index.revision,
    description: 'Full-text search index for CMS-authored, edited and imported content on ' + name + '.'
  });
  const sectionsAssignment = options.sectionsAssignment;
  const sectionsStage = await buildSectionsStage({
    name, siteId, now,
    assignment: sectionsAssignment ? { ...sectionsAssignment, postId: String(draft.sourceItemId) } : null,
    baseRevision: sectionsAssignment ? sectionsAssignment.baseRevision : 0
  });
  if (sectionsStage.error) return sectionsStage.error;
  if (sectionsStage.resource) stages.push(sectionsStage.resource);

  const batch = await publishBatch({ identity, name, resources: stages, storage, onProgress: options.onProgress });
  return batchOutcome(batch, {
    overlay: updated.overlay,
    sections: sectionsStage.doc || null,
    contentIdentifier,
    contentHash,
    entry
  });
}

/**
 * Resolve an upstream/local conflict without touching imported resources.
 * keep-local rebases the stored source fingerprint; accept-upstream removes the
 * local overlay entry so the imported content is shown again.
 */
export async function resolveOverlayConflict(options) {
  const { identity, name, siteId, sourceItemId, resolution, baseRevision, storage, now } = options;
  const remote = await loadOverlay(name);
  if (!remote.ok) return { ok: false, state: 'invalid-remote', message: remote.errors.join(' ') };
  const overlay = remote.overlay;
  if (Number(overlay.revision) > Number(baseRevision || 0)) {
    return { ok: false, state: 'conflict', message: 'Local edits changed on another device. Reload before resolving.' };
  }
  const removedEntry = findOverlayEntry(overlay, sourceItemId);
  let next;
  if (resolution === 'accept-upstream') {
    next = removeOverlayEntry(overlay, sourceItemId, { baseRevision, siteId, now });
  } else if (resolution === 'keep-local') {
    const marked = markOverlayConflict(overlay, sourceItemId, {
      conflict: false,
      baseSourceHash: options.currentSourceHash,
      baseSourceModifiedAt: options.currentSourceModifiedAt,
      now
    });
    const entry = findOverlayEntry(marked, sourceItemId);
    if (!entry) return { ok: false, state: 'invalid', message: 'The local edit no longer exists. Reload.' };
    next = upsertOverlayEntry(marked, entry, { baseRevision, siteId, identity, now });
  } else {
    return { ok: false, state: 'invalid', message: 'Unknown conflict resolution.' };
  }
  if (!next.ok) return { ok: false, state: 'conflict', message: next.message };
  const result = await publishJsonResource({
    identity, name, identifier: OVERLAY_IDENTIFIER, document: next.overlay,
    title: 'CMS edit overlay revision ' + next.overlay.revision,
    description: 'Owner edits of imported WordPress content for ' + name + '.',
    storage
  });
  if (!result.ok) return { ...result, overlay: next.overlay };

  // Accepting upstream also removes the stale local search entry. Otherwise
  // the CMS search document would keep showing the removed local title because
  // the CMS entry wins over the imported entry for the same item.
  if (resolution === 'accept-upstream') {
    const remoteSearchRaw = await readRemoteJson('DOCUMENT', name, SEARCH_INDEX_IDENTIFIER);
    const remoteSearch = remoteSearchRaw ? readSearchIndex(remoteSearchRaw) : { ok: true, index: emptySearchIndex(siteId), errors: [] };
    if (!remoteSearch.ok) {
      return {
        ...result,
        overlay: next.overlay,
        searchPending: true,
        message: 'The local edit was removed, but the CMS search index is invalid and was not changed. Rebuild or republish search.'
      };
    }
    const cleaned = removeSearchEntry(remoteSearch.index, { id: sourceItemId }, { now });
    const searchResult = await publishJsonResource({
      identity, name, identifier: SEARCH_INDEX_IDENTIFIER, document: cleaned.index,
      title: 'Search index revision ' + cleaned.index.revision,
      description: 'Search index cleanup after accepting upstream content on ' + name + '.',
      storage
    });
    if (!searchResult.ok) {
      return {
        ...result,
        overlay: next.overlay,
        searchResult,
        searchPending: true,
        message: 'The local edit was removed, but the search-index cleanup was not confirmed: ' + (searchResult.message || 'unknown error')
      };
    }
    return { ...result, overlay: next.overlay, searchResult, removedEntry };
  }
  return { ...result, overlay: next.overlay, removedEntry };
}

export { serialiseJsonDocument };

export async function loadSectionsDocument(name, siteId = 'site') {
  try {
    const payload = await readRemoteJson('DOCUMENT', name, SECTIONS_IDENTIFIER);
    return readSections(payload, siteId);
  } catch (error) {
    return { ok: false, errors: [error && error.message ? error.message : String(error)], doc: readSections(null, siteId).doc };
  }
}


/** Hide another editor's/imported item through our own overlay, never their resource. */
export async function deleteSharedItem({identity,name,siteId,item,baseRevision,storage,onProgress,timestamp = Date.now()}) {
  try {
    await assertSharedDraftFresh(identity,{sourceItemId:item.id,sharedVersion:item.collaborationVersion});
    const remote=await loadOverlay(name);
    if(!remote.ok)return {ok:false,state:'invalid-remote',message:remote.errors.join(' ')};
    const now=Number(timestamp)||Date.now();
    const entry={source_item_id:String(item.id),source_type:item.type,source_slug:item.originalSlug||item.slug,state:'deleted',edited_at:new Date(now).toISOString(),edited_by:{name,address:identity.address}};
    const updated=upsertOverlayEntry(remote.overlay,entry,{baseRevision,siteId,identity,now});
    if(!updated.ok)return {ok:false,state:'conflict',message:updated.message};
    const batch=await publishBatch({identity,name,storage,onProgress,resources:[{stage:'overlay',identifier:OVERLAY_IDENTIFIER,document:updated.overlay,title:'CMS shared content removal',description:'Hide '+item.slug+' from the canonical site without modifying the source.'}]});
    return {...batch,overlay:updated.overlay,message:batch.ok?'The item is hidden from the site. Its original QDN resources remain unchanged.':batch.message};
  }catch(error){return {ok:false,state:'failed',message:error.message};}
}
