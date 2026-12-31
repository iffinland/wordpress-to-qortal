import type React from 'react';
import { canEditContent } from '../lib/ownership.js';
import { CoauthorsPanel } from './admin/CoauthorsPanel';
import { PublisherImportsPanel } from './admin/PublisherImportsPanel';
import { StateNotice } from '../components/StateNotice';
import { AccessDeniedPage } from './AccessDeniedPage';
import type { AdminSection, CmsDataset, SectionsDocument, ViewerIdentity } from '../types';
import { SettingsPanel } from './admin/SettingsPanel';
import { EditorPage } from './admin/EditorPage';
import { GalleryAdmin } from './admin/GalleryAdmin';
import { VideosAdmin } from './admin/VideosAdmin';
import { DownloadsAdmin } from './admin/DownloadsAdmin';
import { TaxonomyAdmin } from './admin/TaxonomyAdmin';
import { AdminShell } from './admin/AdminShell';
import { AdminDashboard } from './admin/AdminDashboard';
import { MediaLibrary } from './admin/MediaLibrary';

function EditorialAdmin(props: {
  dataset: CmsDataset | null;
  loading?: boolean;
  identity: ViewerIdentity;
  section: AdminSection;
  onRefresh: () => void;
  settingsConfig: any;
  qdnName: string;
  siteId: string;
  remoteSettings: unknown;
  onSettingsPreview: (draft: unknown | null) => void;
  onSettingsPublished: (settings: unknown) => void;
  galleries: any[];
  hasVideos?: boolean;
  sections?: SectionsDocument | null;
  galleriesLoading: boolean;
  loadContent: any;
  initialEditorId?: string;
  notices?: React.ReactNode;
  /** Extra actions for the admin toolbar, such as update checks. */
  toolbarExtra?: React.ReactNode;
}) {
  const section = props.section;
  const editorFor = (contentType: 'post' | 'page', startNew: boolean) => (
    <EditorPage
      key={section + ':' + props.siteId}
      contentType={contentType}
      startNew={startNew ? contentType : undefined}
      identity={props.identity}
      name={props.qdnName}
      siteId={props.siteId}
      dataset={props.dataset}
      galleries={props.galleries}
      sections={props.sections || null}
      config={props.settingsConfig}
      loadContent={props.loadContent}
      onRefresh={props.onRefresh}
      initialId={props.initialEditorId}
    />
  );
  let screen: React.ReactNode = null;
  if (section === 'authors') screen = props.identity.owner ? <CoauthorsPanel identity={props.identity} onRefresh={props.onRefresh} /> : <p>Only the site owner can manage coauthors.</p>;
  else if (section === 'imports') screen = <PublisherImportsPanel identity={props.identity} siteId={props.siteId} onRefresh={props.onRefresh} />;
  else if (section === 'settings' || section === 'menus') screen = (
    <SettingsPanel
      view={section === 'menus' ? 'menus' : 'general'}
      pages={props.dataset ? props.dataset.pages : []}
      hasGalleries={props.galleries.length > 0}
      hasVideos={props.hasVideos}
      config={props.settingsConfig}
      identity={props.identity}
      qdnName={props.qdnName}
      siteId={props.siteId}
      remoteSettings={props.remoteSettings}
      onPreview={props.onSettingsPreview}
      onPublished={props.onSettingsPublished}
    />
  );
  else if (section === 'editor' || section === 'post-new') screen = editorFor('post', section === 'post-new');
  else if (section === 'pages' || section === 'page-new') screen = editorFor('page', section === 'page-new');
  else if (section === 'taxonomy' || section === 'categories' || section === 'tags') screen = (
    <TaxonomyAdmin
      only={section === 'tags' ? 'tags' : 'categories'}
      identity={props.identity}
      name={props.qdnName}
      siteId={props.siteId}
      deployment={props.settingsConfig ? props.settingsConfig.deployment : undefined}
      dataset={props.dataset}
      onRefresh={props.onRefresh}
    />
  );
  else if (section === 'galleries') screen = (
    <GalleryAdmin
      identity={props.identity}
      name={props.qdnName}
      siteId={props.siteId}
      dataset={props.dataset}
      galleries={props.galleries}
      onRefresh={props.onRefresh}
    />
  );
  else if (section === 'videos' || section === 'downloads') {
    const Screen = section === 'videos' ? VideosAdmin : DownloadsAdmin;
    screen = <Screen key={section} identity={props.identity} name={props.qdnName} siteId={props.siteId} deployment={props.settingsConfig ? props.settingsConfig.deployment : undefined} onRefresh={props.onRefresh} />;
  }
  else if (section === 'media') screen = <MediaLibrary identity={props.identity} name={props.qdnName} siteId={props.siteId} deployment={props.settingsConfig ? props.settingsConfig.deployment : undefined} dataset={props.dataset} galleries={props.galleries} onRefresh={props.onRefresh} />;
  else screen = <AdminDashboard dataset={props.dataset} loading={props.loading} identity={props.identity} onRefresh={props.onRefresh} />;

  return (
    <AdminShell
      identity={props.identity}
      section={section}
      siteTitle={props.settingsConfig?.site?.title || (props.dataset ? props.dataset.site.title : '')}
      notices={props.notices}
      toolbarExtra={props.toolbarExtra}
    >
      {screen}
    </AdminShell>
  );
}

export function AdminPage(props: {
  dataset: CmsDataset | null;
  loading?: boolean;
  identity: ViewerIdentity | null;
  identityLoading: boolean;
  identityNotice: string;
  section?: AdminSection;
  onRefresh: () => void;
  /** @deprecated Adoption was removed; kept optional for old embeddings only. */
  adoptionQueue?: any[];
  /** @deprecated */
  onAdopt?: (items: any[]) => any;
  /** @deprecated */
  onRemove?: (key: string) => void;
  /** @deprecated */
  onAuthorize?: () => Promise<{ ok: boolean; message: string }>;
  settingsConfig?: any;
  qdnName?: string;
  siteId?: string;
  remoteSettings?: unknown;
  onSettingsPreview?: (draft: unknown | null) => void;
  onSettingsPublished?: (settings: unknown) => void;
  galleries?: any[];
  sections?: SectionsDocument | null;
  galleriesLoading?: boolean;
  hasVideos?: boolean;
  loadContent?: any;
  initialEditorId?: string;
  onConnectOwner?: () => void;
  onRetryIdentity?: () => void;
  notices?: React.ReactNode;
  /** Extra actions for the admin toolbar, such as update checks. */
  toolbarExtra?: React.ReactNode;
}) {
  if (props.identityLoading) {
    return <div className="wpa-login"><div className="wpa-login__box"><StateNotice state="loading" title="Checking QDN name ownership..." message="If Qortal Hub asks for your permission, allow it there. Administration opens for the verified on-chain owner and approved coauthors." /></div></div>;
  }
  const owner = canEditContent(props.identity);
  if (!owner) {
    return (
      <div className="wpa-login"><div className="wpa-login__box">
        {props.notices}
        <AccessDeniedPage
          identity={props.identity}
          notice={props.identityNotice}
          busy={props.identityLoading}
          onConnect={props.onConnectOwner}
          onRetry={props.onRetryIdentity}
        />
        <p className="wpa-login__back"><a href="#/">← Go to the site</a></p>
      </div></div>
    );
  }
  return (
    <EditorialAdmin
      dataset={props.dataset}
      loading={props.loading}
      identity={props.identity as ViewerIdentity}
      section={props.section || 'overview'}
      onRefresh={props.onRefresh}
      settingsConfig={props.settingsConfig || { site: {}, navigation: [], theme: { colors: {} } }}
      qdnName={props.identity?.qdnName || props.qdnName || ''}
      siteId={props.siteId || (props.dataset ? props.dataset.site.id : 'site')}
      remoteSettings={props.remoteSettings || null}
      onSettingsPreview={props.onSettingsPreview || (() => undefined)}
      onSettingsPublished={props.onSettingsPublished || (() => undefined)}
      galleries={props.galleries || []}
      sections={props.sections || null}
      galleriesLoading={Boolean(props.galleriesLoading)}
      hasVideos={props.hasVideos}
      loadContent={props.loadContent || (async () => { throw new Error('Content loading is unavailable.'); })}
      initialEditorId={props.initialEditorId}
      notices={props.notices}
      toolbarExtra={props.toolbarExtra}
    />
  );
}


