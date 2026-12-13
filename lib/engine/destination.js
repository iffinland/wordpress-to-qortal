import { createHash } from 'node:crypto';
import { websiteSettings } from './publication/site.js';
import { normalizeNodeUrl } from './publication/remote.js';
import { QmsError, ERROR_CODES } from './errors.js';

async function localReview(handle) {
  const project = handle.project;
  const website = websiteSettings(project);
  const target = { name: project.target.qdnName, service: website.service, identifier: 'default', cms: website.cms, siteId: project.identity.siteId };
  const projects = await handle._service.list({ includeArchived: true });
  const conflicts = [];
  if (website.cms === 'generic-cms') for (const entry of projects) {
    if (entry.id === project.id || entry.targetQdnName !== target.name) continue;
    const other = (await handle._service.get(entry.id)).project;
    const settings = websiteSettings(other);
    if (settings.cms === 'generic-cms' && settings.service === website.service) conflicts.push({ id: entry.id, name: entry.name, siteId: entry.siteId });
  }
  conflicts.sort((a, b) => a.id.localeCompare(b.id));
  const signature = createHash('sha256').update(JSON.stringify({ target, conflicts })).digest('hex');
  return { target, conflicts, signature };
}
/** Reads a bounded JSON answer; null when the node answers with an error status. */
async function readJson(fetchImpl, url) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(7000) });
  if (!response.ok) { await response.body?.cancel().catch(() => {}); return null; }
  const reader = response.body.getReader(); let bytes = 0; const chunks = [];
  try { while (true) { const next = await reader.read(); if (next.done) break; bytes += next.value.byteLength; if (bytes > 100000) throw new Error('Response too large.'); chunks.push(Buffer.from(next.value)); } }
  finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const UNKNOWN = { status: 'unknown', message: 'QMS could not check what is published at this address now. If a website is already there, this package replaces it.' };

async function remoteReview(fetchImpl, base, target) {
  const { service, siteId } = target;
  const keep = 'To keep it, go back and choose ' + (service === 'APP' ? 'WEBSITE' : 'APP') + ' under "Publish as".';
  const name = encodeURIComponent(target.name);
  const config = await readJson(fetchImpl, base + '/arbitrary/' + service + '/' + name + '/default?filepath=qms-cms-config.json').catch(() => null);
  if (config?.site?.id) {
    if (config.site.id === siteId) return { status: 'same-site', message: 'This package updates the website you already have here.' };
    const title = typeof config.site.title === 'string' ? config.site.title.trim().slice(0, 120) : '';
    return { status: 'different-site', siteId: String(config.site.id).slice(0, 120), message: 'Another website' + (title ? ', "' + title + '",' : '') + ' is already published here. This package replaces it. ' + keep };
  }
  // A missing file does not prove that the address is free. Only a synchronized
  // node that knows the name and lists no such application does.
  const listed = await readJson(fetchImpl, base + '/arbitrary/resources/search?mode=ALL&service=' + service + '&name=' + name + '&exactmatchnames=true&includemetadata=true&limit=0');
  if (!Array.isArray(listed)) return UNKNOWN;
  const present = listed.filter(entry => entry?.service === service && String(entry.name).toLowerCase() === target.name.toLowerCase() && (!entry.identifier || entry.identifier === 'default'));
  if (present.length > 0) {
    // QDN keeps a deleted resource as a marker that its owner published over it.
    if (present.every(entry => Array.isArray(entry.metadata?.tags) && entry.metadata.tags.includes('qassets-tombstone'))) {
      return { status: 'removed', message: 'What was published here before has been deleted by its owner. The address is free to use.' };
    }
    return { status: 'other-app', message: 'Something else is already published here. This package replaces it. ' + keep };
  }
  const registered = await readJson(fetchImpl, base + '/names/' + name);
  const node = await readJson(fetchImpl, base + '/admin/status');
  if (registered?.name !== target.name || node?.syncPercent !== 100) return UNKNOWN;
  return { status: 'empty', message: 'Nothing is published here yet.' };
}

/** Statuses that show the package replaces nobody's website. */
const SAFE = ['content-only', 'same-site', 'empty', 'removed'];

export async function reviewDestination(handle, { nodeUrl = null } = {}) {
  const review = await localReview(handle);
  let remote = UNKNOWN;
  if (review.target.cms !== 'generic-cms') remote = { status: 'content-only', message: 'Only content is published. The website application at this address is not changed.' };
  else if (nodeUrl) {
    // An offline node must never be presented as a free destination.
    try { remote = await remoteReview(handle.fetchImpl ?? globalThis.fetch, normalizeNodeUrl(nodeUrl), review.target); } catch { remote = UNKNOWN; }
  }
  const result = { ...review, remote, needsConfirmation: review.conflicts.length > 0 || !SAFE.includes(remote.status) };
  // Approval is bound to the exact local destination, conflicts and observed remote result.
  result.token = createHash('sha256').update(JSON.stringify(result)).digest('hex');
  if (handle.project.settings.destinationReview?.token !== result.token) await handle.update({ settings: { destinationReview: result } });
  // An earlier approval stays valid only while every finding is still the same.
  return { ...result, approved: handle.project.settings.destinationApproval?.reviewedToken === result.token };
}
export async function approveDestination(handle, token) {
  const saved = handle.project.settings.destinationReview;
  const current = await localReview(handle);
  if (!saved || saved.token !== token || saved.signature !== current.signature) throw new QmsError(ERROR_CODES.INVALID_ARGUMENT, 'The destination changed. Review it again before confirming.');
  await handle.update({ settings: { destinationApproval: { signature: current.signature, reviewedToken: token, at: handle.clock.nowIso() } } });
  return { approved: true };
}
export async function assertDestinationSafe(handle) {
  const review = await localReview(handle);
  if (review.conflicts.length && handle.project.settings.destinationApproval?.signature !== review.signature) throw new QmsError(ERROR_CODES.PUBLICATION_BLOCKED, 'Another local project uses this website address. Open Project settings and review the publishing destination before preparing a replacement.', { details: { conflicts: review.conflicts, target: review.target } });
}
