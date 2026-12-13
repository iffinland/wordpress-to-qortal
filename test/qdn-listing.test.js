import test from 'node:test';
import assert from 'node:assert/strict';
import { LISTING_CATEGORIES, siteListing, splitTags, tagProblem } from '../lib/qdn-listing.js';

test('a listing keeps what Qortal keeps and leaves out empty fields', () => {
  assert.deepEqual(siteListing({ title: '  My\n site ', description: '', category: 'news', tags: '#one, two ,One' }),
    { title: 'My site', category: 'NEWS', tags: ['one', 'two'] });
  assert.deepEqual(siteListing({ title: 'Site', category: 'default.zip', tags: ['x'.repeat(21)] }), { title: 'Site' });
  assert.deepEqual(siteListing(), {});
});

test('long text is cut at whole characters within the byte limits', () => {
  const listing = siteListing({ title: 'õ'.repeat(60), description: '😀'.repeat(100) });
  assert.equal(listing.title, 'õ'.repeat(40));
  assert.equal(listing.description, '😀'.repeat(60));
});

test('tags are explained to the user instead of being dropped silently', () => {
  assert.equal(tagProblem('a, b, c, d, e'), '');
  assert.match(tagProblem('a, b, c, d, e, f'), /up to 5/);
  assert.match(tagProblem('x'.repeat(21)), /too long/);
  assert.deepEqual(splitTags(null), []);
  assert.equal(new Set(LISTING_CATEGORIES.map((entry) => entry.id)).size, 52);
});
