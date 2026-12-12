import { TEAM_ID, EDITOR_DOCUMENTS, editorialIdentifier, readEditorDocument, sameName } from './collaboration.js';
import { discoverHostedQdnName } from './qortal.js';
import { publishedFileMatches, verifyPublishedFile } from './fileVerification.js';
/**
 * Owner-guarded publication. Every function revalidates the active account
 * against the on-chain name owner immediately before writing. A submitted
 * transaction is never treated as success; exact QDN read-back is required.
 * Uncertain outcomes are parked as ambiguous and are never auto-resent.
 */

import {
  fetchQdnBytes,
  fetchQdnResource,
  fetchUnitFee,
  getQdnResourceStatus,
  publishQdnResource,
  publishQdnResources,
  revalidateViewerIdentity,
  sha256Hex,
  verifyPublishedBytes
} from './qortal.js';
import { stableStringify, integrityOf } from './settings.js';
import { readFileBytes } from './mediaBytes.js';
import { applyPublishStatus, watchPublishStatus } from './publishStatus.js';

const inFlight = new Map();
export const PENDING_SCHEMA = 'qms-cms-publish-pending@1';
export const PENDING_KEY = 'qms-cms-publish-pending@1';

function pendingStorage(storage) {
  return storage || (typeof localStorage === 'undefined' ? null : localStorage);
}

export function readPending(storage) {
  const target = pendingStorage(storage);
  if (!target) return [];
  try {
    const raw = target.getItem(PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return parsed && parsed.schema === PENDING_SCHEMA && Array.isArray(parsed.entries) ? parsed.entries : [];
  } catch {
    return [];
  }
}

function writePending(storage, entries) {
  const target = pendingStorage(storage);
  if (!target) return false;
  try {
    target.setItem(PENDING_KEY, JSON.stringify({ schema: PENDING_SCHEMA, entries }));
    return true;
  } catch {
    return false;
  }
}

export function recordPending(storage, record) {
  const entries = readPending(storage).filter((entry) => entry.key !== record.key);
  entries.push(record);
  return writePending(storage, entries);
}

export function clearPending(storage, key) {
  return writePending(storage, readPending(storage).filter((entry) => entry.key !== key));
}

export function resourceKey(service, name, identifier) {
  return service + '|' + name + '|' + identifier;
}

export function serialiseJsonDocument(document) {
  return new TextEncoder().encode(stableStringify(document) + '\n');
}

export function isDeclinedError(error) {
  const message = String(error && error.message ? error.message : error || '').toLowerCase();
  return message.includes('declin') || message.includes('reject') || message.includes('cancel') || message.includes('denied');
}

async function guardEditor(identity, name = identity?.qdnName) {
  const result = await revalidateViewerIdentity(identity);
  if (!result.ok) {
    const error = new Error(result.message);
    error.code = result.error || 'not-owner';
    throw error;
  }
  if (!sameName(result.identity.qdnName,name)) throw new Error('Publications must use the verified editor publishing name.');
  return result.identity;
}

export async function quotePublication(count = 1) {
  const unitFee = await fetchUnitFee('ARBITRARY');
  const resources = Math.max(1, Number(count) || 1);
  return {
    unitFee,
    resources,
    total: unitFee == null ? null : unitFee * resources,
    currency: 'QORT',
    label: unitFee == null
      ? 'Fee unavailable from the node. Qortal Hub will show the exact fee before signing.'
      : (unitFee * resources / 100000000).toFixed(8) + ' QORT for ' + resources + ' resource(s), at node unit fee ' + unitFee + '. Hub shows the final fee before signing.'
  };
}

export async function readRemoteJson(service, name, identifier) {
  try {
    const siteName = discoverHostedQdnName('');
    if (service === 'DOCUMENT' && siteName && !sameName(siteName,name) && EDITOR_DOCUMENTS.has(identifier)) {
      try { return await readEditorDocument(siteName,name,identifier); }
      catch (error) { return {schema:'qms-cms-unavailable@1', error:error.message}; }
    }
    return await fetchQdnResource({ service, name, identifier }, 10000);
  } catch {
    return null;
  }
}

function bytesToBase64Bytes(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}


async function prepareEditorialItem(identity, name, item) {
  if (item.identifier === TEAM_ID && (!identity?.owner || identity.role !== 'owner')) throw Error('Only the site owner can change coauthors.');
  if (identity?.role !== 'coauthor' || !EDITOR_DOCUMENTS.has(item.identifier)) return item;
  const siteName = discoverHostedQdnName('');
  if (!siteName || !sameName(siteName,identity.siteName) || !sameName(name,identity.qdnName)) throw Error('The editorial publication context changed.');
  const document={...item.document,canonical_site_name:siteName};
  if (document.integrity) document.integrity={algorithm:'sha256',value:await integrityOf(document)};
  return {...item,identifier:await editorialIdentifier(name,item.identifier),document};
}

export async function publishJsonResource({
  identity,
  service = 'DOCUMENT',
  name,
  identifier,
  document,
  title,
  description,
  force = false,
  storage,
  verifyTimeoutMs = 60000,
  onProgress = /** @type {any} */ (undefined)
}) {
  try { const item = await prepareEditorialItem(identity,name,{identifier,document}); identifier = item.identifier; document = item.document; }
  catch (error) { return {ok:false,state:'denied',message:error.message}; }
  const key = resourceKey(service, name, identifier);
  if (inFlight.has(key)) return { ok: false, state: 'in-flight', message: 'This resource is already being published in another action.' };
  inFlight.set(key, true);
  let row = { stage: 'document', service, identifier, state: 'queued', label: title || '', size: 0, file: false, chunks: null, totalChunks: null, retry: false };
  const report = (next) => { row = next; if (onProgress) { try { onProgress([row], { published: false }); } catch { /* UI callback only */ } } };
  let stopWatching = () => undefined;
  try {
    const owner = await guardEditor(identity, name);
    const bytes = serialiseJsonDocument(document);
    const sha256 = await sha256Hex(bytes);
    const pending = readPending(storage).find((entry) => entry.key === key);

    if (pending && !force) {
      if (pending.sha256 === sha256) {
        const verification = await verifyPublishedBytes({ service, name, identifier, expectedBytes: bytes, timeoutMs: verifyTimeoutMs });
        if (verification.ok) {
          clearPending(storage, key);
          return { ok: true, state: 'remote-verified', sha256, verification, identity: owner, message: 'The earlier submission is confirmed on QDN.' };
        }
        return {
          ok: false,
          state: 'ambiguous',
          sha256,
          message: 'An earlier submission for this exact content is still unconfirmed. It was NOT resent. Check the resource in Qortal Hub, then retry verification.'
        };
      }
      return {
        ok: false,
        state: 'ambiguous',
        sha256,
        message: 'A different submission for this resource is unconfirmed. Resolve or discard it before publishing new bytes.'
      };
    }

    recordPending(storage, {
      key, service, name, identifier, sha256, bytes: bytes.length,
      submittedAt: new Date().toISOString(), owner: owner.address, title: title || ''
    });

    report(row);
    stopWatching = watchPublishStatus((status) => {
      if (resourceKey(status.service, status.name, status.identifier) === key) report(applyPublishStatus(row, status));
    });
    try {
      await publishQdnResource({
        service, name, identifier,
        data64: bytesToBase64Bytes(bytes),
        filename: identifier + '.json',
        title: title || identifier,
        description: description || 'Published from the Qortal Migration Studio CMS.'
      });
    } catch (error) {
      if (isDeclinedError(error)) {
        clearPending(storage, key);
        return { ok: false, state: 'declined', message: error.message || 'The signature request was declined.', identity: owner };
      }
      return {
        ok: false, state: 'ambiguous',
        message: 'The publish request ended without a confirmed result. It was NOT resent automatically. Verify the resource before retrying. ' + (error && error.message ? error.message : ''),
        identity: owner
      };
    }

    stopWatching();
    report({ ...row, state: 'verifying', retry: false });
    const verification = await verifyPublishedBytes({ service, name, identifier, expectedBytes: bytes, timeoutMs: verifyTimeoutMs });
    if (!verification.ok) {
      return {
        ok: false, state: 'ambiguous', sha256,
        message: 'Submitted, but exact QDN read-back did not match yet. It was NOT resent. Retry verification after the transaction confirms.',
        verification, identity: owner
      };
    }
    clearPending(storage, key);
    report({ ...row, state: 'remote-verified' });
    return { ok: true, state: 'remote-verified', sha256, verification, identity: owner, message: 'Published and verified byte-for-byte.' };
  } catch (error) {
    return { ok: false, state: error.code === 'not-owner' ? 'denied' : 'failed', message: error.message || String(error) };
  } finally {
    stopWatching();
    inFlight.delete(key);
  }
}

/**
 * @typedef {Object} BatchResource
 * @property {string} [service]   default DOCUMENT
 * @property {string} identifier
 * @property {any} [document]     JSON document (serialised deterministically)
 * @property {Uint8Array} [bytes] raw bytes (media)
 * @property {Blob} [file]        large resource published through the Hub file path (no base64 in memory)
 * @property {string} [sha256]    required with `file`: precomputed content hash
 * @property {string} [filename]
 * @property {string} [title]
 * @property {string} [description]
 * @property {string} [tag1]      first Core metadata tag (Q-Tube uses 'qtube_vid_')
 * @property {boolean} [reuseIfReady] skip when identical bytes are already READY
 * @property {string} [stage]     caller label, echoed back
 */

/**
 * Publish many resources with ONE Hub approval and verify each one.
 *
 * Caller contract: every document is already computed. This function
 * revalidates the owner once, records all pending entries, sends exactly one
 * batch request, maps Hub's unsuccessfulPublishes to per-resource states and
 * read-back verifies each resource. It never resends. The sequential
 * single-resource path is used ONLY when the Hub clearly does not support the
 * batch action (error before any approval or publish). It is never used after
 * a decline, a partial success or an ambiguous result.
 *
 * The read-back of a resource starts as soon as Hub says that the node took it,
 * while Hub is still sending the rest. onProgress(rows, { published }) reports
 * every change; `published` turns true once Hub has sent everything and only
 * the read-back is left, so the caller may let the owner close the window.
 *
 * Per-resource states: remote-verified | reused | declined | failed | ambiguous
 * | not-sent; while running also queued | sending | verifying (sent, read-back
 * in progress).
 */
/** The node holds every part of the file. It builds the file (READY) only when somebody opens it. */
const isComplete = (status) => Boolean(status) && (status.status === 'READY' || status.status === 'DOWNLOADED');

async function verifyReady({ service, name, identifier, timeoutMs }) {
  const deadline = Date.now() + timeoutMs;
  for (let attempt = 0; ; attempt += 1) {
    // Without "build" a node that does not hold the file never fetches it, so the state would never change.
    const status = await getQdnResourceStatus(service, name, identifier, { build: attempt > 0 });
    if (isComplete(status)) return { ok: true };
    if (Date.now() >= deadline) return { ok: false };
    await new Promise((resolve) => setTimeout(resolve, Math.min(3000, Math.max(50, timeoutMs / 20))));
  }
}

/**
 * A pending record with other bytes blocks a new publication. It is settled
 * when QDN holds exactly the bytes it describes. The new document may follow
 * only when it was built on that one, that is when its revision is higher;
 * otherwise the caller has to load the published state again.
 * @returns {Promise<'unconfirmed' | 'settled' | 'reload'>}
 */
async function settleEarlierSubmission(storage, pending, document) {
  let bytes;
  try { bytes = await fetchQdnBytes(pending.service, pending.name, pending.identifier); } catch { return 'unconfirmed'; }
  if (await sha256Hex(bytes) !== pending.sha256) return 'unconfirmed';
  clearPending(storage, pending.key);
  // A document without a revision, such as a post's text, is always written whole by its author.
  if (document.revision == null) return 'settled';
  try {
    const earlier = JSON.parse(new TextDecoder().decode(bytes));
    if (Number(document.revision) > Number(earlier.revision)) return 'settled';
  } catch { /* not readable as a document */ }
  return 'reload';
}
const RELOAD_MESSAGE = 'An earlier change has arrived on QDN in the meantime. Reload and publish again, so that nothing is overwritten. Nothing was sent.';

async function verifyEntry(entry, name, timeoutMs) {
  if (entry.item.file && entry.item.verifyFileHash) return verifyPublishedFile({
    service: entry.service, name, identifier: entry.item.identifier, size: entry.size, sha256: entry.sha256,
    timeoutMs: Math.max(timeoutMs, 120000, Math.ceil(entry.size / (1024 * 1024)) * 2000)
  });
  if (entry.item.file) return verifyReady({ service: entry.service, name, identifier: entry.item.identifier, timeoutMs: Math.max(timeoutMs, 120000) });
  return verifyPublishedBytes({ service: entry.service, name, identifier: entry.item.identifier, expectedBytes: entry.bytes, timeoutMs });
}

/** Run at most `limit` tasks at a time, in order. */
function createLane(limit) {
  let running = 0;
  const waiting = [];
  const next = () => {
    if (running >= limit || !waiting.length) return;
    running += 1;
    const { task, resolve, reject } = waiting.shift();
    task().then(resolve, reject).finally(() => { running -= 1; next(); });
  };
  return (task) => new Promise((resolve, reject) => { waiting.push({ task, resolve, reject }); next(); });
}

export async function publishBatch({ identity, name, resources, storage, verifyTimeoutMs = 60000, onProgress = undefined }) {
  try { resources = await Promise.all(resources.map((item) => prepareEditorialItem(identity,name,item))); }
  catch (error) { return {ok:false,state:'denied',message:error.message,results:[]}; }
  // A featured image and video poster can be the same resource. Include it once,
  // but never silently choose between different bytes at identical coordinates.
  const distinct = new Map();
  try {
    for (const item of resources) {
      const key = resourceKey(item.service || 'DOCUMENT', name, item.identifier);
      const previous = distinct.get(key);
      if (previous) {
        const digest = async (entry) => entry.file ? String(entry.sha256 || '')
          : sha256Hex(entry.bytes ? mediaBytes(entry.bytes) : serialiseJsonDocument(entry.document));
        if (await digest(previous) !== await digest(item)) {
          return { ok: false, state: 'failed', results: [], message: 'Different payloads target the same QDN resource: ' + item.identifier + '. Nothing was sent.' };
        }
      } else distinct.set(key, item);
    }
  } catch (error) {
    return { ok: false, state: 'failed', results: [], message: 'The publication could not be prepared. Nothing was sent. ' + (error.message || error) };
  }
  resources = [...distinct.values()];
  const keys = resources.map((item) => resourceKey(item.service || 'DOCUMENT', name, item.identifier));
  const held = [];
  for (const key of keys) {
    if (inFlight.has(key)) {
      held.forEach((entry) => inFlight.delete(entry));
      return { ok: false, state: 'in-flight', message: 'A resource in this batch is already being published in another action.', results: [] };
    }
    inFlight.set(key, true);
    held.push(key);
  }
  let published = false;
  const notify = () => {
    if (!onProgress) return;
    try {
      onProgress(results.map((entry, index) => ({
        stage: entry.stage, service: entry.service, identifier: entry.identifier, state: entry.state,
        label: String(resources[index].filename || resources[index].title || ''),
        size: resources[index].file ? resources[index].file.size : 0, file: Boolean(resources[index].file),
        chunks: entry.chunks ?? null, totalChunks: entry.totalChunks ?? null, retry: Boolean(entry.retry)
      })), { published });
    } catch { /* UI callback only */ }
  };
  const results = resources.map((item, index) => ({
    stage: item.stage || item.identifier, service: item.service || 'DOCUMENT', identifier: item.identifier,
    key: keys[index], ok: false, state: 'not-sent', message: ''
  }));
  let stopWatching = () => undefined;
  try {
    const owner = await guardEditor(identity, name);
    const prepared = [];
    for (let index = 0; index < resources.length; index += 1) {
      const item = resources[index];
      const service = item.service || 'DOCUMENT';
      const bytes = item.file ? null : (item.bytes ? mediaBytes(item.bytes) : serialiseJsonDocument(item.document));
      const sha256 = item.file ? String(item.sha256 || '') : await sha256Hex(bytes);
      if (item.file && !sha256) throw new Error('A precomputed SHA-256 is required for file resources.');
      const entry = { index, item, service, bytes, size: item.file ? item.file.size : bytes.length, sha256, key: keys[index] };
      results[index].sha256 = sha256;
      if (item.reuseIfReady) {
        const status = await getQdnResourceStatus(service, name, item.identifier);
        const usable = item.file && !item.verifyFileHash ? isComplete(status) : status && status.status === 'READY';
        if (usable && (!item.file || !item.verifyFileHash || await publishedFileMatches({ service, name, identifier: item.identifier, size: entry.size, sha256, timeoutMs: Math.max(120000, Math.ceil(entry.size / (1024 * 1024)) * 2000) }))) {
          Object.assign(results[index], { ok: true, state: 'reused', message: 'Reused an existing QDN resource with identical bytes.' });
          continue;
        }
      }
      let pending = readPending(storage).find((candidate) => candidate.key === entry.key);
      if (pending && pending.sha256 !== sha256 && item.document) {
        const earlier = await settleEarlierSubmission(storage, pending, item.document);
        if (earlier === 'reload') return { ok: false, state: 'conflict', identity: owner, results, message: RELOAD_MESSAGE };
        if (earlier === 'settled') pending = undefined;
      }
      if (pending) {
        if (pending.sha256 !== sha256) {
          return {
            ok: false, state: 'ambiguous', identity: owner, results,
            message: 'A different submission for ' + item.identifier + ' is unconfirmed. Resolve or discard it before publishing new bytes. Nothing was sent.'
          };
        }
        const verification = await verifyEntry(entry, name, verifyTimeoutMs);
        if (verification.ok) {
          clearPending(storage, entry.key);
          Object.assign(results[index], { ok: true, state: 'remote-verified', message: 'The earlier submission is confirmed on QDN.' });
          continue;
        }
        return {
          ok: false, state: 'ambiguous', identity: owner, results,
          message: 'An earlier submission for ' + item.identifier + ' is still unconfirmed. It was NOT resent. Check Qortal Hub, then retry verification.'
        };
      }
      prepared.push(entry);
    }

    const finish = () => {
      const failed = results.filter((entry) => !entry.ok);
      const verifiedCount = results.length - failed.length;
      if (failed.length === 0) return { ok: true, state: 'remote-verified', identity: owner, results, message: 'Published and verified byte-for-byte.' };
      const first = failed[0];
      const state = failed.some((entry) => entry.state === 'ambiguous') ? 'ambiguous'
        : verifiedCount > 0 ? 'partial'
        : first.state;
      return { ok: false, state, identity: owner, results, message: first.message };
    };
    if (prepared.length === 0) return finish();

    if (identity?.role === 'coauthor') await guardEditor(identity,name);
    prepared.forEach((entry) => recordPending(storage, {
      key: entry.key, service: entry.service, name, identifier: entry.item.identifier, sha256: entry.sha256, bytes: entry.size,
      submittedAt: new Date().toISOString(), owner: owner.address, title: entry.item.title || ''
    }));
    const toPayload = (entry) => ({
      service: entry.service, name, identifier: entry.item.identifier,
      ...(entry.item.file ? { file: entry.item.file } : { data64: bytesToBase64Bytes(entry.bytes) }),
      filename: entry.item.filename || (entry.item.bytes ? entry.item.identifier : entry.item.identifier + '.json'),
      title: entry.item.title || entry.item.identifier,
      description: entry.item.description || 'Published from the Qortal Migration Studio CMS.',
      ...(entry.item.tag1 ? { tag1: entry.item.tag1 } : {})
    });

    prepared.forEach((entry) => { results[entry.index].state = 'queued'; });
    notify();
    const totalFileBytes = prepared.reduce((sum, entry) => sum + (entry.item.file ? entry.size : 0), 0);
    let sent = null;
    let fallbackUsed = false;

    // Small documents are read back side by side. A whole file that has to be
    // downloaded again is checked alone, so it does not slow the upload more than needed.
    const documentLane = createLane(4);
    const fileLane = createLane(1);
    const checks = new Map();
    const check = (entry) => (entry.item.file && entry.item.verifyFileHash ? fileLane : documentLane)(() => verifyEntry(entry, name, verifyTimeoutMs))
      .catch((error) => ({ ok: false, error: error && error.message ? error.message : String(error) }))
      .then((verification) => {
        if (verification.ok) {
          clearPending(storage, entry.key);
          Object.assign(results[entry.index], { ok: true, state: 'remote-verified', message: 'Published and verified byte-for-byte.', verification });
          notify();
        }
        return verification;
      });
    const markUnconfirmed = (entry, message) => { results[entry.index].state = 'ambiguous'; results[entry.index].message = message; };
    stopWatching = watchPublishStatus((status) => {
      const entry = prepared.find((candidate) => candidate.key === resourceKey(status.service, status.name, status.identifier));
      const row = entry && results[entry.index];
      if (!row || (row.state !== 'queued' && row.state !== 'sending')) return;
      Object.assign(row, applyPublishStatus(row, status));
      if (status.processed && !fallbackUsed) checks.set(entry.index, check(entry));
      notify();
    });
    try {
      // Hub publishes sequentially (about 1 s between resources) after one approval;
      // large files need a longer request window than the default.
      sent = await publishQdnResources(prepared.map(toPayload), { timeoutMs: 300000 + Math.ceil(totalFileBytes / (1024 * 1024)) * 2000 });
    } catch (error) {
      // What the node already accepted cannot be a declined request.
      if (error && error.code === 'declined' && checks.size === 0) {
        prepared.forEach((entry) => { clearPending(storage, entry.key); results[entry.index].state = 'declined'; results[entry.index].message = error.message || 'The signature request was declined.'; });
        return { ...finish(), state: 'declined', message: error.message || 'The signature request was declined.' };
      }
      if (error && error.code === 'unsupported') {
        fallbackUsed = true;
      } else if (error && error.code === 'partial') {
        sent = { unsuccessful: error.unsuccessful || [] };
      } else {
        const reason = error && error.message ? error.message : '';
        await Promise.all(prepared.map(async (entry) => {
          const early = checks.get(entry.index);
          if (early && (await early).ok) return;
          markUnconfirmed(entry, 'The batch request ended without a confirmed result. It was NOT resent. Verify the resource before retrying. ' + reason);
        }));
        notify();
        if (results.every((entry) => entry.ok)) return finish();
        return { ...finish(), state: 'ambiguous', message: 'The batch publish request ended without a confirmed result. Nothing was resent. Verify the resources before retrying. ' + reason };
      }
    }

    if (fallbackUsed) {
      // The Hub rejected the action itself, so nothing was approved or published.
      for (const entry of prepared) {
        try {
          if (identity?.role === 'coauthor') await guardEditor(identity,name);
          await publishQdnResource(toPayload(entry));
          results[entry.index].state = 'verifying';
          notify();
        } catch (error) {
          if (isDeclinedError(error)) {
            clearPending(storage, entry.key);
            results[entry.index].state = 'declined';
            results[entry.index].message = error.message || 'The signature request was declined.';
          } else {
            results[entry.index].state = 'ambiguous';
            results[entry.index].message = 'The publish request ended without a confirmed result. It was NOT resent. ' + (error && error.message ? error.message : '');
          }
          prepared.filter((rest) => rest.index > entry.index).forEach((rest) => { clearPending(storage, rest.key); });
          return { ...finish(), fallbackUsed: true };
        }
        // Verify each fallback resource before asking Hub to sign the next one.
        const verification = await verifyEntry(entry, name, verifyTimeoutMs);
        if (verification.ok) {
          clearPending(storage, entry.key);
          Object.assign(results[entry.index], { ok: true, state: 'remote-verified', message: 'Published and verified byte-for-byte.', verification });
          notify();
        } else {
          results[entry.index].state = 'ambiguous';
          results[entry.index].message = 'Submitted, but exact QDN read-back did not match yet. It was NOT resent.';
          prepared.filter((rest) => rest.index > entry.index).forEach((rest) => { clearPending(storage, rest.key); });
          return { ...finish(), fallbackUsed: true };
        }
      }
      return { ...finish(), fallbackUsed: true };
    }

    stopWatching();
    const unsuccessful = new Set(sent.unsuccessful || []);
    const unsent = (entry) => unsuccessful.has(entry.item.identifier) && !results[entry.index].ok;
    prepared.forEach((entry) => {
      const row = results[entry.index];
      if (unsent(entry)) {
        clearPending(storage, entry.key);
        row.state = 'failed';
        row.message = 'Qortal Hub reported that ' + entry.item.identifier + ' was not published.';
      } else if (!row.ok) row.state = 'verifying';
      row.retry = false;
    });
    published = !results.some((entry) => entry.state === 'failed');
    notify();
    await Promise.all(prepared.map(async (entry) => {
      if (results[entry.index].state === 'failed') { await checks.get(entry.index); return; }
      // A check that started early may have run out of time while Hub was still sending.
      const early = checks.get(entry.index);
      if ((early && (await early).ok) || (await check(entry)).ok) return;
      markUnconfirmed(entry, (entry.item.file ? 'The file ' + (entry.item.filename || entry.item.identifier) : 'The resource ' + entry.item.identifier) + ' was sent, but QDN has not confirmed it yet. It was NOT resent.');
      notify();
    }));
    return finish();
  } catch (error) {
    return { ok: false, state: error.code === 'not-owner' ? 'denied' : 'failed', message: error.message || String(error), results };
  } finally {
    stopWatching();
    held.forEach((entry) => inFlight.delete(entry));
  }
}

/**
 * Prepare a local media file for a batch: computes its stable identifier and
 * reference from the captured bytes without publishing anything.
 */
export async function prepareMediaResource({ name, bytes, filename = 'media', mimeType = '', title = '', description = '' }) {
  const captured = mediaBytes(bytes);
  if (!captured.length) throw new Error('The selected image is empty. Choose another file.');
  const sha256 = await sha256Hex(captured);
  const service = serviceForMime(mimeType, filename);
  const identifier = ('qms-cms-media-' + sha256.slice(0, 32)).slice(0, 64);
  const payloadName = extensionFor(mimeType) && !/\.[a-z0-9]+$/i.test(filename) ? filename + '.' + extensionFor(mimeType) : filename;
  return {
    resource: { stage: 'media', service, identifier, bytes: captured, filename: payloadName, title: title || payloadName, description: description || 'Media published from the Qortal Migration Studio CMS.', reuseIfReady: true },
    ref: { service, name, identifier, mimeType: mimeType || null, bytes: captured.length, sha256 }
  };
}

function mediaBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new Uint8Array(value || []);
}

function extensionFor(mime) {
  const map = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'image/avif': 'avif', 'video/mp4': 'mp4', 'audio/mpeg': 'mp3', 'application/pdf': 'pdf'
  };
  return map[String(mime || '').toLowerCase()] || '';
}

export function serviceForMime(mimeType, filename = '') {
  const mime = String(mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'IMAGE';
  if (mime.startsWith('video/')) return 'VIDEO';
  if (mime.startsWith('audio/')) return 'AUDIO';
  const extension = String(filename || '').toLowerCase().split('.').pop();
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'].includes(extension)) return 'IMAGE';
  if (['mp4', 'webm', 'mov', 'mkv'].includes(extension)) return 'VIDEO';
  if (['mp3', 'ogg', 'wav', 'm4a'].includes(extension)) return 'AUDIO';
  return 'FILE';
}

export function serviceForFile(file) {
  return serviceForMime(file && file.type, file && file.name);
}

/**
 * @typedef {Object} PublishMediaOptions
 * @property {any} identity
 * @property {string} name
 * @property {File|null} [file]
 * @property {Uint8Array|ArrayBuffer|null} [bytes]
 * @property {string} [filename]
 * @property {string} [mimeType]
 * @property {string} [title]
 * @property {string} [description]
 * @property {Storage|null} [storage]
 * @property {number} [maxExactVerifyBytes]
 */

/**
 * Publish a local image or other media resource.
 *
 * Android Qortal Hub can revoke the picked file's content URI after the
 * selection event returns, so the original File reference must never be read
 * after an await. Callers that can capture bytes at selection pass them here;
 * otherwise the bytes are read once at the very start of this function, before
 * ownership verification or any network wait. The publication payload always
 * carries the captured bytes as base64 (Hub uploadType: base64), never the
 * original File object.
 *
 * @param {PublishMediaOptions} options
 */
export async function publishMediaFile(options = {}) {
  const {
    identity, name, file = null, bytes = null, filename = '', mimeType = '',
    title = '', description = '', storage = undefined,
    maxExactVerifyBytes = 25 * 1024 * 1024
  } = options;
  const sourceName = filename || (file && file.name) || 'media';
  const sourceType = mimeType || (file && file.type) || '';
  const key = 'media|' + name + '|' + sourceName + '|' + (bytes ? mediaBytes(bytes).length : (file && file.size) || 0);
  if (inFlight.has(key)) return { ok: false, state: 'in-flight', message: 'This file is already being published.' };
  inFlight.set(key, true);
  try {
    // Capture first, before guardEditor and before any other await.
    let captured;
    if (bytes) {
      captured = mediaBytes(bytes);
    } else if (file) {
      try {
        captured = await readFileBytes(file);
      } catch (readError) {
        return {
          ok: false, state: 'failed',
          message: 'The selected image could not be read from this device. Re-select it and try again. ' + (readError && readError.message ? readError.message : '')
        };
      }
    } else {
      return { ok: false, state: 'failed', message: 'No image bytes were captured. Re-select the featured image.' };
    }
    if (!captured.length) return { ok: false, state: 'failed', message: 'The selected image is empty. Choose another file.' };

    const sha256 = await sha256Hex(captured);
    const service = serviceForMime(sourceType, sourceName);
    const payloadName = extensionFor(sourceType) && !/\.[a-z0-9]+$/i.test(sourceName)
      ? sourceName + '.' + extensionFor(sourceType)
      : sourceName;
    const identifier = ('qms-cms-media-' + sha256.slice(0, 32)).slice(0, 64);
    const owner = await guardEditor(identity, name);
    const status = await getQdnResourceStatus(service, name, identifier);
    if (status && status.status === 'READY') {
      return {
        ok: true, state: 'reused',
        ref: { service, name, identifier, mimeType: sourceType || null, bytes: captured.length, sha256 },
        message: 'Reused an existing QDN resource with identical bytes.'
      };
    }
    const pendingKey = resourceKey(service, name, identifier);
    const pending = readPending(storage).find((entry) => entry.key === pendingKey);
    if (pending && pending.sha256 !== sha256) {
      return { ok: false, state: 'ambiguous', message: 'A different file submission is unconfirmed for this identifier. Resolve it before publishing.' };
    }
    if (!pending) {
      recordPending(storage, { key: pendingKey, service, name, identifier, sha256, bytes: captured.length, submittedAt: new Date().toISOString(), owner: owner.address });
      try {
        await publishQdnResource({
          service, name, identifier,
          data64: bytesToBase64Bytes(captured),
          filename: payloadName,
          title: title || payloadName,
          description: description || 'Media published from the Qortal Migration Studio CMS.'
        });
      } catch (error) {
        if (isDeclinedError(error)) {
          clearPending(storage, pendingKey);
          return { ok: false, state: 'declined', message: error.message || 'The signature request was declined.' };
        }
        return { ok: false, state: 'ambiguous', message: 'The media publish request was not confirmed. It was NOT resent. Verify the resource before retrying. ' + (error && error.message ? error.message : '') };
      }
    }
    if (captured.length <= maxExactVerifyBytes) {
      const verification = await verifyPublishedBytes({ service, name, identifier, expectedBytes: captured, timeoutMs: 60000 });
      if (!verification.ok) {
        return { ok: false, state: 'ambiguous', message: 'Media submitted but exact read-back is not confirmed yet. It was NOT resent.', ref: { service, name, identifier, mimeType: sourceType || null, bytes: captured.length, sha256 } };
      }
    } else {
      const check = await getQdnResourceStatus(service, name, identifier);
      if (!check || check.status !== 'READY') {
        return { ok: false, state: 'ambiguous', message: 'Large media submitted but is not confirmed READY yet. Retry verification later; it was NOT resent.', ref: { service, name, identifier, mimeType: sourceType || null, bytes: captured.length, sha256 } };
      }
    }
    clearPending(storage, pendingKey);
    return {
      ok: true, state: 'remote-verified',
      ref: { service, name, identifier, mimeType: sourceType || null, bytes: captured.length, sha256 },
      message: 'Media published and verified.'
    };
  } catch (error) {
    return { ok: false, state: error.code === 'not-owner' ? 'denied' : 'failed', message: error.message || String(error) };
  } finally {
    inFlight.delete(key);
  }
}

export async function fetchPublishedSettings(name) {
  return await readRemoteJson('DOCUMENT', name, 'qms-cms-site-settings');
}

