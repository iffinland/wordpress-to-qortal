/** Read already-published QMS content missing from the connected catalog.
 * The owner-approved author and source site are both required. An absent catalog
 * is not a reason to hide valid public documents, or to sign replacement writes.
 */
import { listPublisherDocuments, sameQdnName } from './contentDiscovery.js';
import { fetchQdnResource } from './qortal.js';
import { normalizeContentPayload } from './manifest.js';
import { stripHtml } from './text.js';
import { createSearchEntryFromItem } from './search.js';
import { mapPool, CATALOG_READ_CONCURRENCY } from './pool.js';

const originOf = (value) => {
  try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.hostname.toLowerCase().replace(/^www\./, '') + (url.port ? ':' + url.port : '') : ''; }
  catch { return ''; }
};
const refKey = (ref) => [String(ref?.name || '').toLowerCase(),ref?.service,ref?.identifier].join('|');

export function publishedContentItem(raw, ref, siteName, sourceOrigins, denylist = /** @type {any} */ (null)) {
  if (denylist && denylist.deniesContent(raw)) return null;
  if (raw?.schema !== 'qms-qdn-content@1' || raw.version !== 1 || !['post','page'].includes(raw.content_type)
    || raw.publication_status !== 'publish' || !raw.id || !raw.title || !raw.identity?.slug
    || raw.qdn?.service !== 'DOCUMENT' || !sameQdnName(raw.qdn.name,ref.name) || raw.qdn.identifier !== ref.identifier) return null;
  if (raw.canonical_site_name) {
    if (!sameQdnName(raw.canonical_site_name,siteName)) return null;
  } else if (!sourceOrigins.has(originOf(raw.identity.canonical_url || raw.identity.old_url))) return null;
  // A referenced file belongs to this publisher, just as for manifest-based imports.
  if ((raw.media || []).some(entry => entry.qdn && !sameQdnName(entry.qdn.name,ref.name))) return null;
  const terms = (kind) => (Array.isArray(raw.terms?.[kind]) ? raw.terms[kind] : []).map(term => ({
    id:String(term.key || term.source_id || term.slug || ''),name:String(term.name || ''),slug:String(term.slug || ''),count:null
  })).filter(term => term.id && term.name && term.slug);
  const categories=terms('categories'), tags=terms('tags');
  const featured=(raw.media || []).find(entry => entry.role === 'featured' && entry.qdn);
  const item={
    id:raw.id,type:raw.content_type,title:raw.title,slug:raw.identity.slug,status:'published',
    excerpt:raw.body?.excerpt_text || raw.body?.summary || stripHtml(raw.body?.excerpt_html || ''),
    categoryIds:categories.map(term=>term.id),tagIds:tags.map(term=>term.id),
    publishedAt:raw.dates?.published_at || raw.published_at || null,
    createdAt:raw.dates?.published_at || raw.published_at || null,
    updatedAt:raw.dates?.modified_at || raw.published_at || null,
    contentRef:ref,contentHash:raw.content_hash || null,
    featuredImageRef:featured?.qdn || null,featuredImageUrl:null,featuredImageAlt:featured?.alt || '',
    featuredImageSource:featured ? 'published' : null,
    legacy:{oldUrl:raw.identity.old_url || raw.identity.canonical_url},
    collaborationPublisher:ref.name
  };
  const content=normalizeContentPayload(raw,item);
  return {item,content,categories,tags,search:createSearchEntryFromItem(item,String(raw.body?.text || stripHtml(content.html)).slice(0,20000))};
}

export async function sourceOriginsFor({sourceDataset,siteName,read=fetchQdnResource}) {
  const sourceOrigins=new Set([...sourceDataset.posts,...sourceDataset.pages].map(item=>originOf(item.legacy?.oldUrl)).filter(Boolean));
  // New QMS indexes omit the source URL; read one existing owner item to bind
  // the source. Never infer a source from a visitor query or a coauthor's claim.
  if (!sourceOrigins.size) {
    const sample=[...sourceDataset.posts,...sourceDataset.pages].find(item=>item.contentRef && sameQdnName(item.contentRef.name,siteName));
    if (sample) try {
      const raw=await read(sample.contentRef);
      const origin=originOf(raw.identity?.canonical_url || raw.identity?.old_url || raw.old_url);
      if (origin) sourceOrigins.add(origin);
    } catch { /* Without a source binding, only explicit canonical markers qualify. */ }
  }
  return sourceOrigins;
}

const needsMetadata=(item)=>!item.publishedAt || !item.excerpt || (!(item.categoryIds||[]).length && !(item.tagIds||[]).length);

/** Publisher index entries carry no dates, terms or excerpt. Fill only the
 * missing fields of a catalog-loaded item from its own content document, after
 * the same publisher, source-site and status checks as the direct reader. The
 * catalog item keeps its id, content reference and featured image.
 */
export async function enrichCatalogPublisherItems({items,siteName,sourceOrigins,read=fetchQdnResource,denylist=/** @type {any} */ (null),concurrency=CATALOG_READ_CONCURRENCY}) {
  const pending=items.filter(item=>item.contentRef?.service==='DOCUMENT' && item.contentRef.identifier && item.contentRef.name && needsMetadata(item));
  // Results are applied in catalog order, whatever order the reads finish in.
  const outcomes=await mapPool(pending,concurrency,async item=>{
    const ref={service:'DOCUMENT',name:item.contentRef.name,identifier:item.contentRef.identifier};
    try {
      const raw=await read(ref);
      if (denylist && denylist.deniesContent(raw)) return {item,denied:true};
      return {item,entry:publishedContentItem(raw,ref,siteName,sourceOrigins)};
    }
    catch { return {item,warning:ref.name+': a catalog item could not be completed from its content yet.'}; }
  });
  const enriched=[], warnings=[], denied=[];
  for (const {item,entry,denied:isDenied,warning} of outcomes) {
    if (isDenied) { denied.push(item.id); continue; }
    if (warning) { warnings.push(warning); continue; }
    if (!entry || entry.item.type!==item.type || entry.item.slug!==item.slug) continue;
    const source=entry.item;
    if (!item.publishedAt) item.publishedAt=source.publishedAt;
    if (!item.createdAt) item.createdAt=source.createdAt;
    if (!item.updatedAt) item.updatedAt=source.updatedAt;
    if (!item.excerpt) item.excerpt=source.excerpt;
    const addTerms=!(item.categoryIds||[]).length && !(item.tagIds||[]).length;
    if (addTerms) { item.categoryIds=source.categoryIds; item.tagIds=source.tagIds; }
    if (!item.legacy?.oldUrl && source.legacy?.oldUrl) item.legacy={...(item.legacy||{}),oldUrl:source.legacy.oldUrl};
    enriched.push({item,categories:addTerms?entry.categories:[],tags:addTerms?entry.tags:[]});
  }
  return {enriched,warnings,denied};
}

const CONTENT_IDENTIFIER=/-(?:ns[a-z2-7]{8,40})-(con[a-z2-7]+)$/;
const rowTime=(row)=>Number(row.updated || row.created || 0);

/** One row per source item. QMS derives the `con…` part of a content
 * identifier from the source item key alone, so the same suffix in several
 * namespaces is the same item published again by another project. Only the
 * newest copy can win the merge; older copies are never read. When that newest
 * copy is already in a loaded index, nothing is read for the item.
 */
export function newestContentRows(rows) {
  const newest=new Map();
  for (const row of rows) {
    const match=CONTENT_IDENTIFIER.exec(row.identifier);
    if (!match) continue;
    const current=newest.get(match[1]);
    if (!current || rowTime(row)>rowTime(current)) newest.set(match[1],row);
  }
  return rows.filter(row=>{
    const match=CONTENT_IDENTIFIER.exec(row.identifier);
    return match && newest.get(match[1])===row;
  });
}

export async function readUnindexedPublisherContent({dataset,sourceDataset=dataset,names,siteName,read=fetchQdnResource,search=listPublisherDocuments,sourceOrigins=null,denylist=/** @type {any} */ (null),ownerKeys=/** @type {Set<string>|null} */ (null),concurrency=CATALOG_READ_CONCURRENCY}) {
  sourceOrigins=sourceOrigins || await sourceOriginsFor({sourceDataset,siteName,read});
  const known=new Set([...dataset.posts,...dataset.pages].map(item=>refKey(item.contentRef)));
  const warnings=[];
  // List every approved name at once, then read all pending documents through
  // one bounded pool. Results keep name order, then listing order.
  const listings=await Promise.all(names.map(async name=>{
    try {
      const rows=[];
      for (let page=0;page<100;page++) {
        const batch=await search(name,page*100);
        rows.push(...batch.filter(row=>row.service === 'DOCUMENT' && sameQdnName(row.name,name)));
        if (batch.length<100) break;
        if (page===99) throw Error('Resource search exceeded its limit.');
      }
      return {name,rows:newestContentRows(rows).filter(row=>!known.has(refKey(row)))};
    } catch (error) { return {name,rows:[],error:name+': could not check published Publisher content: '+error.message}; }
  }));
  const pending=[];
  for (const listing of listings) {
    if (listing.error) warnings.push(listing.error);
    for (const row of listing.rows) pending.push({name:listing.name,row});
  }
  const entries=await mapPool(pending,concurrency,async ({name,row})=>{
    const ref={service:'DOCUMENT',name,identifier:row.identifier};
    try { return publishedContentItem(await read(ref),ref,siteName,sourceOrigins,denylist); }
    catch { warnings.push(name+': a published Publisher document could not be read yet.'); return null; }
  });
  // The owner's own catalog wins over a coauthor copy of the same source item.
  const found=entries.filter(entry => entry && !(ownerKeys && ownerKeys.has(entry.item.type+':'+entry.item.slug)));
  return {found,warnings,sourceOrigins};
}
