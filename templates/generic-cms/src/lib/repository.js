import { createSourceDenylist } from './excludedSources.js';
import { withCollaboration } from './collaborativeRepository.js';
import { standaloneSiteId } from './contentDiscovery.js';
import {
  CatalogError,
  createErrorDataset,
  loadCmsDataset,
  normalizeContentPayload,
  normalizeManifest
} from './manifest.js';
import { createQdnResourceUrl, discoverHostedQdnResource, fetchQdnResource, safeDecodeQdnName } from './qortal.js';
import { rewriteMediaUrls } from './media.js';
import { mergeNativeCatalog, readNativeIndex, NATIVE_INDEX_IDENTIFIER } from './nativeCatalog.js';
import { readSearchIndex, SEARCH_INDEX_IDENTIFIER } from './search.js';
import { isPublished, readCatalog } from './siteCatalog.js';
import { readGalleryCatalog, GALLERY_CATALOG_IDENTIFIER } from './gallery.js';
import { readSections, SECTIONS_IDENTIFIER } from './sections.js';
import { mergeOverlayCatalog, readOverlay, OVERLAY_IDENTIFIER } from './overlay.js';
import { resolveBySlug } from './slug.js';

const MANIFEST_TIMEOUT_MS = 7000;
// Galleries and sections are optional: they may not hold the page for long.
const OPTIONAL_TIMEOUT_MS = 6000;
const CACHE_SCHEMA = 'qms-cms-dataset-cache@2';

function normalizedName(value) {
  return safeDecodeQdnName(value).replace(/\s+/g, ' ').toLowerCase();
}

function cacheBinding({ source, name, service, identifier, manifestIdentifier, siteId }) {
  return {
    schema: 'qms-cms-cache-binding@1',
    source: String(source),
    name: normalizedName(name),
    service: String(service || 'APP').toUpperCase(),
    identifier: String(identifier || 'default'),
    manifestIdentifier: String(manifestIdentifier || ''),
    siteId: String(siteId || '')
  };
}

function cacheKey(binding) {
  return 'qms-cms-dataset:v2:' + [
    binding.source,
    binding.service,
    binding.name,
    binding.identifier,
    binding.manifestIdentifier,
    binding.siteId
  ].map(encodeURIComponent).join(':');
}

function bindingsMatch(actual, expected) {
  if (!actual || actual.schema !== 'qms-cms-cache-binding@1') return false;
  return actual.source === expected.source
    && actual.name === expected.name
    && actual.service === expected.service
    && actual.identifier === expected.identifier
    && actual.manifestIdentifier === expected.manifestIdentifier
    && actual.siteId === expected.siteId;
}

function readCache(key, expectedBinding) {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.schema !== CACHE_SCHEMA || !bindingsMatch(parsed.binding, expectedBinding)
      || !parsed.dataset || !Array.isArray(parsed.dataset.posts)
      || (expectedBinding.source !== 'fixture' && String(parsed.dataset.site?.id || '') !== expectedBinding.siteId)) return null;
    return { dataset: parsed.dataset, cachedAt: parsed.cachedAt || null };
  } catch {
    return null;
  }
}

function writeCache(key, binding, dataset) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify({
      schema: CACHE_SCHEMA,
      cachedAt: new Date().toISOString(),
      binding,
      dataset
    }));
  } catch {
    // Storage can be blocked or full in a Qortal UI context.
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new CatalogError('fixture-read-failed', 'Fixture request failed with HTTP ' + response.status + ': ' + url);
  return await response.json();
}

export function createBaseCmsRepository(config, options = {}) {
  const query = options.query
    || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams());
  const requestedSource = String(options.source || query.get('source') || config.content.source || 'qdn');
  const devMode = Boolean(import.meta.env && import.meta.env.DEV);
  const source = requestedSource === 'fixture' && !devMode ? 'qdn' : requestedSource;
  // Visitor query parameters must never select a different QDN identity for
  // catalog reads; only the hosting context or published config may.
  const hosted = options.trustedPublisher ? {name:options.trustedPublisher,service:'DOCUMENT',identifier:'default'} : discoverHostedQdnResource({
    name: config.deployment?.name || config.site.ownerName || '',
    service: config.deployment?.service || 'APP',
    identifier: config.deployment?.identifier || 'default'
  });
  // `options.name` exists for local fixtures only. Live QDN reads always use
  // the actual APP/WEBSITE host, never an arbitrary caller or visitor value.
  const manifestName = String(source === 'fixture'
    ? (options.name || hosted.name || config.site.ownerName || '')
    : (hosted.name || config.deployment?.name || config.site.ownerName || ''));
  const fixtureManifestUrl = options.fixtureManifestUrl || query.get('manifest') || '/cms-fixture/qms-cms-manifest.json';
  const siteDefaults = {
    id: config.site.id,
    title: config.site.title,
    tagline: config.site.tagline,
    description: config.site.description,
    ownerName: config.site.ownerName,
    publicAuthor: config.site.publicAuthor
  };
  const staleAfterMs = Math.max(1, Number(config.content.staleAfterDays) || 30) * 24 * 60 * 60 * 1000;
  const cacheBindings = (source === 'fixture' ? ['fixture'] : [config.content.manifestIdentifier, config.content.legacyManifestIdentifier])
    .filter(Boolean)
    .filter((value, index, values) => values.indexOf(value) === index)
    .map((identifier) => cacheBinding({
      source,
      name: manifestName,
      service: hosted.service,
      identifier: hosted.identifier,
      manifestIdentifier: identifier,
      siteId: config.site.id
    }));
  let datasetPromise = null;
  let searchPromise = null;
  let searchCache = null;
  let dataset = null;
  let normalizedManifest = null;
  let manifestIdentifier = source === 'fixture' ? 'fixture' : config.content.manifestIdentifier;

  async function fixtureFetchRef(ref) {
    if (!normalizedManifest) throw new CatalogError('manifest-missing', 'The fixture manifest has not been loaded.');
    const entry = normalizedManifest.resources.byIdentifier[ref.identifier];
    const localPath = entry && entry.local_path;
    if (!localPath) {
      throw new CatalogError('fixture-ref-missing', 'The fixture manifest does not provide local_path for ' + ref.identifier + '.');
    }
    return fetchJson('/cms-fixture/' + String(localPath).replace(/^\/+/, ''));
  }

  async function qdnFetchRef(ref) {
    return fetchQdnResource(ref);
  }

  async function loadQdnManifest() {
    const identifiers = [config.content.manifestIdentifier, config.content.legacyManifestIdentifier]
      .filter(Boolean)
      .filter((value, index, list) => list.indexOf(value) === index);
    const failures = [];
    for (const identifier of identifiers) {
      try {
        const raw = await fetchQdnResource(
          { service: 'DOCUMENT', name: manifestName, identifier },
          MANIFEST_TIMEOUT_MS
        );
        return { raw, identifier };
      } catch (error) {
        failures.push(identifier + ': ' + (error && error.message ? error.message : String(error)));
      }
    }
    if (identifiers.length === 0) {
      throw new CatalogError(
        'manifest-unselected',
        'No imported content catalog is connected to ' + (manifestName || 'this site') + ' yet. If content was published under this name, the site owner can connect it in Admin → Content connection.'
      );
    }
    throw new CatalogError(
      'manifest-unavailable',
      'No CMS catalog manifest could be read for ' + (manifestName || 'this site') + '. Tried ' + failures.join('; ')
    );
  }

  /**
   * Read the CMS-native index once, independently of the imported QMS
   * manifest. A site may contain CMS-authored posts with no WordPress import at
   * all; that must not require a migration manifest.
   */
  async function readNativeSupplement() {
    try {
      const raw = await fetchQdnResource(
        { service: 'DOCUMENT', name: manifestName, identifier: NATIVE_INDEX_IDENTIFIER },
        MANIFEST_TIMEOUT_MS
      );
      const read = readNativeIndex(raw);
      if (!read.ok) return { ok: false, state: 'invalid', errors: read.errors };
      const nativeSiteId = raw && raw.site_id ? String(raw.site_id) : '';
      // The legacy placeholder was written by older CMS versions before the
      // canonical site id was threaded through. It is accepted only because
      // this resource was read from the exact hosted QDN name; every other
      // non-matching identity is still rejected.
      const legacyPlaceholder = nativeSiteId === 'site';
      // Owner-authored posts made before any import have a stable name-scoped
      // identity. They remain visible when the first import is connected later.
      const standalone = nativeSiteId === standaloneSiteId(manifestName);
      if (nativeSiteId && !legacyPlaceholder && !standalone && String(config.site.id || '') && nativeSiteId !== String(config.site.id)) {
        return { ok: false, state: 'invalid', errors: ['Native index site identity does not match this CMS configuration.'] };
      }
      return { ok: true, state: 'ready', index: raw };
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      const missing = /404|not found|couldn't find/i.test(message);
      return { ok: false, state: missing ? 'missing' : 'unavailable', errors: [message] };
    }
  }

  /**
   * Render a valid native index without inventing imported content. The
   * partial state and warning keep an unavailable import visible to the reader.
   */
  function createNativeOnlyDataset(nativeIndex, importedError) {
    const reason = importedError && importedError.message ? importedError.message : 'The imported catalog could not be read.';
    // No import was ever connected: a site of CMS-authored content only is
    // complete, not partial. Only a connected import that fails is a warning.
    if (importedError && importedError.code === 'manifest-unselected') {
      return mergeNativeCatalog({
        state: 'ready',
        source,
        site: { ...siteDefaults },
        manifest: null,
        generatedAt: null,
        loadedAt: new Date().toISOString(),
        message: '',
        notices: [{ code: 'catalog-import-none', level: 'info', message: 'No imported WordPress catalog is connected. CMS-authored content is shown.' }],
        availability: { posts: true, pages: true, categories: true, tags: true },
        posts: [],
        pages: [],
        categories: [],
        tags: [],
        media: [],
        urls: { bySourceUrl: {} }
      }, nativeIndex);
    }
    const base = {
      state: 'partial',
      source,
      site: { ...siteDefaults },
      manifest: null,
      generatedAt: null,
      loadedAt: new Date().toISOString(),
      message: 'Showing CMS-authored content only. ' + reason,
      notices: [{
        code: 'catalog-import-unavailable',
        level: 'warning',
        message: 'The imported WordPress catalog is unavailable (' + reason + '). CMS-authored content is shown from the published native index.'
      }],
      availability: { posts: true, pages: true, categories: true, tags: true },
      posts: [],
      pages: [],
      categories: [],
      tags: [],
      media: [],
      urls: { bySourceUrl: {} }
    };
    return mergeNativeCatalog(base, nativeIndex);
  }

  async function load() {
    const cached = cacheBindings
      .map((binding) => readCache(cacheKey(binding), binding))
      .find(Boolean) || null;
    // The CMS supplement, the imported manifest and the owner overlay are read
    // at once: on a cold node each read waits on peers, so a chain of them is
    // what a visitor waits for. A valid native index is sufficient for the
    // homepage even when no QMS import exists.
    const nativePromise = source === 'fixture' || options.importOnly ? null : readNativeSupplement();
    const manifestPromise = source === 'fixture'
      ? fetchJson(fixtureManifestUrl).then((raw) => ({ raw, identifier: 'fixture' }))
      : loadQdnManifest();
    manifestPromise.catch(() => {});
    const overlayPromise = source === 'fixture' || options.importOnly ? null : fetchQdnResource(
      { service: 'DOCUMENT', name: manifestName, identifier: OVERLAY_IDENTIFIER },
      MANIFEST_TIMEOUT_MS
    );
    overlayPromise?.catch(() => {});
    // The native index is awaited only where it is merged, so the imported
    // indexes are read without waiting for it.
    let nativeAttempt = null;
    try {
      const loaded = await manifestPromise;
      const raw = loaded.raw;
      const identifier = loaded.identifier;
      manifestIdentifier = identifier;
      normalizedManifest = normalizeManifest(raw, { siteDefaults, expectedName: source === 'fixture' ? '' : manifestName });
      if (source !== 'fixture' && String(normalizedManifest.site?.id || '') !== String(config.site.id || '')) {
        throw new CatalogError('manifest-site-id-mismatch', 'The QDN catalog site identity does not match this CMS configuration.');
      }
      dataset = await loadCmsDataset(raw, {
        manifest: normalizedManifest,
        fetchRef: source === 'fixture' ? fixtureFetchRef : qdnFetchRef,
        siteDefaults,
        now: Date.now(),
        staleAfterMs,
        denylist: createSourceDenylist(config.content.excludedSources),
        cache: cached ? { ...cached.dataset, cachedAt: cached.cachedAt } : null
      });
      nativeAttempt = nativePromise ? await nativePromise : null;
      if (source !== 'fixture' && dataset.state === 'error'
        && nativeAttempt && nativeAttempt.ok && nativeAttempt.index.entries.length > 0) {
        // The imported dataset is unusable, but the CMS supplement is valid.
        dataset = createNativeOnlyDataset(nativeAttempt.index, new CatalogError('manifest-unavailable', dataset.message || 'The imported catalog could not be read.'));
        return dataset;
      }
      if (source !== 'fixture' && dataset.state !== 'error') {
        if (nativeAttempt && nativeAttempt.ok) dataset = mergeNativeCatalog(dataset, nativeAttempt.index);
        else if (nativeAttempt && nativeAttempt.state === 'invalid') {
          dataset = {
            ...dataset,
            notices: [...dataset.notices, { code: 'cms-native-index-invalid', level: 'warning', message: 'CMS-authored content could not be merged: ' + nativeAttempt.errors.join(' ') }]
          };
        }
        // Owner edits of imported content are a separate versioned overlay.
        // Imported resources are never modified; a sync rebuild cannot erase
        // these edits because they live in CMS-owned resources.
        if (overlayPromise) try {
          const overlayRaw = await overlayPromise;
          const overlayRead = readOverlay(overlayRaw);
          if (overlayRead.ok) dataset = mergeOverlayCatalog(dataset, overlayRead.overlay);
          else {
            dataset = {
              ...dataset,
              notices: [...dataset.notices, { code: 'cms-edit-overlay-invalid', level: 'warning', message: 'Owner edits of imported content could not be merged: ' + overlayRead.errors.join(' ') }]
            };
          }
        } catch {
          // No overlay is normal before the first edit.
        }
      }
      if (dataset.state !== 'error') {
        const binding = cacheBinding({
          source,
          name: manifestName,
          service: hosted.service,
          identifier: hosted.identifier,
          manifestIdentifier: identifier,
          siteId: config.site.id
        });
        writeCache(cacheKey(binding), binding, dataset);
      }
      return dataset;
    } catch (error) {
      // readNativeSupplement never rejects; it reports its own state.
      if (!nativeAttempt && nativePromise) nativeAttempt = await nativePromise;
      if (nativeAttempt && nativeAttempt.ok && Array.isArray(nativeAttempt.index.entries) && nativeAttempt.index.entries.length > 0) {
        if (cached) {
          const notices = [
            ...(cached.dataset.notices || []),
            {
              code: 'catalog-cache-fallback',
              level: 'warning',
              message: 'Live QDN catalogs are unavailable. Showing the last cached catalog plus CMS-authored content.'
            },
            {
              code: 'catalog-import-unavailable',
              level: 'warning',
              message: 'The imported WordPress catalog is unavailable (' + (error && error.message ? error.message : String(error)) + '). CMS-authored content is still shown.'
            }
          ];
          dataset = mergeNativeCatalog({
            ...cached.dataset,
            state: 'partial',
            fromCache: true,
            cachedAt: cached.cachedAt,
            loadedAt: new Date().toISOString(),
            notices
          }, nativeAttempt.index);
          return dataset;
        }
        dataset = createNativeOnlyDataset(nativeAttempt.index, error);
        return dataset;
      }
      if (cached) {
        dataset = {
          ...cached.dataset,
          state: 'stale',
          fromCache: true,
          cachedAt: cached.cachedAt,
          loadedAt: new Date().toISOString(),
          notices: [
            ...(cached.dataset.notices || []),
            {
              code: 'catalog-cache-fallback',
              level: 'warning',
              message: 'Live QDN catalogs are unavailable. Showing the last successfully cached catalog.'
            },
            ...(nativeAttempt && nativeAttempt.state === 'invalid'
              ? [{ code: 'cms-native-index-invalid', level: 'warning', message: 'CMS-authored content could not be merged: ' + nativeAttempt.errors.join(' ') }]
              : [])
          ]
        };
        return dataset;
      }
      const nativeDetail = nativeAttempt && nativeAttempt.state === 'invalid'
        ? ' CMS native index is invalid: ' + nativeAttempt.errors.join(' ')
        : '';
      dataset = createErrorDataset({
        site: config.site,
        source: 'error',
        message: (error && error.message ? error.message : String(error)) + nativeDetail
      });
      return dataset;
    }
  }

  return {
    source,
    manifestName,
    get manifestIdentifier() {
      return manifestIdentifier;
    },
    async loadDataset(refresh = false) {
      if (refresh) datasetPromise = null;
      datasetPromise = datasetPromise || load();
      return datasetPromise;
    },
    async findPost(slug) {
      const current = await this.loadDataset();
      const found = resolveBySlug(current.posts.filter((item) => item.type === 'post'), slug);
      return found || null;
    },
    async findPage(slug) {
      const current = await this.loadDataset();
      const found = resolveBySlug(current.pages, slug);
      return found || null;
    },
    /**
     * Load the versioned search index without scanning content. The imported
     * catalog publishes one index through the manifest entrypoint; CMS-native
     * publishing maintains a separate document in the same QDN name. Native
     * entries win because they are the newest version of an edited post.
     */
    async loadSearchIndex(refresh = false) {
      if (refresh) { searchPromise = null; searchCache = null; }
      if (searchCache) return searchCache;
      if (searchPromise) return searchPromise;
      searchPromise = (async () => {
        const current = await this.loadDataset();
        const published = new Set(
          [...(current.posts || []), ...(current.pages || [])]
            .filter((item) => item.status === 'published')
            .map((item) => item.type + ':' + item.slug)
        );
        const entries = new Map();
        const notices = [];
        let importedState = 'missing';
        let nativeState = 'missing';
        let updatedAt = null;

        const importedRef = normalizedManifest && normalizedManifest.entrypoints
          ? normalizedManifest.entrypoints.search
          : null;
        if (importedRef) {
          try {
            const payload = await (source === 'fixture' ? fixtureFetchRef(importedRef) : qdnFetchRef(importedRef));
            const read = readSearchIndex(payload);
            if (read.ok) {
              importedState = 'ready';
              if (read.index.updated_at && (!updatedAt || read.index.updated_at > updatedAt)) updatedAt = read.index.updated_at;
              for (const entry of read.index.entries) entries.set(entry.type + ':' + entry.slug, entry);
            } else {
              importedState = 'invalid';
              notices.push('Imported search index is invalid: ' + read.errors.join(' '));
            }
          } catch (error) {
            importedState = 'unavailable';
            notices.push('Imported search index could not be read: ' + (error && error.message ? error.message : String(error)));
          }
        }

        if (source !== 'fixture' && !options.importOnly) {
          try {
            const payload = await fetchQdnResource(
              { service: 'DOCUMENT', name: manifestName, identifier: SEARCH_INDEX_IDENTIFIER },
              MANIFEST_TIMEOUT_MS
            );
            const read = readSearchIndex(payload);
            if (read.ok) {
              nativeState = 'ready';
              if (read.index.updated_at && (!updatedAt || read.index.updated_at > updatedAt)) updatedAt = read.index.updated_at;
              for (const entry of read.index.entries) entries.set(entry.type + ':' + entry.slug, entry);
            } else {
              nativeState = 'invalid';
              notices.push('CMS search index is invalid: ' + read.errors.join(' '));
            }
          } catch {
            // A site that has never published a CMS post has no native index.
          }
        }

        const filtered = [...entries.values()]
          .filter((entry) => published.has(entry.type + ':' + entry.slug))
          .sort((left, right) => left.title.localeCompare(right.title));
        const state = filtered.length > 0 || importedState === 'ready' || nativeState === 'ready' ? 'ready' : 'missing';
        searchCache = {
          ok: state === 'ready',
          state,
          entries: filtered,
          importedState,
          nativeState,
          updatedAt,
          notices,
          siteId: current.site.id
        };
        return searchCache;
      })();
      try {
        return await searchPromise;
      } finally {
        searchPromise = null;
      }
    },
    async loadGalleries() {
      if (source === 'fixture') return { ok: true, catalog: { schema: 'qms-cms-gallery@1', version: 1, revision: 0, galleries: [] }, errors: [] };
      try {
        const raw = await fetchQdnResource(
          { service: 'DOCUMENT', name: manifestName, identifier: GALLERY_CATALOG_IDENTIFIER },
          OPTIONAL_TIMEOUT_MS
        );
        return readGalleryCatalog(raw);
      } catch {
        return { ok: true, catalog: { schema: 'qms-cms-gallery@1', version: 1, revision: 0, galleries: [] }, errors: [] };
      }
    },
    /** Videos or downloads of this site; an absent list is empty, an unreadable one fails. */
    async loadCatalogItems(kind) {
      if (source === 'fixture') return [];
      try {
        return readCatalog(kind, await fetchQdnResource({ service: 'DOCUMENT', name: manifestName, identifier: kind.identifier }, OPTIONAL_TIMEOUT_MS)).items;
      } catch (error) {
        // "Could not be read" must not look like "there is nothing".
        if (await isPublished('DOCUMENT', manifestName, kind.identifier).catch(() => false)) throw error;
        return [];
      }
    },
    async loadSections() {
      const empty = readSections(null, config.site.id);
      if (source === 'fixture') return empty;
      try {
        const raw = await fetchQdnResource(
          { service: 'DOCUMENT', name: manifestName, identifier: SECTIONS_IDENTIFIER },
          OPTIONAL_TIMEOUT_MS
        );
        return readSections(raw, config.site.id);
      } catch {
        return empty;
      }
    },
    async loadContent(item) {
      const current = await this.loadDataset();
      if (!item || !item.contentRef) {
        throw new CatalogError('content-ref-missing', 'The catalog does not provide a content resource for ' + ((item && item.slug) || 'this item') + '.');
      }
      const payload = await (source === 'fixture' ? fixtureFetchRef(item.contentRef) : qdnFetchRef(item.contentRef));
      const content = normalizeContentPayload(payload, item);
      const html = rewriteMediaUrls(content.html, {
        bySourceUrl: current.urls.bySourceUrl,
        media: content.media,
        createUrl: createQdnResourceUrl,
        defaultName: manifestName || current.site.ownerName
      });
      return { ...content, html };
    }
  };
}


export function createCmsRepository(config, options = {}) {
  const base=createBaseCmsRepository(config,options);
  return withCollaboration(base,config,options,createBaseCmsRepository);
}
