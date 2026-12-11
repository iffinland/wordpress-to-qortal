import { ContentConnectionPanel } from './components/ContentConnectionPanel';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Layout } from './components/Layout';
import { StateNotice } from './components/StateNotice';
// Admin code (TipTap editor, publishing UI) is a separate chunk so public
// visitors never download it.
const AdminPage = lazy(() => import('./pages/AdminPage').then((module) => ({ default: module.AdminPage })));
import { GalleryPage } from './pages/GalleryPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { baseCmsConfig, loadRuntimeCmsConfig, templateVersion } from './config/cmsConfig';
import { getSiteTemplate } from './templates/registry';
import { UpdateDialog } from './components/UpdateDialog';
import { useCmsUpdate } from './lib/useCmsUpdate';
import { useHashRoute } from './hooks/useHashRoute';
import { previousAndNext } from './lib/archive.js';
import { createCmsRepository } from './lib/repository.js';
import { routeKey } from './lib/routes.js';
import { tokenizeQuery } from './lib/search.js';
import { resolveBySlug } from './lib/slug.js';
import { connectOwnerAccount, discoverHostedQdnName, revalidateViewerIdentity, resolveViewerIdentity } from './lib/qortal.js';
import { applyThemeToDocument, readStoredTheme, resolveThemeMode, writeStoredTheme } from './lib/theme.js';
import { loadPublishedSettings, applyPublishedSettings } from './lib/authoring.js';
import { removeTemplatePlaceholders } from './lib/settings.js';
import type { AppRoute, CmsContentItem, CmsDataset, Gallery, LoadedContent, SectionsDocument, ViewerIdentity } from './types';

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
  const [publishedSettings, setPublishedSettings] = useState<unknown>(null);
  const [previewSettings, setPreviewSettings] = useState<unknown>(null);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => readStoredTheme(typeof localStorage === 'undefined' ? null : localStorage) as any);
  const [prefersDark, setPrefersDark] = useState(true);
  const [identity, setIdentity] = useState<ViewerIdentity | null>(null);
  const [identityLoading, setIdentityLoading] = useState(true);
  const [identityNotice, setIdentityNotice] = useState('');
  const [dataset, setDataset] = useState<CmsDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [galleriesLoading, setGalleriesLoading] = useState(true);
  const [sections, setSections] = useState<SectionsDocument | null>(null);
  const [detailItem, setDetailItem] = useState<CmsContentItem | null>(null);
  const [detailContent, setDetailContent] = useState<LoadedContent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailRetry, setDetailRetry] = useState(0);

  const updates = useCmsUpdate(templateVersion);
  const hostedName = useMemo(() => discoverHostedQdnName(cmsConfig.admin.qdnName || ''), [cmsConfig.admin.qdnName]);
  const effectiveConfig = useMemo(() => {
    const base = hostedName
      ? { ...cmsConfig, site: removeTemplatePlaceholders(cmsConfig.site, hostedName) }
      : cmsConfig;
    const withPublished = applyPublishedSettings(base, publishedSettings, hostedName);
    return applyPublishedSettings(withPublished, previewSettings, hostedName);
  }, [cmsConfig, publishedSettings, previewSettings, hostedName]);
  const repository = useMemo(() => createCmsRepository(effectiveConfig), [effectiveConfig]);
  const template = useMemo(
    () => getSiteTemplate(effectiveConfig.appearance && effectiveConfig.appearance.template),
    [effectiveConfig.appearance && effectiveConfig.appearance.template]
  );

  useEffect(() => {
    let cancelled = false;
    loadRuntimeCmsConfig().then(async (loaded) => {
      if (cancelled) return;
      setCmsConfig(loaded.config);
      setConfigSource(loaded.source);
      setConfigNotice(loaded.notice);
      setContentDiscovery(loaded.discovery || null);
      const name = discoverHostedQdnName(loaded.config.admin.qdnName || '');
      const settings = await loadPublishedSettings(name);
      if (cancelled) return;
      if (settings.ok && settings.settings) setPublishedSettings(settings.settings);
      else if (!settings.ok) setConfigNotice((current) => current || 'Published settings could not be read: ' + settings.errors.join(' '));
    });
    return () => { cancelled = true; };
  }, [connectionReload]);

  useEffect(() => {
    const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    setPrefersDark(media ? media.matches : true);
    const listener = (event: MediaQueryListEvent) => setPrefersDark(event.matches);
    if (media && media.addEventListener) media.addEventListener('change', listener);
    return () => { if (media && media.removeEventListener) media.removeEventListener('change', listener); };
  }, []);

  useEffect(() => {
    const resolved = applyThemeToDocument(document, themeMode, prefersDark);
    document.documentElement.setAttribute('data-theme', resolved);
    writeStoredTheme(typeof localStorage === 'undefined' ? null : localStorage, themeMode);
  }, [themeMode, prefersDark]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    repository.loadDataset(reloadToken > 0).then((next) => {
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
  }, [reloadToken, repository]);

  useEffect(() => {
    let cancelled = false;
    setGalleriesLoading(true);
    repository.loadGalleries().then((result) => {
      if (!cancelled) {
        setGalleries(result.ok ? result.catalog.galleries : []);
        setGalleriesLoading(false);
      }
    }).catch(() => { if (!cancelled) { setGalleries([]); setGalleriesLoading(false); } });
    return () => { cancelled = true; };
  }, [repository, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(typeof repository.loadSections === 'function' ? repository.loadSections() : { ok: true, doc: null, errors: [] as string[] }).then((result: { ok: boolean; doc: SectionsDocument | null; errors: string[] }) => {
      if (cancelled) return;
      if (!result.ok) console.warn('[qms-cms] Ignoring invalid sections document: ' + result.errors.join(' '));
      setSections(result.ok ? (result.doc as SectionsDocument | null) : null);
    }).catch(() => { if (!cancelled) setSections(null); });
    return () => { cancelled = true; };
  }, [repository, reloadToken]);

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
    if (!dataset || (route.kind !== 'post' && route.kind !== 'page')) {
      setDetailItem(null); setDetailContent(null); setDetailLoading(false); setDetailError('');
      return;
    }
    let cancelled = false;
    const kind = route.kind;
    const slug = route.slug;
    setDetailLoading(true); setDetailError(''); setDetailContent(null); setDetailItem(null);
    (async () => {
      try {
        const item = kind === 'post' ? await repository.findPost(slug) : await repository.findPage(slug);
        if (cancelled) return;
        setDetailItem(item);
        if (!item) { setDetailLoading(false); return; }
        const content = await repository.loadContent(item);
        if (!cancelled) { setDetailContent(content); setDetailLoading(false); }
      } catch (error) {
        if (!cancelled) { setDetailError(error instanceof Error ? error.message : String(error)); setDetailLoading(false); }
      }
    })();
    return () => { cancelled = true; };
  }, [dataset, route.kind, route.kind === 'post' || route.kind === 'page' ? route.slug : '', detailRetry, repository]);

  useEffect(() => {
    const label = titleForRoute(route);
    document.title = label ? label + ' | ' + effectiveConfig.site.title : effectiveConfig.site.title;
  }, [routeKey(route), effectiveConfig.site.title]);

  const site = dataset ? dataset.site : {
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

  const showGlobalNotice = dataset && (dataset.state === 'partial' || dataset.state === 'stale');
  const adminRequested = route.kind === 'admin';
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
      <>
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
          loadContent={loadContent}
          onConnectOwner={connectOwner}
          onRetryIdentity={retryIdentity}
          toolbarExtra={<button type="button" className="wpa-bar__item" onClick={updates.openPanel}>{updates.state.showBadge ? 'Update available' : 'Check for updates'}</button>}
          notices={<>
            {showGlobalNotice ? <StateNotice state={dataset.state === 'partial' ? 'partial' : 'stale'} notices={dataset.notices} compact /> : null}
            {configNotice ? <StateNotice state="partial" compact message={configNotice} /> : null}
            <ContentConnectionPanel config={effectiveConfig} discovery={contentDiscovery} identity={identity} onRefresh={refresh} />
          </>}
        />
      </Suspense>
      {updateDialog}
      </>
    );
  }

  return (
    <>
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
    </>
  );
}

