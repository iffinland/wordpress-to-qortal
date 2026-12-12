/**
 * The video gallery. Resource: DOCUMENT / <name> / qms-cms-videos. Each entry
 * points to a VIDEO resource: uploaded here, or already on QDN (also Q-Tube).
 */
import { isoDate, plainText, resourceRef } from './siteCatalog.js';
import { escapeHtml } from './text.js';
import { parseQortalLink, sanitizeQortalHref } from './links.js';
import { readRemoteJson } from './publish.js';
import { safeFileName } from './attachments.js';
import { slugify } from './slug.js';

function normalizeVideo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const video = resourceRef(raw.video, ['VIDEO']);
  const title = plainText(raw.title, 160);
  const id = plainText(raw.id, 80);
  if (!video || !title || !id) return null;
  return {
    id, title,
    slug: slugify(raw.slug || title) || id,
    description: plainText(raw.description, 5000),
    playlist: plainText(raw.playlist, 60),
    date: isoDate(raw.date) || isoDate(raw.createdAt),
    video: {
      ...video,
      filename: safeFileName(raw.video.filename || 'video.mp4'),
      size: Number(raw.video.size) > 0 ? Number(raw.video.size) : 0,
      mime: plainText(raw.video.mime, 60),
      sha256: /^[a-f0-9]{64}$/.test(String(raw.video.sha256 || '')) ? raw.video.sha256 : ''
    },
    poster: resourceRef(raw.poster, ['IMAGE', 'THUMBNAIL']),
    createdAt: isoDate(raw.createdAt),
    updatedAt: isoDate(raw.updatedAt)
  };
}

export const VIDEOS = { schema: 'qms-cms-videos@1', identifier: 'qms-cms-videos', list: 'videos', label: 'Video', normalize: normalizeVideo };

export function playlistsOf(videos) {
  return [...new Set(videos.map((video) => video.playlist).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function filterVideos(videos, { query = '', playlist = '', sort = 'newest' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const direction = sort === 'oldest' ? 1 : -1;
  return videos
    .filter((video) => !playlist || video.playlist === playlist)
    .filter((video) => { const text = (video.title + ' ' + video.description + ' ' + video.playlist).toLowerCase(); return words.every((word) => text.includes(word)); })
    .sort((a, b) => direction * (Date.parse(a.date || '') - Date.parse(b.date || '') || 0));
}

/** Plain text as paragraphs with working links. The result still passes the sanitizer. */
export function descriptionHtml(text) {
  const linked = (part) => part.split(/((?:https?|qortal):\/\/[^\s<>"]+)/g).map((piece, index) => {
    if (index % 2 === 0) return escapeHtml(piece);
    const href = piece.replace(/[.,;:!?)]+$/, '');
    const safe = href.startsWith('qortal:') ? sanitizeQortalHref(href) : href;
    return (safe ? '<a href="' + escapeHtml(safe) + '">' + escapeHtml(href) + '</a>' : escapeHtml(href)) + escapeHtml(piece.slice(href.length));
  }).join('');
  return String(text || '').split(/\n{2,}/).filter((part) => part.trim())
    .map((part) => '<p>' + part.trim().split('\n').map(linked).join('<br>') + '</p>').join('');
}

/**
 * Find the video behind a pasted link: qortal://VIDEO/<name>/<identifier>, or a
 * Q-Tube page, whose metadata document names the video.
 */
export async function resolveVideoLink(link, read = readRemoteJson) {
  const parsed = parseQortalLink(link);
  if (!parsed) throw new Error('Paste a full Qortal link, for example qortal://APP/Q-Tube/video/Name/qtube_vid_…');
  const segments = parsed.path.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
  if (parsed.service === 'VIDEO' && segments[0]) {
    const ref = resourceRef({ service: 'VIDEO', name: parsed.name, identifier: segments[0] }, ['VIDEO']);
    if (ref) return { video: ref, title: '', description: '' };
  }
  const at = segments.indexOf('video');
  if (parsed.service === 'APP' && /^q-tube$/i.test(parsed.name) && at >= 0 && segments[at + 2]) {
    const data = await read('DOCUMENT', segments[at + 1], segments[at + 2]);
    const ref = resourceRef(data && data.videoReference, ['VIDEO']);
    if (!ref) throw new Error('Q-Tube has no readable record for this video. It may still be loading from QDN; try again in a moment.');
    return {
      video: { ...ref, filename: safeFileName(data.filename), size: Number(data.fileSize) || 0, mime: plainText(data.videoType, 60) },
      title: plainText(data.title, 160), description: plainText(data.fullDescription, 5000)
    };
  }
  throw new Error('This link does not lead to one video. Copy the link from the video page in Q-Tube, or use qortal://VIDEO/Name/identifier.');
}
