export interface CmsNavigationItem {
  label: string;
  href: string;
  adminOnly?: boolean;
}

export interface CmsTheme {
  colors: {
    background: string;
    surface: string;
    surfaceAlt: string;
    text: string;
    muted: string;
    accent: string;
    accentText: string;
    border: string;
    danger: string;
    warning: string;
  };
  fontFamily: string;
  headingFontFamily: string;
  radius: string;
  maxWidth: string;
}

export interface CmsAppearance {
  /** Registered public template id; unknown values fall back to Default. */
  template?: string;
  /** Automatic menu links the owner removed, for example #/gallery. */
  hiddenMenuLinks?: string[];
}

export interface CmsTemplateConfig {
  schema: 'qms-cms-template-config@1';
  /** The exact QDN resource that hosts this runtime configuration. */
  deployment?: {
    service: 'APP' | 'WEBSITE';
    name: string;
    identifier: string;
  };
  site: {
    id: string;
    title: string;
    tagline: string;
    description: string;
    ownerName: string;
    publicAuthor: string;
    footerText: string;
  };
  content: {
    source: 'qdn' | 'fixture';
    manifestIdentifier: string;
    legacyManifestIdentifier: string;
    staleAfterDays: number;
    pageSize: number;
    excludedSources?: Array<{ legacyId?: string; sourceUrl?: string; reason?: string }>;
  };
  navigation: CmsNavigationItem[];
  theme: CmsTheme;
  /** Presentation-only template selection. CMS data and publishing are shared. */
  appearance?: CmsAppearance;
  admin: {
    qdnName: string;
    requireOwnerForImport: boolean;
  };
}

export interface QdnRef {
  service: string;
  name?: string;
  identifier: string;
}

export type CatalogState = 'loading' | 'ready' | 'empty' | 'partial' | 'stale' | 'error';

export interface CatalogNotice {
  code: string;
  level: 'info' | 'warning' | 'error';
  message: string;
}

export interface CmsTerm {
  id: string;
  name: string;
  slug: string;
  count?: number;
}

export interface CmsContentItem {
  id: string;
  type: 'post' | 'page';
  title: string;
  slug: string;
  status: string;
  excerpt: string;
  categoryIds: string[];
  tagIds: string[];
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
  contentRef: QdnRef | null;
  featuredImageRef: QdnRef | null;
  /** External featured-image URL when the body image is not a QDN resource. */
  featuredImageUrl?: string | null;
  featuredImageAlt?: string | null;
  featuredImageSource?: 'explicit' | 'body' | 'wordpress' | 'published' | null;
  contentHash: string | null;
  native?: boolean;
  collaborationPublisher?: string;
  collaborationVersion?: string;
  /** True when the imported item is shown through a CMS edit overlay. */
  edited?: boolean;
  sourceKind?: 'cms-authored' | 'wordpress-imported' | 'wordpress-overlay';
  originalSlug?: string | null;
  slugAliases?: string[];
  /** The original imported content ref, kept for conflict detection. */
  sourceContentRef?: QdnRef | null;
  overlay?: {
    entryKey: string;
    state: string;
    conflictState: 'clean' | 'open' | 'resolved' | string;
    baseSourceHash?: string | null;
    sourceAdapter?: string;
    sourceId?: number | null;
    sourceOldUrl?: string | null;
  };
  legacy?: {
    sourceId?: number | null;
    oldUrl?: string | null;
    file?: string | null;
    publicAuthor?: string | null;
  };
}

export interface CmsMediaRef {
  url: string;
  qdn: QdnRef | null;
  role?: string;
  alt?: string | null;
}

export interface CmsDataset {
  state: CatalogState;
  source: 'qms-cms' | 'qms-qdn' | 'cr-qdn' | 'error' | 'fixture';
  site: {
    id: string;
    title: string;
    tagline: string;
    description: string;
    ownerName: string;
    publicAuthor: string;
  };
  manifest: unknown;
  generatedAt: string | null;
  loadedAt: string;
  fromCache?: boolean;
  cachedAt?: string | null;
  /** True while further catalog stages (coauthors, direct QDN scan) are still loading. */
  loadingMore?: boolean;
  message?: string;
  notices: CatalogNotice[];
  availability: {
    posts: boolean;
    pages: boolean;
    categories: boolean;
    tags: boolean;
  };
  posts: CmsContentItem[];
  pages: CmsContentItem[];
  categories: CmsTerm[];
  tags: CmsTerm[];
  media: CmsMediaRef[];
  urls: {
    bySourceUrl: Record<string, QdnRef>;
  };
  nativeIndex?: unknown;
  editOverlay?: unknown;
}

export interface LoadedContent {
  item: CmsContentItem;
  title: string;
  slug: string;
  html: string;
  excerptHtml: string;
  author: string;
  publishedAt: string | null;
  modifiedAt: string | null;
  media: CmsMediaRef[];
  featuredImageRef?: QdnRef | null;
  featuredImageUrl?: string | null;
  featuredImageAlt?: string | null;
  featuredImageSource?: string | null;
  source: string;
}

export interface ViewerIdentity {
  role: 'owner' | 'coauthor' | 'reader';
  canEdit?: boolean;
  teamVerified?: boolean;
  siteName?: string;
  owner: boolean;
  address: string;
  name: string;
  names: string[];
  qdnName: string;
  bridgeAvailable: boolean;
  nameRecordStatus: 'verified' | 'unavailable' | 'mismatch' | 'none' | 'invalid';
  nameRecordSource?: 'node' | 'bridge' | '';
  nameRecordError?: string;
  action?: 'connect' | 'retry' | 'open-in-hub' | 'none';
  reason: string;
  message: string;
}

export interface AdoptionRecord {
  key: string;
  siteId: string;
  itemId: string;
  type: 'post' | 'page';
  slug: string;
  title: string;
  contentRef: QdnRef | null;
  sourceId: number | null;
  oldUrl: string | null;
  adoptedAt: string;
}

export type ArchiveRoute = {
  kind: 'archive';
  year?: number;
  month?: number;
  page: number;
};

export type AdminSection = 'authors' | 'imports' | 'overview' | 'settings' | 'editor' | 'post-new' | 'pages' | 'page-new' | 'galleries' | 'videos' | 'downloads' | 'taxonomy' | 'categories' | 'tags' | 'media' | 'menus';

export type AppRoute =
  | { kind: 'home' }
  | { kind: 'posts'; page: number }
  | { kind: 'post'; slug: string; q?: string }
  | { kind: 'page'; slug: string; q?: string; page?: number }
  | { kind: 'category'; slug: string; page: number }
  | { kind: 'tag'; slug: string; page: number }
  | ArchiveRoute
  | { kind: 'search'; query: string }
  | { kind: 'gallery'; slug?: string }
  | { kind: 'videos'; slug?: string }
  | { kind: 'admin'; section?: AdminSection; id?: string }
  | { kind: 'not-found' };

export interface QdnResourceRef { service: string; name: string; identifier: string }

export interface SiteVideo {
  id: string;
  slug: string;
  title: string;
  description: string;
  playlist: string;
  date: string;
  video: QdnResourceRef & { filename: string; size: number; mime: string; sha256: string };
  poster: QdnResourceRef | null;
  createdAt: string;
  updatedAt: string;
}

/** A file on QDN (service, name, identifier), on the web (url), or both. */
export interface DownloadFile extends QdnResourceRef { url: string; filename: string; system: string; size: number; mime: string; sha256: string }
export interface DownloadRelease { id: string; version: string; date: string; notes: string; files: DownloadFile[] }
export interface DownloadProject { id: string; slug: string; title: string; description: string; releases: DownloadRelease[]; updatedAt: string }
export interface DownloadBlock { source: 'site' | 'qdn'; item: string; name: string; identifier: string }

export interface GalleryImage {
  service: string;
  name: string;
  identifier: string;
  mimeType?: string | null;
  bytes?: number | null;
  sha256?: string | null;
  caption?: string;
  alt?: string;
  width?: number | null;
  height?: number | null;
}

export interface Gallery {
  id: string;
  slug: string;
  title: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  images: GalleryImage[];
}

export interface GalleryCatalog {
  schema: 'qms-cms-gallery@1';
  version: number;
  revision: number;
  site_id: string;
  updated_at: string | null;
  galleries: Gallery[];
}

export interface SectionsDocument {
  schema: string;
  version: number;
  revision: number;
  site_id: string;
  updated_at: string | null;
  sections: Array<{ slug: string; post_ids: string[] }>;
  home_hidden_ids: string[];
}

