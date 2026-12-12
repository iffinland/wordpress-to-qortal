import { remapAttachmentIdentifiers } from '../attachmentPublication.js';
/**
 * Cross-publication plan builder.
 *
 * Turns the owner's optional destination checkboxes into concrete, derived QDN
 * resources that join the SAME `PUBLISH_MULTIPLE_QDN_RESOURCES` batch as the CMS
 * post. Nothing here publishes: the editor shows the complete plan in the
 * existing confirmation dialog, and `publishBatch` performs the single
 * owner-approved write.
 *
 * Safety properties:
 *   - every destination identifier is deterministic from site + post slug, so a
 *     retry overwrites the same coordinate instead of creating a duplicate;
 *   - a destination whose remote document is already byte-identical is marked
 *     `reused` and excluded from the batch (no extra fee);
 *   - the Q-Tube video is referenced, never re-uploaded: the VIDEO attachment is
 *     already part of the batch or already READY;
 *   - an invalid destination aborts before any signature request.
 */

import { readRemoteJson } from '../publish.js';
import { stableStringify } from '../settings.js';
import { stripHtml } from '../text.js';
import { stableToken } from './ids.js';
import {
  buildQTubeResource,
  qtubeMetadataIdentifierForVideo,
  qtubeVideoIdentifier,
  QTUBE_PLAYABLE_EXTENSIONS
} from './qtube.js';
import {
  CROSSPOST_RECORD_IDENTIFIER,
  crossPostEntry,
  mergeCrossPostRecord,
  readCrossPostRecord
} from './record.js';
import {
  buildSubwireArticle,
  buildSubwireResource,
  fallbackSubwireCover,
  isSubwireRenderableArticle,
  markdownFromHtml,
  subwireArticleByteLength,
  subwireArticleIdentifier,
  SUBWIRE_ARTIFACT_PAYLOAD_CAP_BYTES
} from './subwire.js';
import {
  buildQuitterAnnouncement,
  buildQuitterResource,
  quitterAnnouncementProblem,
  quitterPostIdentifier,
  QUITTER_TEXT_LIMIT
} from './quitter.js';

export const CROSS_PUBLISH_DESTINATIONS = Object.freeze(['qtube', 'subwire', 'quitter']);

export const CROSS_PUBLISH_LABELS = Object.freeze({
  qtube: 'Q-Tube',
  subwire: 'Subwire',
  quitter: 'Quitter'
});

export const EMPTY_CROSS_PUBLISH_SELECTIONS = Object.freeze({
  qtube: false,
  subwire: false,
  quitter: false
});

/**
 * Full qortal:// address of a route of this site, for use in other apps.
 *
 * The part after the site name starts with "index.html", never with "#" or
 * "?". An ordinary link in a Q-App goes through the node's q-apps.js, which
 * asks whether the first part is a resource identifier. "#" is lost from that
 * question, the node answers for the site itself, and the link then opens
 * "?identifier=#" (404).
 *
 * With a non-default identifier the route goes into `go` (see
 * openLinkedRoute): Hub reads everything after "?identifier=" as its value,
 * and a fragment before it would hide the identifier from the node.
 * @param {{ deployment?: any, name?: string, route?: string }} [options] route: "#/posts/my-post"
 */
export function buildSiteUrl({ deployment = null, name = '', route = '#/' } = {}) {
  const service = deployment && deployment.service === 'WEBSITE' ? 'WEBSITE' : 'APP';
  const siteName = (deployment && deployment.name) || name;
  if (!siteName) throw new Error('The CMS site name is unknown, so a public link cannot be built.');
  const identifier = deployment && deployment.identifier && deployment.identifier !== 'default' ? String(deployment.identifier) : '';
  const base = 'qortal://' + service + '/' + encodeURIComponent(siteName) + '/index.html';
  return identifier
    ? base + '?identifier=' + encodeURIComponent(identifier) + '&go=' + encodeURIComponent(route.replace(/^#\//, ''))
    : base + route;
}

/**
 * Address of one post, page or video of this site.
 * @param {{ deployment?: any, name?: string, slug?: string, section?: 'posts' | 'pages' | 'videos' }} [options]
 */
export function buildSitePostUrl({ deployment = null, name = '', slug = '', section = 'posts' } = {}) {
  return buildSiteUrl({ deployment, name, route: '#/' + section + '/' + encodeURIComponent(String(slug || '')) });
}

function defaultReadRemote(service, name, identifier) {
  return readRemoteJson(service, name, identifier);
}

function isIdenticalRemote(remote, document) {
  if (!remote || typeof remote !== 'object') return false;
  try {
    return stableStringify(remote) === stableStringify(document);
  } catch {
    return false;
  }
}

function asText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function excerptFor(draft) {
  const explicit = asText(stripHtml(draft && draft.excerpt ? draft.excerpt : ''));
  if (explicit) return explicit;
  return asText(stripHtml(draft && draft.html ? draft.html : '')).slice(0, 300);
}

async function destinationReused({ service, name, identifier, document, readRemote }) {
  const remote = await readRemote(service, name, identifier);
  return isIdenticalRemote(remote, document);
}

/**
 * Build every selected destination.
 *
 * @param {object} input
 * @param {any} input.draft              editor draft (title, html, excerpt, slug)
 * @param {string} input.name            QDN publishing name
 * @param {string} input.siteId          canonical site id
 * @param {string} input.siteTitle       site title (fallback cover)
 * @param {string} input.publisherName   QDN name written into Subwire/Quitter payloads
 * @param {string} input.postUrl         public CMS post URL for the announcement
 * @param {(route: string) => string} [input.siteUrl] full address of a "#/" link inside the text
 * @param {any} input.video              { service, name, identifier, filename, mime, size }
 * @param {any[]} [input.videos]         every eligible video; overrides input.video when non-empty
 * @param {any} input.cover              Subwire cover { name, src, kind }
 * @param {{qtube?: boolean, subwire?: boolean, quitter?: boolean}} input.selections
 * @param {string} [input.quitterText]   owner-edited announcement text
 * @param {number} [input.timestamp]
 * @param {string} [input.accent]
 * @param {Function} [input.readRemote]  injected read for tests
 * @returns {Promise<{entries: any[], resources: any[], warnings: string[], announcement: string}>}
 */
export async function buildCrossPublishPlan(input) {
  const {
    draft,
    name,
    siteId,
    siteTitle = '',
    publisherName = '',
    postUrl = '',
    siteUrl = undefined,
    video = null,
    videos: suppliedVideos = [],
    cover = null,
    selections = EMPTY_CROSS_PUBLISH_SELECTIONS,
    quitterText = '',
    timestamp = Date.now(),
    accent = '#1f2937',
    readRemote = defaultReadRemote
  } = input || {};

  if (!draft || !String(draft.title || '').trim()) throw new Error('A title is required before cross-publishing.');
  const slug = String(draft.slug || '').trim();
  if (!slug) throw new Error('A final slug is required before cross-publishing.');
  let html = String(draft.html || '');
  const now = Number(timestamp) || Date.now();
  const postKey = String(draft.id || slug);
  const seedBase = String(siteId || '') + '|post:' + postKey;
  const rawRecord = selections.quitter ? await readRemote('DOCUMENT', name, CROSSPOST_RECORD_IDENTIFIER) : null;
  const { record } = readCrossPostRecord(rawRecord, siteId);
  const entries = [];
  const resources = [];
  const warnings = [];
  let announcement = '';

  const inputVideos = Array.isArray(suppliedVideos) && suppliedVideos.length ? suppliedVideos : (video ? [video] : []);
  const videoList = [...new Map(inputVideos.map(item => [item.name + '/' + item.identifier, item])).values()];
  const videoMoves = [];
  if (selections.qtube) {
    if (!videoList.length) {
      throw new Error('Q-Tube publication needs an eligible video attachment (' + QTUBE_PLAYABLE_EXTENSIONS.join(', ') + '). Attach a video to the post or clear the Q-Tube option.');
    }
    const token = await stableToken(seedBase + '|qtube');
    for (let index = 0; index < videoList.length; index += 1) {
      const current = videoList[index];
      const target = qtubeVideoIdentifier(token, videoList.length > 1 ? index + 1 : 0);
      if (current.identifier !== target) videoMoves.push({ from: current.identifier, to: target, filename: current.filename, size: Number(current.size) || 0 });
    }
    html = remapAttachmentIdentifiers(html, videoMoves);
    for (let index = 0; index < videoList.length; index += 1) {
      const current = videoList[index];
      const videoIdentifier = qtubeVideoIdentifier(token, videoList.length > 1 ? index + 1 : 0);
      const identifier = qtubeMetadataIdentifierForVideo(videoIdentifier);
      const resource = buildQTubeResource({
        title: draft.title,
        plainDescription: excerptFor(draft),
        htmlDescription: html,
        video: { ...current, identifier: videoIdentifier, name: current.name || name, service: 'VIDEO' },
        token,
        videoIdentifier
      });
      const reused = await destinationReused({
        service: resource.service, name, identifier: resource.identifier, document: resource.document, readRemote
      });
      entries.push({
        id: index === 0 ? 'qtube' : 'qtube-' + (index + 1),
        label: CROSS_PUBLISH_LABELS.qtube,
        service: 'DOCUMENT',
        identifier,
        document: resource.document,
        reused,
        summary: reused
          ? 'Q-Tube metadata is already published with identical content; the video is reused.'
          : 'Q-Tube metadata references the VIDEO resource at ' + (current.name || name) + ' / ' + videoIdentifier
            + ' (published once under the Q-Tube identifier convention).'
      });
      if (!reused) resources.push(resource);
    }
  }

  if (selections.subwire) {
    const markdown = markdownFromHtml(html, { postUrl, siteUrl, noun: draft.type === 'page' ? 'page' : 'post' });
    if (!markdown) throw new Error('Subwire publication needs a non-empty post body.');
    const token = await stableToken(seedBase + '|subwire');
    const identifier = await subwireArticleIdentifier(token);
    let chosenCover = cover && cover.src ? cover : fallbackSubwireCover({ title: draft.title, siteTitle, accent });
    let article = buildSubwireArticle({
      title: draft.title,
      subtitle: excerptFor(draft),
      markdown,
      cover: chosenCover,
      timestamp: now,
      name: publisherName || name
    });
    let size = subwireArticleByteLength(article);
    if (size > SUBWIRE_ARTIFACT_PAYLOAD_CAP_BYTES && chosenCover.kind !== 'generated') {
      chosenCover = fallbackSubwireCover({ title: draft.title, siteTitle, accent });
      article = buildSubwireArticle({
        title: draft.title,
        subtitle: excerptFor(draft),
        markdown,
        cover: chosenCover,
        timestamp: now,
        name: publisherName || name
      });
      size = subwireArticleByteLength(article);
      warnings.push('The featured image was too large for Subwire discovery, so a generated cover was used.');
    }
    if (size > SUBWIRE_ARTIFACT_PAYLOAD_CAP_BYTES) {
      throw new Error('The Subwire article would be ' + size + ' bytes, above the 4 MiB discovery limit. Shorten the post before cross-publishing.');
    }
    if (!isSubwireRenderableArticle(article)) throw new Error('The generated Subwire article is not valid.');
    const resource = buildSubwireResource({ article, identifier });
    const reused = await destinationReused({
      service: resource.service, name, identifier, document: resource.document, readRemote
    });
    entries.push({
      id: 'subwire',
      label: CROSS_PUBLISH_LABELS.subwire,
      service: 'DOCUMENT',
      identifier,
      document: resource.document,
      reused,
      summary: reused
        ? 'The Subwire article is already published with identical content.'
        : 'Subwire essay with ' + (chosenCover.kind === 'generated' ? 'a generated cover (no featured image was embeddable)' : 'the featured image embedded as a data URL') + '.'
    });
    if (!reused) resources.push(resource);
  }

  if (selections.quitter) {
    const text = String(quitterText || '').trim() || buildQuitterAnnouncement({
      title: draft.title,
      excerpt: excerptFor(draft),
      postUrl,
      limit: QUITTER_TEXT_LIMIT
    });
    const problem = quitterAnnouncementProblem(text, QUITTER_TEXT_LIMIT);
    if (problem) throw new Error(problem);
    announcement = text;
    const token = await stableToken(seedBase + '|quitter');
    const identifier = await quitterPostIdentifier(token);
    const remembered = crossPostEntry(record, postKey);
    const remote = await readRemote('DOCUMENT', name, identifier);
    if ((remembered && remembered.quitter) || remote) {
      entries.push({
        id: 'quitter',
        label: CROSS_PUBLISH_LABELS.quitter,
        service: 'DOCUMENT',
        identifier,
        document: null,
        reused: true,
        summary: 'This post was already announced on Quitter. The announcement is never repeated on edits.'
      });
    } else {
      const resource = buildQuitterResource({ text, name: publisherName || name, timestamp: now, identifier });
      entries.push({
        id: 'quitter',
        label: CROSS_PUBLISH_LABELS.quitter,
        service: 'DOCUMENT',
        identifier,
        document: resource.document,
        reused: false,
        summary: 'One public Quitter post that links to this CMS post (' + text.length + ' characters).'
      });
      resources.push(resource);
    }
  }

  // The record exists so that a post is announced on Quitter only once, even
  // after the announcement itself was removed. Q-Tube and Subwire resources are
  // always found by their fixed identifiers, so they alone need no extra write.
  if (entries.some((entry) => entry.id === 'quitter' && !entry.reused)) {
    resources.push({
      stage: 'crosspost-record',
      service: 'DOCUMENT',
      identifier: CROSSPOST_RECORD_IDENTIFIER,
      document: mergeCrossPostRecord(record, {
        postId: postKey,
        qtube: entries.filter((entry) => entry.id.startsWith('qtube')).map((entry) => entry.identifier),
        subwire: (entries.find((entry) => entry.id === 'subwire') || {}).identifier || null,
        quitter: (entries.find((entry) => entry.id === 'quitter') || {}).identifier || null,
        timestamp: now
      }),
      title: 'Cross-post record for ' + name,
      description: 'Which optional Q-Tube, Subwire and Quitter resources were published from this CMS site.'
    });
  }

  return { entries, resources, warnings, announcement, videoMoves };
}
