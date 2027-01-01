import { loadCollaborativeSettings, readCatalogSnapshot, readSettingsCache, writeSettingsCache } from './lib/collaborativeRepository.js';
import { ContentConnectionPanel } from './components/ContentConnectionPanel';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Layout } from './components/Layout';
import { StateNotice } from './components/StateNotice';
import { UpdateDialog } from './components/UpdateDialog';
import { useCmsUpdate } from './lib/useCmsUpdate';
// Admin code (TipTap editor, publishing UI) is a separate chunk so public
// visitors never download it.
const AdminPage = lazy(() => import('./pages/AdminPage').then((module) => ({ default: module.AdminPage })));
import { GalleryPage } from './pages/GalleryPage';
import { VideosPage } from './pages/VideosPage';
import { SiteContext } from './components/SiteContext';
import { VIDEOS } from './lib/videos.js';
import { DOWNLOADS } from './lib/downloads.js';
import { NotFoundPage } from './pages/NotFoundPage';
import { baseCmsConfig, loadRuntimeCmsConfig, templateVersion } from './config/cmsConfig';
import { getSiteTemplate } from './templates/registry';
import { useHashRoute } from './hooks/useHashRoute';
import { previousAndNext } from './lib/archive.js';
import { createCmsRepository } from './lib/repository.js';
import { pageHref, postHref, routeKey } from './lib/routes.js';
import { tokenizeQuery } from './lib/search.js';
import { resolveBySlug } from './lib/slug.js';
import { hostTheme, listenToHost } from './lib/hostMessages.js';
import { clearCatalogReadCache, connectOwnerAccount, discoverHostedQdnName, revalidateViewerIdentity, resolveViewerIdentity } from './lib/qortal.js';
import { applyThemeToDocument, readStoredTheme, resolveThemeMode, writeStoredTheme } from './lib/theme.js';
import { loadPublishedSettings, applyPublishedSettings } from './lib/authoring.js';
import { removeTemplatePlaceholders } from './lib/settings.js';
import { ownerCatalogNotices } from './lib/catalogNotices.js';
import type { AppRoute, CmsContentItem, CmsDataset, DownloadProject, Gallery, LoadedContent, SectionsDocument, SiteVideo, ViewerIdentity } from './types';
import { siteShareUrl } from './lib/shareLink.js';

function titleForRoute(route: AppRoute): string {
  if (route.kind === 'home') return '';
  if (route.kind === 'posts') return 'Posts';
  if (route.kind === 'post') return 'Post';
  if (route.kind === 'page') return 'Page';
  if (route.kind === 'category') return 'Category';
  if (route.kind === 'tag') return 'Tag';
  if (route.kind === 'archive') return 'Archive';
  if (route.kind === 'search') return 'Search';
  if (route.kind === 'gallery') return 'Galleries';
  if (route.kind === 'videos') return 'Videos';
  if (route.kind === 'admin') return 'Admin';
  return 'Page not found';
}

export function App() {
  const route = useHashRoute();
  const [cmsConfig, setCmsConfig] = useState(baseCmsConfig);
  const [configSource, setConfigSource] = useState<'build' | 'runtime'>('build');
  const [configNotice, setConfigNotice] = useState('');
  const [contentDiscovery, setContentDiscovery] = useState<any>(null);
  const [connectionReload, setConnectionReload] = useState(0);
  const [configReady, setConfigReady] = useState(false);
  const initialName = useMemo(() => discoverHostedQdnName(baseCmsConfig.admin.qdnName || ''), []);
  const [publishedSettings, setPublishedSettings] = useState<unknown>(() => readSettingsCache(initialName));
  const [previewSettings, setPreviewSettings] = useState<unknown>(null);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => readStoredTheme(typeof localStorage === 'undefined' ? null : localStorage) as any);
  const [prefersDark, setPrefersDark] = useState(true);
  const [identity, setIdentity] = useState<ViewerIdentity | null>(null);
  const [identityLoading, setIdentityLoading] = useState(true);
  const [identityNotice, setIdentityNotice] = useState('');
  // The last complete catalog of this site is shown at once while QDN is read again.
  const [dataset, setDataset] = useState<CmsDataset | null>(() => readCatalogSnapshot(initialName) as CmsDataset | null);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [galleriesLoading, setGalleriesLoading] = useState(true);
  const [videos, setVideos] = useState<SiteVideo[]>([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [sections, setSections] = useState<SectionsDocument | null>(null);
  const [detailItem, setDetailItem] = useState<CmsContentItem | null>(null);
  const [detailContent, setDetailContent] = useState<LoadedContent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailRetry, setDetailRetry] = useState(0);
  const updates = useCmsUpdate(templateVersion);

  const hostedName = useMemo(() => discoverHostedQdnName(cmsConfig.admin.qdnName || ''), [cmsConfig.admin.qdnName]);
  // Content identity only: published settings change how the site looks, not
  // which catalog is read, so they never restart the catalog load.
  const contentConfig = useMemo(() => hostedName
    ? { ...cmsConfig, site: removeTemplatePlaceholders(cmsConfig.site, hostedName) }
    : cmsConfig, [cmsConfig, hostedName]);
  const effectiveConfig = useMemo(() => {
    const withPublished = applyPublishedSettings(contentConfig, publishedSettings, hostedName);
    return applyPublishedSettings(withPublished, previewSettings, hostedName);
  }, [contentConfig, publishedSettings, previewSettings, hostedName]);
  const repository = useMemo(() => createCmsRepository(contentConfig), [contentConfig]);
  const detailKey = useRef('');
  const template = useMemo(
    () => getSiteTemplate(effectiveConfig.appearance && effectiveConfig.appearance.template),
    [effectiveConfig.appearance && effectiveConfig.appearance.template]
  );

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    setConfigReady(false);
    loadRuntimeCmsConfig().then((loaded) => {
      if (cancelled) return;
      const name = discoverHostedQdnName(loaded.config.admin.qdnName || '');
      // The catalog starts as soon as its content identity is known; settings
      // are read alongside it and only restyle the page when they arrive.
      setCmsConfig(loaded.config);
      setConfigSource(loaded.source);
      setConfigNotice(loaded.notice || '');
      setContentDiscovery(loaded.discovery || null);
      setConfigReady(true);
      const readSettings = (attempt: number) => {
        loadCollaborativeSettings(name).then((settings: any) => {
          if (cancelled) return;
          if (settings.ok) {
            setPublishedSettings(settings.settings);
            writeSettingsCache(name, settings.document);
            return;
          }
          // A slow coauthor document is tried once more a little later.
          if (attempt === 0) { retry = setTimeout(() => readSettings(1), 8000); return; }
          if (!loaded.notice) setConfigNotice('Published settings could not be read: ' + settings.errors.join(' '));
        }).catch((error: Error) => {
          if (cancelled) return;
          if (attempt === 0) retry = setTimeout(() => readSettings(1), 8000);
          else if (!loaded.notice) setConfigNotice('Published settings could not be read: ' + error.message);
        });
      };
      readSettings(0);
    });
    return () => { cancelled = true; if (retry) clearTimeout(retry); };
  }, [connectionReload]);

  useEffect(() => {
    // In Hub, "system" means the theme of Hub.
    let fromHost = hostTheme();
    const stopListening = listenToHost({
      onThemeChange: (theme, changed) => {
        fromHost = theme;
        setPrefersDark(theme === 'dark');
        if (changed) setThemeMode('system');
      }
    });
    const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    setPrefersDark(fromHost ? fromHost === 'dark' : media ? media.matches : true);
    const listener = (event: MediaQueryListEvent) => { if (!fromHost) setPrefersDark(event.matches); };
    if (media && media.addEventListener) media.addEventListener('change', listener);
    return () => { stopListening(); if (media && media.removeEventListener) media.removeEventListener('change', listener); };
  }, []);

  useEffect(() => {
    const resolved = applyThemeToDocument(document, themeMode, prefersDark);
    document.documentElement.setAttribute('data-theme', resolved);
    writeStoredTheme(typeof localStorage === 'undefined' ? null : localStorage, themeMode);
  }, [themeMode, prefersDark]);

  useEffect(() => {
    if (!configReady) return;
    let cancelled = false;
    setLoading(true);
    // Each stage of the catalog is shown as soon as it is known.
    const onUpdate = (next: CmsDataset) => { if (!cancelled) { setDataset(next); setLoading(false); } };
    repository.loadDataset(reloadToken > 0, { onUpdate }).then((next: CmsDataset) => {
      if (!cancelled) { setDataset(next); setLoading(false); }
    }).catch((error: Error) => {
      if (!cancelled) {
        setLoading(false);
        setDataset({
          state: 'error', source: 'error',
          site: { id: cmsConfig.site.id, title: cmsConfig.site.title, tagline: cmsConfig.site.tagline, description: cmsConfig.site.description, ownerName: cmsConfig.site.ownerName, publicAuthor: cmsConfig.site.publicAuthor },
          manifest: null, generatedAt: null, loadedAt: new Date().toISOString(), message: error.message,
          notices: [{ code: 'catalog-load-failed', level: 'error', message: error.message }],
          availability: { posts: false, pages: false, categories: false, tags: false },
          posts: [], pages: [], categories: [], tags: [], media: [], urls: { bySourceUrl: {} }
        });
      }
    });
    return () => { cancelled = true; };
  }, [reloadToken, repository, configReady]);

  useEffect(() => {
    if (!configReady) return;
    let cancelled = false;
    setGalleriesLoading(true);
    repository.loadGalleries().then((result: any) => {
      if (!cancelled) {
        setGalleries(result.ok ? result.catalog.galleries : []);
        setGalleriesLoading(false);
      }
    }).catch(() => { if (!cancelled) { setGalleries([]); setGalleriesLoading(false); } });
    return () => { cancelled = true; };
  }, [repository, reloadToken, configReady]);

  useEffect(() => {
    if (!configReady) return;
    let cancelled = false;
    setVideosLoading(true);
    Promise.resolve(repository.loadCatalogItems(VIDEOS)).then((items: SiteVideo[]) => { if (!cancelled) setVideos(items); })
      .catch(() => { if (!cancelled) setVideos([]); })
      .finally(() => { if (!cancelled) setVideosLoading(false); });
    return () => { cancelled = true; };
  }, [repository, reloadToken, configReady]);

  // The downloads catalog is read once, and only when a page shows a download list.
  const readAloud = !(effectiveConfig.appearance && (effectiveConfig.appearance as any).readAloud === false);
  const siteContext = useMemo(() => {
    let reading: Promise<DownloadProject[]> | null = null;
    return {
      siteName: hostedName,
      readAloud,
      shareUrl: (route: string) => siteShareUrl(effectiveConfig, route),
      loadDownloads: () => {
        if (!reading) {
          reading = Promise.resolve(repository.loadCatalogItems(DOWNLOADS)) as Promise<DownloadProject[]>;
          reading.catch(() => { reading = null; });
        }
        return reading;
      }
    };
  }, [hostedName, readAloud, repository, reloadToken]);

  useEffect(() => {
    if (!configReady) return;
    let cancelled = false;
    Promise.resolve(typeof repository.loadSections === 'function' ? repository.loadSections() : { ok: true, doc: null, errors: [] as string[] }).then((result: { ok: boolean; doc: SectionsDocument | null; errors: string[] }) => {
      if (cancelled) return;
      if (!result.ok) console.warn('[qms-cms] Ignoring invalid sections document: ' + result.errors.join(' '));
      setSections(result.ok ? (result.doc as SectionsDocument | null) : null);
    }).catch(() => { if (!cancelled) setSections(null); });
    return () => { cancelled = true; };
  }, [repository, reloadToken, configReady]);

  useEffect(() => {
    let cancelled = false;
    setIdentityLoading(true);
    setIdentityNotice('');
    (resolveViewerIdentity({ qdnName: hostedName }) as Promise<ViewerIdentity>).then((next) => {
      if (!cancelled) { setIdentity(next); setIdentityLoading(false); }
    }).catch((error: Error) => {
      if (!cancelled) { setIdentityNotice(error.message); setIdentity(null); setIdentityLoading(false); }
    });
    return () => { cancelled = true; };
  }, [hostedName]);

  useEffect(() => {
    if (!configReady || !dataset || (route.kind !== 'post' && route.kind !== 'page')) {
      setDetailItem(null); setDetailContent(null); setDetailLoading(false); setDetailError('');
      return;
    }
    let cancelled = false;
    const kind = route.kind;
    const slug = route.slug;
    const routeId = kind + ':' + slug + ':' + detailRetry;
    setDetailError('');
    // A later catalog stage does not blank an article that is already shown.
    if (!detailKey.current.startsWith(routeId + '|')) { setDetailLoading(true); setDetailContent(null); setDetailItem(null); detailKey.current = ''; }
    (async () => {
      try {
        const item = kind === 'post' ? await repository.findPost(slug) : await repository.findPage(slug);
        if (cancelled) return;
        setDetailItem(item);
        if (!item) { detailKey.current = ''; setDetailContent(null); setDetailLoading(false); return; }
        const key = routeId + '|' + [item.id, item.contentRef?.name, item.contentRef?.identifier, item.collaborationVersion, item.updatedAt].join('|');
        if (key === detailKey.current) { setDetailLoading(false); return; }
        const content = await repository.loadContent(item);
        if (!cancelled) { detailKey.current = key; setDetailContent(content); setDetailLoading(false); }
      } catch (error) {
        if (!cancelled) { detailKey.current = ''; setDetailError(error instanceof Error ? error.message : String(error)); setDetailLoading(false); }
      }
    })();
    return () => { cancelled = true; };
  }, [dataset, route.kind, route.kind === 'post' || route.kind === 'page' ? route.slug : '', detailRetry, repository, configReady]);

  // Links already shared in other apps may name a page as a post.
  useEffect(() => {
    if (!dataset || dataset.loadingMore || (route.kind !== 'post' && route.kind !== 'page')) return;
    const [own, other, href] = route.kind === 'post' ? [dataset.posts, dataset.pages, pageHref] as const : [dataset.pages, dataset.posts, postHref] as const;
    if (resolveBySlug(own, route.slug)) return;
    const found = resolveBySlug(other, route.slug);
    if (found) window.location.replace(href(found.slug));
  }, [dataset, route]);

  useEffect(() => {
    const label = titleForRoute(route);
    document.title = label ? label + ' | ' + effectiveConfig.site.title : effectiveConfig.site.title;
  }, [routeKey(route), effectiveConfig.site.title]);

  // Published settings restyle a catalog value only where the catalog itself
  // fell back to the build default.
  const site = dataset ? {
    ...dataset.site,
    ...Object.fromEntries((['title', 'tagline', 'description', 'publicAuthor'] as const)
      .filter((field) => (dataset.site as any)[field] === (contentConfig.site as any)[field] || ((dataset.site as any)[field] || '') === '')
      .map((field) => [field, (effectiveConfig.site as any)[field] ?? (dataset.site as any)[field]]))
  } : {
    id: effectiveConfig.site.id, title: effectiveConfig.site.title, tagline: effectiveConfig.site.tagline,
    description: effectiveConfig.site.description, ownerName: effectiveConfig.site.ownerName, publicAuthor: effectiveConfig.site.publicAuthor
  };

  const authorize = async () => {
    const result = await revalidateViewerIdentity(identity);
    if (!result.ok) return { ok: false, message: result.message };
    setIdentity(result.identity as ViewerIdentity | null);
    return { ok: true, message: '' };
  };

  const connectOwner = async () => {
    setIdentityLoading(true);
    setIdentityNotice('');
    try {
      const next = await connectOwnerAccount(hostedName) as ViewerIdentity;
      setIdentity(next);
      if (!next.owner) setIdentityNotice(next.message);
    } catch (error) {
      setIdentity(null);
      setIdentityNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setIdentityLoading(false);
    }
  };

  const retryIdentity = async () => {
    setIdentityLoading(true);
    setIdentityNotice('');
    try {
      const next = await resolveViewerIdentity({ qdnName: hostedName }) as ViewerIdentity;
      setIdentity(next);
      if (!next.owner) setIdentityNotice(next.message);
    } catch (error) {
      setIdentity(null);
      setIdentityNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setIdentityLoading(false);
    }
  };

  const refresh = () => {
    clearCatalogReadCache();
    setConnectionReload((value) => value + 1);
    setReloadToken((value) => value + 1);
  };

  const loadContent = (item: CmsContentItem) => repository.loadContent(item);

  function renderPage() {
    if (!dataset) return null;
    if (route.kind === 'home') return <template.Home dataset={dataset} sections={sections} />;
    if (route.kind === 'posts') return <template.Posts dataset={dataset} page={route.page} />;
    if (route.kind === 'category') return <template.Term dataset={dataset} kind="category" slug={route.slug} page={route.page} />;
    if (route.kind === 'tag') return <template.Term dataset={dataset} kind="tag" slug={route.slug} page={route.page} />;
    if (route.kind === 'archive') return <template.Archive dataset={dataset} year={route.year} month={route.month} page={route.page} />;
    if (route.kind === 'search') return <template.Search dataset={dataset} query={route.query} loadSearchIndex={() => repository.loadSearchIndex(false)} />;
    if (route.kind === 'gallery') return <GalleryPage galleries={galleries} catalogLoading={galleriesLoading} slug={route.slug} />;
    if (route.kind === 'videos') return <VideosPage videos={videos} loading={videosLoading} slug={route.slug} config={effectiveConfig} />;
    if (route.kind === 'post') {
      const item = resolveBySlug(dataset.posts, route.slug);
      const related = previousAndNext(dataset.posts, item ? item.slug : route.slug);
      const highlightTerms = route.q ? tokenizeQuery(route.q).all : [];
      return <template.Post config={effectiveConfig} dataset={dataset} item={item} content={detailContent} loading={detailLoading} error={detailError} onRetry={() => setDetailRetry((value) => value + 1)} previous={related.previous} next={related.next} highlightTerms={highlightTerms} />;
    }
    if (route.kind === 'page') {
      const item = resolveBySlug(dataset.pages, route.slug);
      const highlightTerms = route.q ? tokenizeQuery(route.q).all : [];
      return <template.Page dataset={dataset} item={item} sections={sections} pageNumber={route.page || 1} content={detailContent} loading={detailLoading} error={detailError} onRetry={() => setDetailRetry((value) => value + 1)} highlightTerms={highlightTerms} />;
    }
    return <NotFoundPage />;
  }

  const adminRequested = route.kind === 'admin';
  // Catalog diagnostics are shown to the verified owner in Admin only. Public
  // visitors never see stale-catalog or skipped-slug notices.
  const ownerNotices = ownerCatalogNotices({ adminRequested, identity, dataset });
  // A native-only site legitimately has no WordPress import. That diagnostic is
  // kept in the dataset for Admin, but it must not occupy public pages.
  const publicCatalogNotices = dataset
    ? (dataset.notices || []).filter((notice) => notice.code !== 'catalog-import-unavailable')
    : [];
  const showPublicGlobalNotice = Boolean(!adminRequested && dataset
    && (dataset.state === 'partial' || dataset.state === 'stale')
    && publicCatalogNotices.length > 0);
  const resolvedTheme = resolveThemeMode(themeMode, prefersDark);

  const updateDialog = (
    <UpdateDialog
      state={updates.state}
      open={updates.open}
      onClose={updates.closePanel}
      onCheck={() => updates.check(true)}
      customized={configSource === 'runtime'}
      hasPublishedSettings={Boolean(publishedSettings)}
    />
  );

  if (adminRequested) {
    // Administration is a full-screen workspace without the public header and footer.
    return (
      <SiteContext.Provider value={siteContext}>
      <Suspense fallback={<div className="page" aria-busy="true"><StateNotice state="loading" title="Loading administration..." /></div>}>
        <AdminPage
          dataset={dataset}
          loading={loading}
          identity={identity}
          identityLoading={identityLoading}
          identityNotice={identityNotice}
          section={route.section}
          initialEditorId={route.id}
          onRefresh={refresh}
          settingsConfig={effectiveConfig}
          qdnName={hostedName}
          siteId={dataset ? dataset.site.id : effectiveConfig.site.id}
          remoteSettings={publishedSettings}
          onSettingsPreview={(draft) => setPreviewSettings(draft)}
          onSettingsPublished={(settings) => setPublishedSettings(settings)}
          sections={sections}
          galleries={galleries}
          galleriesLoading={galleriesLoading}
          hasVideos={videos.length > 0}
          loadContent={loadContent}
          onConnectOwner={connectOwner}
          onRetryIdentity={retryIdentity}
          toolbarExtra={<button type="button" className="wpa-bar__item" onClick={updates.openPanel}>{updates.state.showBadge ? 'Update available' : 'Check for updates'}</button>}
          notices={<>
            {ownerNotices ? <StateNotice state={ownerNotices.state} notices={ownerNotices.notices} compact /> : null}
            {configNotice ? <StateNotice state="partial" compact message={configNotice} /> : null}
            <ContentConnectionPanel config={effectiveConfig} discovery={contentDiscovery} identity={identity} onRefresh={refresh} />
          </>}
        />
      </Suspense>
      {updateDialog}
      </SiteContext.Provider>
    );
  }

  return (
    <SiteContext.Provider value={siteContext}>
    <Layout
      config={effectiveConfig}
      route={route}
      viewer={identity}
      viewerLoading={identityLoading}
      templateVersion={templateVersion}
      themeMode={themeMode}
      resolvedTheme={resolvedTheme}
      onThemeChange={(mode) => setThemeMode(mode)}
      hasGalleries={galleries.length > 0}
      hasVideos={videos.length > 0}
      templateId={template.id}
      onConnectOwner={connectOwner}
      onRetryIdentity={retryIdentity}
      updateBadge={updates.state.showBadge ? (
        <button type="button" className="update-badge" onClick={updates.openPanel}>
          Update available
        </button>
      ) : null}
      onCheckUpdates={updates.openPanel}
    >
      {loading && !dataset ? (
        <div className="page" aria-busy="true"><StateNotice state="loading" title="Loading the QDN catalog..." message="Reading the manifest and indexes from QDN." /></div>
      ) : (
        <>
          {dataset && dataset.loadingMore ? (
            <p className="catalog-loading-more" role="status" aria-live="polite">{dataset.fromCache ? 'Showing the last loaded catalog while QDN is checked for updates...' : 'Loading more content from QDN...'}</p>
          ) : null}
          {dataset && dataset.state === 'error' ? (
            <div className="page">
              <h1 className="visually-hidden">The catalog could not be loaded</h1>
              <StateNotice state="error" title="The catalog could not be loaded" message={dataset.message} notices={dataset.notices} />
              <button type="button" className="button" onClick={refresh}>Retry</button>
            </div>
          ) : showPublicGlobalNotice && dataset ? (
            <StateNotice state={dataset.state === 'partial' ? 'partial' : 'stale'} notices={publicCatalogNotices} compact />
          ) : null}
          {renderPage()}
        </>
      )}
    </Layout>
    {updateDialog}
    </SiteContext.Provider>
  );
}


