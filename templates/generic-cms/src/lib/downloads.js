/**
 * Programs and files offered for download, with their versions. A page shows
 * them through a download list block, so it is current after every new version
 * without editing the page. Resource: DOCUMENT / <name> / qms-cms-downloads.
 *
 * A list can also follow a release list that somebody publishes on QDN
 * (schema qms-update-registry@1). GitHub itself cannot be read here: a Q-App
 * may only connect to the node that serves it.
 */
import { attachmentIdentifier, extensionOf, safeFileName } from './attachments.js';
import { isoDate, isPublished, plainText, resourceRef } from './siteCatalog.js';
import { slugify } from './slug.js';

const webAddress = (value) => { try { const url = new URL(String(value || '')); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };

/** "Windows", "macOS", "Linux" or "Android", read from the file name. */
export function systemOf(filename, platform = '') {
  const name = String(filename).toLowerCase();
  const ext = extensionOf(name);
  const hint = platform.toLowerCase() || name;
  if (['exe', 'msi'].includes(ext) || /(^|[^a-z])win(dows|32|64)?([^a-z]|$)/.test(hint)) return 'Windows';
  if (['dmg', 'pkg'].includes(ext) || /(^|[^a-z])(mac|macos|osx|darwin)([^a-z]|$)/.test(hint)) return 'macOS';
  if (['deb', 'rpm', 'appimage'].includes(ext) || /(^|[^a-z])linux([^a-z]|$)/.test(hint)) return 'Linux';
  if (ext === 'apk') return 'Android';
  return platform === 'qortal-hub' ? 'Qortal Hub' : '';
}

export function normalizeDownloadFile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ref = resourceRef(raw, ['FILE', 'AUDIO', 'VIDEO']);
  const url = webAddress(raw.url);
  if (!ref && !url) return null;
  const filename = safeFileName(raw.filename || url.split('/').pop());
  return {
    ...(ref || { service: '', name: '', identifier: '' }), url, filename,
    system: plainText(raw.system, 40) || systemOf(filename),
    size: Number(raw.size) > 0 ? Number(raw.size) : 0,
    mime: plainText(raw.mime, 80),
    sha256: /^[a-f0-9]{64}$/.test(String(raw.sha256 || '')) ? raw.sha256 : ''
  };
}

function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = plainText(raw.id, 80);
  const title = plainText(raw.title, 120);
  if (!id || !title) return null;
  const releases = (Array.isArray(raw.releases) ? raw.releases : []).map((release) => ({
    id: plainText(release.id, 80) || plainText(release.version, 60),
    version: plainText(release.version, 60),
    date: isoDate(release.date),
    notes: plainText(release.notes, 3000),
    files: (Array.isArray(release.files) ? release.files : []).map(normalizeDownloadFile).filter(Boolean)
  })).filter((release) => release.version).sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));
  return { id, title, slug: slugify(raw.slug || title) || id, description: plainText(raw.description, 1000), releases, updatedAt: isoDate(raw.updatedAt) };
}

export const DOWNLOADS = { schema: 'qms-cms-downloads@1', identifier: 'qms-cms-downloads', list: 'projects', label: 'Download', normalize: normalizeProject };

/** A published release list in the shape of this site's own downloads. */
export function projectsFromRegistry(document) {
  if (!document || document.schema !== 'qms-update-registry@1' || !document.components || typeof document.components !== 'object') return null;
  return Object.entries(document.components).map(([id, part]) => normalizeProject({
    id, title: part.displayName || id,
    releases: [{
      version: part.version, date: part.releaseDate, notes: part.changelog && part.changelog.summary,
      files: (Array.isArray(part.artifacts) ? part.artifacts : []).map((file) => ({
        filename: file.name, size: file.bytes, sha256: file.sha256, url: file.url, system: systemOf(file.name, String(file.platform || ''))
      }))
    }]
  })).filter(Boolean);
}

/**
 * A file that a release list offers on the web may also be on QDN under this
 * site's name. Attachments are named by their SHA-256, so the same file is
 * found without any extra bookkeeping.
 */
export async function preferQdnCopies(project, siteName, published = isPublished) {
  if (!siteName) return project;
  return {
    ...project,
    releases: await Promise.all(project.releases.map(async (release) => ({
      ...release,
      files: await Promise.all(release.files.map(async (file) => {
        if (file.identifier || !file.sha256) return file;
        const identifier = attachmentIdentifier(file.sha256);
        return await published('FILE', siteName, identifier) ? { ...file, service: 'FILE', name: siteName, identifier } : file;
      }))
    })))
  };
}

const ID = /^[A-Za-z0-9_-]{1,80}$/;

/** Settings of a download list block, or null when they are not valid. */
export function normalizeDownloadBlock(raw) {
  const source = raw && raw.source === 'qdn' ? 'qdn' : 'site';
  const item = String((raw && raw.item) || '');
  if (item && !ID.test(item)) return null;
  if (source === 'site') return { source, item, name: '', identifier: '' };
  const ref = resourceRef({ service: 'DOCUMENT', name: raw.name, identifier: raw.identifier }, ['DOCUMENT']);
  // No list chosen yet: the editor keeps the block, a reader sees nothing.
  return { source, item, name: ref ? ref.name : '', identifier: ref ? ref.identifier : '' };
}
export const downloadBlockFromElement = (element) => normalizeDownloadBlock({
  source: element.getAttribute('data-source'), item: element.getAttribute('data-item'),
  name: element.getAttribute('data-name'), identifier: element.getAttribute('data-identifier')
});
export function downloadBlockAttributes(block) {
  const attrs = { class: 'qms-downloads', 'data-qms-downloads': '1', 'data-source': block.source };
  if (block.item) attrs['data-item'] = block.item;
  if (block.name) attrs['data-name'] = block.name;
  if (block.identifier) attrs['data-identifier'] = block.identifier;
  return attrs;
}
export const DOWNLOAD_BLOCK_DATA_ATTRIBUTES = ['data-qms-downloads', 'data-source', 'data-item', 'data-name', 'data-identifier'];

/** The layout behind "Start with a download page". Everything in it can be changed. */
export const DOWNLOAD_PAGE_HTML = '<p>Get the newest version here. Choose the file for your system.</p>'
  + '<div class="qms-downloads" data-qms-downloads="1" data-source="site">Downloads</div>'
  + '<h2>How to install</h2>'
  + '<h3>Windows</h3><p>Open the downloaded file and follow the steps.</p>'
  + '<h3>macOS</h3><p>Open the DMG file and drag the program to Applications.</p>'
  + '<h3>Linux</h3><p>Open the DEB file with your software installer, or make the AppImage file executable and start it.</p>'
  + '<h2>Check your file</h2><p>Every file has a SHA-256 checksum. Copy it and compare it with the checksum of the file on your computer. If they differ, do not open the file.</p>'
  + '<h2>Help</h2><p>Write here how people can reach you.</p>';
