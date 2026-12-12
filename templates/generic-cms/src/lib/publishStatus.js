/**
 * Progress messages from Qortal Hub.
 *
 * While Hub publishes, it sends window messages with action PUBLISH_STATUS:
 * the parts of a file that were uploaded, a retry, and `processed` once the
 * node accepted the signed transaction. They are used for the progress display
 * and to start the read-back early. They are never proof of a publication:
 * only the read-back from QDN is. An older Hub sends none of them.
 */

function decoded(value) {
  const text = String(value ?? '');
  try { return decodeURIComponent(text); } catch { return text; }
}

const count = (value) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null);

/** @returns {{ service: string, name: string, identifier: string, chunks: number | null, totalChunks: number | null, retry: boolean, processed: boolean } | null} */
export function readPublishStatus(data) {
  if (!data || typeof data !== 'object' || data.action !== 'PUBLISH_STATUS') return null;
  const location = data.publishLocation;
  if (!location || typeof location !== 'object' || !location.service) return null;
  return {
    service: String(location.service),
    // Hub reports the name and identifier URI-encoded.
    name: decoded(location.name),
    identifier: decoded(location.identifier),
    chunks: data.chunks == null ? null : count(data.chunks),
    totalChunks: data.totalChunks == null ? null : count(data.totalChunks),
    retry: Boolean(data.retry),
    processed: data.processed === true
  };
}

/** Listen until the returned function is called. */
export function watchPublishStatus(onStatus) {
  if (typeof window === 'undefined' || !window.addEventListener) return () => undefined;
  const listener = (event) => {
    const status = readPublishStatus(event.data);
    if (status) onStatus(status);
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}

/** Apply one status message to a progress row. */
export function applyPublishStatus(row, status) {
  if (status.processed) return { ...row, retry: false, chunks: row.totalChunks ?? row.chunks, state: 'verifying' };
  return {
    ...row,
    state: 'sending',
    retry: status.retry,
    chunks: status.chunks ?? row.chunks ?? null,
    totalChunks: status.totalChunks ?? row.totalChunks ?? null
  };
}

const SENT = new Set(['verifying', 'remote-verified', 'reused']);
const VERIFIED = new Set(['remote-verified', 'reused']);
/** A small document takes about as long as a few megabytes of file. */
const RESOURCE_WEIGHT = 2 * 1024 * 1024;

function sentShare(row) {
  if (SENT.has(row.state)) return 1;
  if (row.state !== 'sending' || !row.totalChunks) return 0;
  // The last part is in, but the node still has to accept the transaction.
  return Math.min(1, (row.chunks || 0) / row.totalChunks) * 0.95;
}

/** Percent of one row, or null when there is nothing to measure. */
export function rowPercent(row) {
  return row.file && row.state === 'sending' && row.totalChunks ? Math.round(Math.min(1, (row.chunks || 0) / row.totalChunks) * 100) : null;
}

export function summarizeProgress(rows = []) {
  const weight = (row) => (row.file ? Number(row.size) || 0 : 0) + RESOURCE_WEIGHT;
  const total = rows.reduce((sum, row) => sum + weight(row), 0);
  const sent = rows.reduce((sum, row) => sum + weight(row) * sentShare(row), 0);
  return {
    total: rows.length,
    sent: rows.filter((row) => SENT.has(row.state)).length,
    verified: rows.filter((row) => VERIFIED.has(row.state)).length,
    // Rows already on QDN do not mean that the owner approved anything.
    started: rows.some((row) => row.state === 'sending' || row.state === 'verifying' || row.state === 'remote-verified'),
    percent: total ? Math.floor((sent / total) * 100) : 0
  };
}
