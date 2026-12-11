/**
 * Migration Publisher opens a package of at most this many bytes (both the ZIP
 * file and its expanded contents). Desktop must never export a larger one.
 * Keep equal to MAX_ZIP_BYTES in viewer/src/publisher/handoff.ts.
 */
export const PUBLISHER_PACKAGE_LIMIT_BYTES = 512 * 1024 * 1024;

/** Room kept in each package for the site application bundle and indexes. */
export const PACKAGE_RESERVE_BYTES = 32 * 1024 * 1024;

/** Allowance per content item for its page payload and index entries. */
export const PACKAGE_ITEM_ALLOWANCE_BYTES = 512 * 1024;

/**
 * How many leading source keys fit in one package. `entries` gives, in key
 * order, the new media each key brings ({ hash, bytes }); media shared by
 * several items is counted once. Keys with nothing to publish cost nothing.
 * Returns { count, bytes, tooLarge } where tooLarge describes the first key
 * that does not fit even alone.
 */
export function fitPackage(keys, entries, { limit = PUBLISHER_PACKAGE_LIMIT_BYTES, reserve = PACKAGE_RESERVE_BYTES, perItem = PACKAGE_ITEM_ALLOWANCE_BYTES } = {}) {
  const byKey = new Map(entries.map((entry) => [entry.sourceKey, entry]));
  const seen = new Set();
  let bytes = reserve;
  let count = 0;
  for (const key of keys) {
    const entry = byKey.get(key);
    if (!entry) { count += 1; continue; }
    let added = perItem;
    const fresh = [];
    for (const media of entry.media ?? []) {
      if (seen.has(media.hash) || fresh.some((item) => item.hash === media.hash)) continue;
      fresh.push(media);
      added += media.bytes;
    }
    if (bytes + added > limit) {
      if (count === 0 || !keys.slice(0, count).some((candidate) => byKey.has(candidate))) {
        return { count: 0, bytes, tooLarge: { sourceKey: key, title: entry.title ?? null, bytes: added } };
      }
      break;
    }
    bytes += added;
    for (const media of fresh) seen.add(media.hash);
    count += 1;
  }
  return { count, bytes, tooLarge: null };
}
