/** Owner-controlled, address-pinned editorial trust. No visitor-selected identity or local authorization. */
import { discoverHostedQdnName, fetchNameRecord, fetchQdnResource, getNodeUrl, getTrustedNodeUrl, hasQortalBridge, requestQortal, sha256Hex, tryRequestQortal } from './qortal.js';
export const TEAM_ID = 'qms-cms-coauthors';
export const TEAM_SCHEMA = 'qms-cms-coauthors@1';
export const EDITOR_IMPORTS_ID = 'qms-cms-imports';
export const IMPORTS_SCHEMA = 'qms-cms-imports@1';
export const EDITOR_DOCUMENTS = new Set(['qms-cms-native-index','qms-cms-edit-overlay','qms-cms-search-index','qms-cms-galleries','qms-cms-videos','qms-cms-downloads','qms-cms-sections','qms-cms-site-settings',EDITOR_IMPORTS_ID]);
export const sameName = (a, b) => String(a || '').normalize('NFKC').trim().toLowerCase() === String(b || '').normalize('NFKC').trim().toLowerCase();
export function emptyTeam(siteName, ownerAddress = '') { return {schema: TEAM_SCHEMA, version: 1, canonical_site_name: siteName, owner_address: ownerAddress, revision: 0, authors: []}; }
export async function editorIdentifier(identifier, siteName) {
  if (!EDITOR_DOCUMENTS.has(identifier)) return identifier;
  const hash = await sha256Hex(new TextEncoder().encode(String(siteName).normalize('NFKC').trim().toLowerCase()));
  return 'qms-' + hash.slice(0, 20) + '-' + identifier;
}
export async function editorialIdentifier(name, identifier) {
  const siteName = discoverHostedQdnName('');
  return siteName && !sameName(name, siteName) ? editorIdentifier(identifier, siteName) : identifier;
}
/** A name-index absence is distinguished from a node/read failure. */
export async function indexedResource(name, identifier) {
  const params = new URLSearchParams({service:'DOCUMENT', name, exactmatchnames:'true', identifier, mode:'ALL', limit:'20'});
  let rows;
  try {
    const result = await fetch(getNodeUrl() + '/arbitrary/resources/search?' + params, {cache:'no-store', signal: AbortSignal.timeout(10000)});
    if (!result.ok) throw Error('Resource index unavailable.');
    rows = await result.json();
  } catch (error) {
    if (!hasQortalBridge()) throw error;
    rows = await requestQortal({action:'SEARCH_QDN_RESOURCES', service:'DOCUMENT', name, exactMatchNames:true, identifier, mode:'ALL', limit:20}, 12000);
    if (typeof rows === 'string') rows = JSON.parse(rows);
  }
  if (!Array.isArray(rows)) throw Error('QDN returned an invalid resource index.');
  return rows.some((row) => row.service === 'DOCUMENT' && sameName(row.name,name) && row.identifier === identifier);
}
export function validateTeam(raw, siteName, ownerAddress) {
  if (raw?.schema !== TEAM_SCHEMA || raw.version !== 1 || !sameName(raw.canonical_site_name,siteName) || raw.owner_address !== ownerAddress || !Number.isSafeInteger(raw.revision) || raw.revision < 1 || !Array.isArray(raw.authors) || raw.authors.length > 25) throw Error('The coauthor registry is invalid or belongs to a previous owner.');
  const names = new Set();
  for (const author of raw.authors) {
    const key = String(author?.name || '').trim().toLowerCase();
    if (!key || !author.address || sameName(author.name,siteName) || names.has(key)) throw Error('The coauthor registry contains an invalid or duplicate name.');
    names.add(key);
  }
  return raw;
}
/**
 * options.cache: catalog display only. Reuse this page's registry and name
 * record reads (see cachedCatalogRead). Ownership checks and coauthor
 * management call without it and always read the node.
 */
export async function loadTeam(siteName, knownRecord = null, options = {}) {
  if (!siteName) return {ok:true, team:emptyTeam(''), active:[]};
  const cache = Boolean(options && options.cache);
  try {
    // Read the exact owner resource first. On absence or an uncertain QDN error,
    // consult the resource index; a failed read of an existing registry never grants access.
    let raw;
    try { raw = await fetchQdnResource({service:'DOCUMENT',name:siteName,identifier:TEAM_ID}, 8000, {cache}); }
    catch (error) {
      if (await indexedResource(siteName,TEAM_ID)) throw error;
      return {ok:true, team:emptyTeam(siteName, knownRecord?.owner || ''), active:[]};
    }
    const record = knownRecord || (await fetchNameRecord(siteName, 6000, {cache})).record;
    if (!record || !sameName(record.name,siteName) || !record.owner) throw Error('The site owner could not be verified.');
    if (raw?.schema === TEAM_SCHEMA && raw.version === 1 && sameName(raw.canonical_site_name,siteName) && raw.owner_address !== record.owner && Number.isSafeInteger(raw.revision) && raw.revision > 0) return {ok:false,team:null,active:[],resettable:true,previousRevision:raw.revision,message:'This registry belongs to the previous site owner. The current owner must explicitly rebuild permissions.'};
    const team = validateTeam(raw,siteName,record.owner);
    // Verify every author's name record at once; the order of team.authors is kept.
    const checks = await Promise.all(team.authors.map((author) => fetchNameRecord(author.name, 6000, {cache})));
    const active = team.authors.filter((author, index) => {
      const result = checks[index];
      return result.record && sameName(result.record.name,author.name) && result.record.owner === author.address;
    });
    return {ok:true,team,active};
  } catch (error) { return {ok:false,team:null,active:[],message:error.message || String(error)}; }
}
export async function buildTeamChange({identity, names, baseRevision, reset = false}) {
  const siteName = discoverHostedQdnName('') || identity.qdnName;
  if (!identity.owner || identity.role !== 'owner' || !sameName(identity.qdnName,siteName)) throw Error('Only the canonical site owner can manage coauthors.');
  const record = (await fetchNameRecord(siteName)).record;
  if (!record || record.owner !== identity.address) throw Error('Site ownership changed. Reload before editing coauthors.');
  const remote = await loadTeam(siteName,record);
  if (!remote.ok && !(reset && remote.resettable)) throw Error(remote.message);
  const remoteRevision=remote.ok?remote.team.revision:remote.previousRevision;
  if (remoteRevision !== Number(baseRevision)) throw Error('The coauthor list changed. Reload before publishing.');
  const clean = [...new Set(names.map((name) => String(name).trim()).filter(Boolean))];
  if (clean.length > 25) throw Error('At most 25 coauthors are supported.');
  const authors = [];
  for (const name of clean) {
    if (sameName(name,siteName) || authors.some((a) => sameName(a.name,name))) throw Error('Duplicate coauthor or owner name.');
    const result = await fetchNameRecord(name);
    if (!result.record?.owner || !sameName(result.record.name,name)) throw Error('Could not verify registered Qortal name: ' + name);
    authors.push({name:result.record.name,address:result.record.owner});
  }
  return {...emptyTeam(siteName,record.owner),revision:remoteRevision+1,updated_at:new Date().toISOString(),authors};
}

/** A Qortal account address (Q + 33 Base58 characters), not a registered name. */
export const isQortalAddress = (value) => /^Q[1-9A-HJ-NP-Za-km-z]{33}$/.test(String(value || '').trim());

/** Registered names owned by an address, from the trusted node or else the Hub bridge; 'invalid' for an address the node rejects. */
export async function namesOfAddress(address) {
  let rows = null;
  try {
    const response = await fetch(getTrustedNodeUrl() + '/names/address/' + encodeURIComponent(address), {signal: AbortSignal.timeout(6000)});
    if (response.status === 400) return 'invalid';
    if (response.ok) rows = await response.json();
  } catch { rows = null; }
  if (!Array.isArray(rows) && hasQortalBridge()) rows = await tryRequestQortal({action:'GET_ACCOUNT_NAMES', address}, 15000);
  if (!Array.isArray(rows)) return null;
  return [...new Set(rows.map((row) => typeof row === 'string' ? row : row?.name).filter((name) => typeof name === 'string' && name))];
}

/**
 * Check one coauthor entry when the owner adds it, so that a wrong entry is
 * caught at once and not only when the changes are published. An address is
 * answered with the names it owns, for the owner to choose from.
 */
export async function checkCoauthorEntry(input, siteName) {
  const entry = String(input || '').trim();
  if (!entry) return {ok:false, message:'Enter a registered Qortal name.'};
  if (isQortalAddress(entry)) {
    const names = await namesOfAddress(entry);
    if (names === 'invalid') return {ok:false, message:'This looks like a Qortal address, but it is not valid. Enter the coauthor\'s registered Qortal name.'};
    if (names === null) return {ok:false, message:'Could not read the names of this address. Check the connection and try again.'};
    const choices = names.filter((name) => !sameName(name, siteName));
    if (choices.length === 0) return {ok:false, message:'This is a Qortal address, not a name, and it has no registered name' + (names.length ? ' other than the site name' : '') + '. A coauthor needs a registered Qortal name.'};
    return {ok:false, message:'This is a Qortal address, not a name. Choose one of its registered names:', choices};
  }
  const result = await fetchNameRecord(entry);
  if (!result.record?.owner || !sameName(result.record.name, entry)) {
    return {ok:false, message: result.record || /HTTP 4\d\d/.test(String(result.error || '')) ? '“' + entry + '” is not a registered Qortal name. Check the spelling.' : 'Could not check “' + entry + '”. Check the connection and try again.'};
  }
  return {ok:true, name:result.record.name, address:result.record.owner};
}
/**
 * options.cache: reuse this page's catalog read (display only).
 * options.timeoutMs: shorter wait for optional documents on first paint.
 * options.known: identifiers in a complete listing of the publisher's
 * DOCUMENT resources; an identifier missing from it is absent without a read.
 */
export async function readEditorDocument(siteName, publisher, identifier, options = {}) {
  const id = sameName(siteName,publisher) ? identifier : await editorIdentifier(identifier,siteName);
  if (options.known && !options.known.has(id)) return null;
  try {
    const raw = await fetchQdnResource({service:'DOCUMENT',name:publisher,identifier:id},options.timeoutMs || 8000,{cache:Boolean(options.cache)});
    if (!sameName(siteName,publisher) && !sameName(raw?.canonical_site_name,siteName)) throw Error('Editorial document belongs to another site.');
    return raw;
  } catch (error) {
    if (await indexedResource(publisher,id)) throw error;
    return null;
  }
}
export function overlayVersion(entry, name) { return entry ? [name,entry.edited_at || '',entry.content_hash || '',entry.state || ''].join('|') : ''; }
export async function assertSharedDraftFresh(identity, draft) {
  if (draft.sharedVersion === undefined) return;
  const siteName = discoverHostedQdnName('') || identity.siteName || identity.qdnName;
  const team = await loadTeam(siteName);
  if (!team.ok) throw Error(team.message);
  const versions = [];
  for (const name of [siteName,...team.active.map((a) => a.name)]) {
    const doc = await readEditorDocument(siteName,name,'qms-cms-edit-overlay');
    const entry = doc?.entries?.find((e) => String(e.source_item_id) === String(draft.sourceItemId || draft.remoteId || draft.id));
    if (entry) versions.push({entry,name});
  }
  versions.sort((a,b) => ((Date.parse(a.entry.edited_at)||0)-(Date.parse(b.entry.edited_at)||0)) || a.name.localeCompare(b.name));
  const latest = versions[versions.length-1];
  const token = latest ? overlayVersion(latest.entry,latest.name) : '';
  if (token !== draft.sharedVersion) throw Error('Another editor changed this item. Reload the published content before publishing your changes.');
}

export function editorialContentSiteId(identity,siteId) {
  return identity?.role === 'coauthor' ? String(siteId)+'|'+String(identity.siteName).normalize('NFKC').trim().toLowerCase() : siteId;
}

export function editorialCatalogSiteId(name,fallback) {
  const siteName=discoverHostedQdnName('');
  return siteName && !sameName(name,siteName) ? 'cms:'+siteName.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase() : fallback;
}
