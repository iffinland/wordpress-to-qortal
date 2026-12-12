import * as cheerio from 'cheerio';
import { SourceError, SOURCE_ERROR_CODES, throwIfAborted } from '../errors.js';

/**
 * Podcast audio of WordPress posts.
 *
 * Podcast plugins (PowerPress, Seriously Simple Podcasting and others) print
 * the audio player around the post, so the REST content does not contain it.
 * WordPress itself publishes the file as the RSS <enclosure> of the post. This
 * reads the newest posts from the site feed, ten at a time, and any other post
 * from its own feed.
 */

const AUDIO_FILE = /\.(?:mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i;
const MAX_RATE_LIMIT_WAITS = 3;
const MAX_RATE_LIMIT_WAIT_MS = 60_000;
// Posts read one by one before a site that answers with web pages is given up.
const MAX_UNREADABLE_POST_FEEDS = 3;

function linkKey(value) {
  try {
    const url = new URL(value);
    return url.hostname.replace(/^www\./i, '') + url.pathname.replace(/\/+$/, '') + (url.searchParams.get('p') ?? '');
  } catch {
    return '';
  }
}

function audioUrl(node, base) {
  const value = String(node.attr('url') ?? '').trim();
  try {
    const url = new URL(value, base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return /^audio\//i.test(node.attr('type') ?? '') || AUDIO_FILE.test(url.pathname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Parse an RSS document; null when the response is not a feed. */
export function parsePodcastFeed(xml, base) {
  const source = String(xml ?? '');
  if (!/<rss[\s>]/i.test(source.slice(0, 5000))) return null;
  const $ = cheerio.load(source, { xmlMode: true });
  const items = $('channel > item').toArray().map((element) => {
    const item = $(element);
    return {
      link: linkKey(item.children('link').first().text().trim()),
      id: Number(/[?&]p=(\d+)/.exec(item.children('guid').first().text())?.[1]) || null,
      audio: [...new Set(item.children('enclosure').toArray().map((node) => audioUrl($(node), base)).filter(Boolean))]
    };
  });
  return { items, podcast: /xmlns:itunes=/i.test(source) || items.some((item) => item.audio.length > 0) };
}

export class PodcastAudio {
  constructor({ client, warn, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
    this.client = client;
    this.warn = warn;
    this.wait = wait;
    this.byLink = new Map();
    this.byId = new Map();
    this.nextPage = 1;
    this.active = true;
    this.unreadable = 0;
  }

  async _feed(query, path, signal) {
    for (let waits = 0; ; waits += 1) {
      throwIfAborted(signal);
      try {
        const response = await this.client.request(path, { query, signal, allowStatuses: [404, 410], headers: { Accept: 'application/rss+xml, application/xml, text/xml' } });
        return response.status === 200 ? parsePodcastFeed(response.text, this.client.baseUrl) : null;
      } catch (error) {
        if (!(error instanceof SourceError) || error.code !== SOURCE_ERROR_CODES.RATE_LIMITED) throw error;
        const delay = error.retryAfterMs || 10_000 * 2 ** waits;
        // Going on without the audio would publish these posts incomplete, and
        // a later check would see them as changed. Stop; the scan can continue.
        if (waits >= MAX_RATE_LIMIT_WAITS || delay > MAX_RATE_LIMIT_WAIT_MS) {
          throw new SourceError(SOURCE_ERROR_CODES.RATE_LIMITED, 'The website is limiting requests (HTTP 429). Wait a few minutes, then choose Continue saved work.', {
            details: error.details, retryable: true, httpStatus: 429, retryAfterMs: error.retryAfterMs
          });
        }
        await this.wait(delay);
      }
    }
  }

  _remember(feed) {
    for (const item of feed.items) {
      if (item.link) this.byLink.set(item.link, item.audio);
      if (item.id) this.byId.set(item.id, item.audio);
    }
  }

  _find(post) {
    return this.byLink.get(linkKey(post.link)) ?? this.byId.get(Number(post.id)) ?? null;
  }

  /** Audio file addresses by post id for one page of posts. */
  async forPosts(posts, { signal = null } = {}) {
    const found = new Map();
    if (!this.active) return found;
    try {
      const pending = () => posts.filter((post) => post.status === 'publish' && this._find(post) === null);
      // The site feed lists the newest posts first, as the content pages do.
      // Continue it while it keeps reaching the posts that are asked for.
      while (this.nextPage > 0 && pending().length > 0) {
        const before = pending().length;
        const page = this.nextPage;
        const feed = await this._feed(page > 1 ? { paged: page } : {}, '/feed/', signal);
        if (page === 1 && !feed?.podcast) {
          this.active = false;
          return found;
        }
        if (!feed || feed.items.length === 0) {
          this.nextPage = 0;
          break;
        }
        this._remember(feed);
        this.nextPage = page + 1;
        if (pending().length === before) break;
      }
      for (const post of pending()) {
        const feed = await this._feed({ p: post.id, feed: 'rss2', withoutcomments: 1 }, '/', signal);
        if (feed) {
          this.unreadable = 0;
          this._remember(feed);
        } else {
          this.unreadable += 1;
          if (this.unreadable >= MAX_UNREADABLE_POST_FEEDS) {
            this.warn('PODCAST_AUDIO_INCOMPLETE', 'The website does not offer feeds for single posts, so podcast audio of older posts could not be found.', { postId: post.id });
            this.active = false;
            break;
          }
        }
      }
    } catch (error) {
      if (signal?.aborted || !(error instanceof SourceError) || [SOURCE_ERROR_CODES.CANCELLED, SOURCE_ERROR_CODES.RATE_LIMITED].includes(error.code)) throw error;
      // The feed is an addition: a website without a readable one still imports.
      this.active = false;
      this.warn('PODCAST_FEED_UNAVAILABLE', 'The website feed could not be read, so podcast audio was not looked up.', { code: error.code });
    }
    for (const post of posts) {
      const audio = this._find(post);
      if (audio?.length) found.set(Number(post.id), audio);
    }
    return found;
  }
}

function escapeAttribute(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Player and download link shown above the post, as the website shows them.
 * A file the content already uses is not added again.
 */
export function podcastAudioHtml(urls, html) {
  return (Array.isArray(urls) ? urls : []).filter((url) => {
    const path = new URL(url).pathname;
    let readable = path;
    try { readable = decodeURI(path); } catch { /* Keep the encoded path. */ }
    return !html.includes(path) && !html.includes(readable);
  }).map((url) => {
    const address = escapeAttribute(url);
    return '<audio controls="controls" preload="none" src="' + address + '"></audio>\n<p>Podcast: <a href="' + address + '">Download</a></p>\n';
  }).join('');
}
