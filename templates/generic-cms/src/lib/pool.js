/**
 * Run `worker` over `items` with at most `limit` operations in flight.
 * Unlike fixed batches, a slow cold QDN read does not hold back the next
 * reads. Results keep the order of `items`.
 */
export async function mapPool(items, limit, worker) {
  const list = Array.from(items);
  const results = new Array(list.length);
  let next = 0;
  const size = Math.max(1, Math.min(Number(limit) || 1, list.length));
  async function run() {
    while (next < list.length) {
      const index = next++;
      results[index] = await worker(list[index], index);
    }
  }
  await Promise.all(Array.from({ length: size }, run));
  return results;
}

/** Concurrent catalog reads: the node answers warm reads in milliseconds and
 * cold reads wait on peers, not on the browser. */
export const CATALOG_READ_CONCURRENCY = 10;
