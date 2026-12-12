import test from 'node:test';
import assert from 'node:assert/strict';
import { HostRateLimiter, parseRetryAfter } from '../../lib/media/rate-limit.js';

const reply = (status, headers = {}) => ({ response: new Response(null, { status, headers }) });
const FAST = { baseDelayMs: 20, maxDelayMs: 2000, spacingMs: 0 };
const URL_A = 'https://media.example.org/a.mp3';

test('Retry-After is read as seconds or as a date', () => {
  assert.equal(parseRetryAfter('3'), 3000);
  assert.equal(parseRetryAfter('Sat, 12 Dec 2026 10:00:30 GMT', Date.parse('2026-12-12T10:00:00Z')), 30_000);
  assert.equal(parseRetryAfter(null), null);
  assert.equal(parseRetryAfter('soon'), null);
});

test('waits as long as the website asks, then continues', async () => {
  const waits = []; let resumed = 0; let calls = 0;
  const limiter = new HostRateLimiter({ ...FAST, onWait: (event) => waits.push(event), onResume: () => { resumed += 1; } });
  const started = Date.now();
  const result = await limiter.run(URL_A, {}, async () => (calls += 1) === 1 ? reply(429, { 'retry-after': '1' }) : reply(200));
  assert.equal(result.response.status, 200);
  assert.ok(Date.now() - started >= 990);
  assert.deepEqual(waits, [{ host: 'media.example.org', waitMs: 1000 }]);
  assert.equal(resumed, 1);
});

test('waits grow without Retry-After, then the website counts as limiting for every file', async () => {
  const waits = []; let calls = 0;
  const limiter = new HostRateLimiter({ ...FAST, maxWaits: 3, onWait: ({ waitMs }) => waits.push(waitMs) });
  const send = async () => { calls += 1; return reply(429); };
  const first = {};
  const result = await limiter.run(URL_A, first, send);
  first.release();
  assert.equal(result.rateLimited, true);
  assert.deepEqual(waits, [20, 40, 80]);
  assert.equal(calls, 4);
  assert.equal((await limiter.run('https://media.example.org/b.mp3', {}, send)).rateLimited, true);
  assert.equal(calls, 4, 'no more requests to a website that is still limiting');
  assert.equal((await limiter.run('https://other.example.org/b.mp3', {}, async () => reply(200))).response.status, 200);
});

test('a wait longer than the maximum is not sat out', async () => {
  const result = await new HostRateLimiter(FAST).run(URL_A, {}, async () => reply(429, { 'retry-after': '3600' }));
  assert.equal(result.rateLimited, true);
  assert.ok(result.retryAfterMs > 3_500_000);
});

test('parallel downloads share one wait and then go one at a time', async () => {
  let waits = 0; let calls = 0; let open = 0; let mostOpen = 0;
  const limiter = new HostRateLimiter({ ...FAST, onWait: () => { waits += 1; } });
  await Promise.all(Array.from({ length: 4 }, async () => {
    const lease = {};
    await limiter.run(URL_A, lease, async () => {
      const limited = (calls += 1) <= 4;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return limited ? reply(429) : reply(200);
    });
    open += 1; mostOpen = Math.max(mostOpen, open);
    await new Promise((resolve) => setTimeout(resolve, 10));
    open -= 1; lease.release?.();
  }));
  assert.equal(waits, 1);
  assert.equal(calls, 8);
  assert.equal(mostOpen, 1);
});

test('cancelling ends a wait at once', async () => {
  const controller = new AbortController();
  const limiter = new HostRateLimiter({ ...FAST, baseDelayMs: 2000, signal: controller.signal, onWait: () => setTimeout(() => controller.abort(), 10) });
  const started = Date.now();
  await limiter.run(URL_A, {}, async () => controller.signal.aborted ? { error: { code: 'CANCELLED' } } : reply(429));
  assert.ok(Date.now() - started < 1000);
});
