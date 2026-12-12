/**
 * Website rate limits (HTTP 429, or 503 with Retry-After).
 *
 * The limit belongs to the website, not to one file. All downloads that share
 * a limiter therefore wait together, and once a website has answered with a
 * limit it gets one request at a time. A wait follows the website's own
 * Retry-After when it gives one, and grows otherwise.
 */
export const RATE_LIMIT_DEFAULTS = Object.freeze({
  baseDelayMs: 10_000,
  maxDelayMs: 5 * 60_000,
  // Unanswered waits in a row before the website counts as still limiting.
  maxWaits: 5,
  // Pause between two requests to a website that has limited us.
  spacingMs: 500
});

export function parseRetryAfter(value, now = Date.now()) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.round(Number(text) * 1000);
  const date = Date.parse(text);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

export function isRateLimited(response) {
  return response.status === 429 || (response.status === 503 && Boolean(response.headers.get('retry-after')));
}

function abortableWait(ms, signal) {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

export class HostRateLimiter {
  /** onWait({ host, waitMs }) runs when a wait starts; onResume({ host }) when the website answers again. */
  constructor({ signal = null, onWait = null, onResume = null, ...limits } = {}) {
    this.signal = signal;
    this.onWait = onWait;
    this.onResume = onResume;
    this.limits = { ...RATE_LIMIT_DEFAULTS, ...limits };
    this.hosts = new Map();
  }

  _host(url) {
    const name = new URL(url).hostname;
    if (!this.hosts.has(name)) {
      this.hosts.set(name, { name, limited: false, strikes: 0, strikeAt: 0, until: 0, exhausted: false, queue: Promise.resolve() });
    }
    return this.hosts.get(name);
  }

  _failure(host) {
    return { rateLimited: true, host: host.name, retryAfterMs: Math.max(0, host.until - Date.now()) };
  }

  /**
   * Run send() for one URL, waiting as long as the website asks. Returns the
   * response result, or { rateLimited, host, retryAfterMs } when the website
   * still limits after every wait. `lease` keeps a limited website's turn
   * until the caller releases it, so a whole file counts as one request.
   */
  async run(url, lease, send) {
    const host = this._host(url);
    for (;;) {
      if (host.limited && !lease.release) await this._takeTurn(host, lease);
      if (host.exhausted) return this._failure(host);
      await abortableWait(host.until - Date.now(), this.signal);
      const sentAt = Date.now();
      const result = await send();
      if (this.signal?.aborted || !result.response) return result;
      if (!isRateLimited(result.response)) {
        if (host.limited) {
          host.until = Math.max(host.until, Date.now() + this.limits.spacingMs);
          if (host.strikes > 0 && sentAt >= host.strikeAt) {
            host.strikes = 0;
            this.onResume?.({ host: host.name });
          }
        }
        return result;
      }
      const retryAfter = parseRetryAfter(result.response.headers.get('retry-after'));
      await result.response.body?.cancel().catch(() => {});
      this._strike(host, sentAt, retryAfter);
    }
  }

  _strike(host, sentAt, retryAfter) {
    // Requests already under way when the limit began are the same refusal.
    if (host.limited && sentAt < host.strikeAt) return;
    const now = Date.now();
    host.limited = true;
    host.strikes += 1;
    host.strikeAt = now;
    const waitMs = retryAfter || Math.min(this.limits.maxDelayMs, this.limits.baseDelayMs * 2 ** (host.strikes - 1));
    host.until = now + waitMs;
    if (host.strikes > this.limits.maxWaits || waitMs > this.limits.maxDelayMs) host.exhausted = true;
    else this.onWait?.({ host: host.name, waitMs });
  }

  async _takeTurn(host, lease) {
    const previous = host.queue;
    let release;
    host.queue = new Promise((resolve) => { release = resolve; });
    lease.release = release;
    await previous;
  }
}
