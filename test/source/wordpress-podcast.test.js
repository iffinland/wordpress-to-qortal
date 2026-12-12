import test from 'node:test';
import assert from 'node:assert/strict';
import { createWordPressAdapter } from '../../lib/source/wordpress/index.js';
import { parsePodcastFeed, podcastAudioHtml } from '../../lib/source/wordpress/podcast.js';
import { startWordpressFixtureServer } from '../../test-support/wordpress/fixtureServer.js';
import { startPhase3, makePost, dataWithPosts } from '../../test-support/phase3/helpers.js';
import { WorkflowService } from '../../lib/engine/workflow.js';

const rss = (items, itunes = true) => '<?xml version="1.0"?><rss version="2.0"' + (itunes ? ' xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"' : '') + '><channel><title>Site</title><link>https://example.org</link>'
  + items.map((item) => '<item><link>https://elsewhere.example/x-' + item.id + '/</link><guid isPermaLink="false">https://example.org/?p=' + item.id + '</guid>' + (item.audio ? '<enclosure url="' + item.audio + '" length="9" type="audio/mpeg" />' : '') + '</item>').join('') + '</channel></rss>';
const posts = (count) => Array.from({ length: count }, (_, index) => makePost(count - index));
const audioOf = (id) => 'https://example.org/mp3/show-' + id + '.mp3';

async function read(t, count, feed) {
  const server = await startWordpressFixtureServer({ data: dataWithPosts(posts(count)), feed });
  t.after(() => server.close());
  const session = await createWordPressAdapter().createSession({ config: { baseUrl: server.url } });
  session._podcast.wait = async () => {};
  const items = [];
  for await (const item of session.listContent({ contentTypes: ['post'], perPage: 100 })) items.push(item);
  return { server, session, items, feeds: server.requests.filter((entry) => !entry.path.startsWith('/wp-json')) };
}

test('reads audio enclosures only from a feed', () => {
  const feed = parsePodcastFeed(rss([{ id: 1, audio: audioOf(1) }, { id: 2 }]), 'https://example.org');
  assert.deepEqual(feed.items.map((item) => item.audio), [[audioOf(1)], []]);
  assert.equal(parsePodcastFeed('<html><body>No feed</body></html>', 'https://example.org'), null);
  const odd = '<rss><channel><item><enclosure url="javascript:alert(1)" type="audio/mpeg"/><enclosure url="https://example.org/a.jpg" type="image/jpeg"/></item></channel></rss>';
  assert.deepEqual(parsePodcastFeed(odd, 'https://example.org').items[0].audio, []);
});

test('adds the player once and escapes the address', () => {
  assert.equal(podcastAudioHtml([audioOf(1)], '<a href="http://example.org/mp3/show-1.mp3">MP3</a>'), '');
  assert.match(podcastAudioHtml(['https://example.org/a.mp3?x=1&y=2'], ''), /src="https:\/\/example\.org\/a\.mp3\?x=1&amp;y=2"/);
  assert.equal(podcastAudioHtml(undefined, ''), '');
});

test('follows the site feed and reads only the remaining posts one by one', async (t) => {
  const ids = posts(14).map((post) => post.id).sort((a, b) => b - a);
  const { items, session, feeds } = await read(t, 14, ({ page, id }) => id ? rss([{ id, audio: audioOf(id) }])
    : page === 1 ? rss(ids.slice(0, 10).map((entry) => ({ id: entry, audio: entry % 2 ? audioOf(entry) : null }))) : 404);
  for (const item of items) {
    const expected = ids.indexOf(item.raw.id) >= 10 || item.raw.id % 2;
    const document = session.normalizeContent(item);
    assert.deepEqual(document.media.audio.map((entry) => entry.resolved_url), expected ? [audioOf(item.raw.id)] : []);
    assert.equal(document.body.html.startsWith('<audio '), Boolean(expected));
    assert.doesNotMatch(document.body.text, /Podcast/);
  }
  assert.equal(feeds.length, 2 + 4);
});

test('a website without a podcast gets one feed request', async (t) => {
  for (const feed of [() => rss([{ id: 1 }], false), () => 404, () => '<html></html>']) {
    const { items, feeds, session } = await read(t, 12, feed);
    assert.equal(items.length, 12);
    assert.equal(feeds.length, 1);
    assert.ok(items.every((item) => !item.raw.qms_podcast_audio));
    assert.deepEqual(session.warnings(), []);
  }
});

test('an unreadable feed is a warning; a rate limit is waited for, then stops the scan', async (t) => {
  const broken = await read(t, 2, () => 500);
  assert.equal(broken.items.length, 2);
  assert.equal(broken.session.warnings()[0].code, 'PODCAST_FEED_UNAVAILABLE');
  const all = rss(posts(2).map((post) => ({ id: post.id, audio: audioOf(post.id) })));
  const limited = await read(t, 2, ({ attempt }) => attempt < 3 ? 429 : all);
  assert.ok(limited.items.every((item) => item.raw.qms_podcast_audio));
  await assert.rejects(read(t, 2, () => 429), (error) => error.code === 'SOURCE_RATE_LIMITED' && /Continue saved work/.test(error.message));
});

for (const mode of ['sample', 'archive']) {
  test('podcast audio reaches the publication package (' + mode + ')', async (t) => {
    let mediaUrl;
    const e = await startPhase3(t, {
      mediaServer: true,
      dataFactory: (urls) => { mediaUrl = urls.mediaUrl; return dataWithPosts([makePost(1)]); },
      // The fixture media server has its own port, which counts as another website.
      settings: { media: { allowExternalMedia: true } },
      wpOptions: { feed: () => rss([{ id: 1001, audio: mediaUrl + '/media/known/delta.mp3' }]) }
    });
    const workflow = new WorkflowService(e.handle);
    await workflow.preview({ mode, limit: 1, contentTypes: ['post'] });
    await workflow.promise;
    await workflow.prepare();
    await workflow.promise;
    const ready = await workflow.status();
    assert.equal(ready.status, 'ready', ready.error?.message);
    const { resources } = await e.handle.publication.get(ready.handoffId);
    assert.deepEqual(resources.filter((resource) => resource.kind === 'media').map((resource) => resource.service), ['AUDIO']);
  });
}
