import { loadTeam, readEditorDocument, EDITOR_IMPORTS_ID, IMPORTS_SCHEMA, sameName, overlayVersion } from './collaboration.js';
import { discoverHostedQdnName } from './qortal.js';
import { discoverSiteContent, validateDiscoveredManifest, standaloneSiteId, cachedCatalogFetch, cachedListPublisherDocuments, listAllPublisherDocuments } from './contentDiscovery.js';
import { fetchQdnResource, clearCatalogReadCache } from './qortal.js';
import { mapPool } from './pool.js';
import { applyCatalogOverrides, mergeNativeCatalog, readNativeIndex } from './nativeCatalog.js';
import { mergeOverlayCatalog, readOverlay } from './overlay.js';
import { readSearchIndex } from './search.js';
import { readSettingsDocument } from './settings.js';
import { readGalleryCatalog } from './gallery.js';
import { readCatalog } from './siteCatalog.js';
import { readSections, applyAssignment } from './sections.js';
import { readUnindexedPublisherContent, enrichCatalogPublisherItems } from './publisherContent.js';
import { rewriteMediaUrls } from './media.js';
import { createQdnResourceUrl } from './qortal.js';
import { createSourceDenylist } from './excludedSources.js';

const docIds = ['qms-cms-native-index','qms-cms-edit-overlay','qms-cms-search-index','qms-cms-galleries','qms-cms-videos','qms-cms-downloads','qms-cms-sections',EDITOR_IMPORTS_ID];
const stamp = (value) => Date.parse(value || '') || 0;
function newest(a,b) { return stamp(a.time)-stamp(b.time) || a.name.localeCompare(b.name); }
// Optional editorial documents may not hold back the first page for long.
const OPTIONAL_DOCUMENT_TIMEOUT_MS = 6000;

/** options.cache reuses this page's catalog reads (display only); options.known
 * is a complete identifier listing of the publisher (absence without a read). */
export async function readPublisherImports(siteName,publisher,siteId,options={}) {
  const read = options.cache ? cachedCatalogFetch : fetchQdnResource;
  const connection = await readEditorDocument(siteName,publisher,EDITOR_IMPORTS_ID,{cache:options.cache,known:options.known});
  if (connection) {
    if (connection.schema !== IMPORTS_SCHEMA || connection.version !== 1 || !Array.isArray(connection.catalogs) || connection.catalogs.length > 20) throw Error('Invalid Publisher import connections.');
    // Every connected catalog is read at once; the connection order is kept.
    return Promise.all(connection.catalogs.map(async (ref) => validateDiscoveredManifest(await read(ref),ref,publisher)));
  }
  // An independently published copy of the canonical source can be connected
  // automatically. Other sites require an explicit editor-selected pointer.
  const found = await discoverSiteContent({name:publisher,service:'WEBSITE',identifier:'default'},
    options.cache ? {read:cachedCatalogFetch,search:cachedListPublisherDocuments} : undefined);
  if (found.status === 'unavailable') throw Error(found.message);
  return found.candidates.filter((candidate) => candidate.siteId === siteId);
}
export async function loadCollaborativeSettings(siteName) {
  if (!siteName) return {ok:true,settings:null,errors:[]};
  const team = await loadTeam(siteName,null,{cache:true});
  const errors=[];
  const names=[siteName,...(team.ok ? team.active.map((a)=>a.name):[])];
  // Read every editor's settings at once; the newest valid document wins.
  const reads=await Promise.all(names.map(async (name)=>{
    try {
      const doc = await readEditorDocument(siteName,name,'qms-cms-site-settings',{cache:true,timeoutMs:OPTIONAL_DOCUMENT_TIMEOUT_MS});
      if (!doc) return null;
      const read = readSettingsDocument(doc);
      if (!read.ok) throw Error(read.errors.join(' '));
      return {name,time:doc.updated_at,settings:read.settings,document:doc};
    } catch(error) { errors.push(name + ': ' + error.message); return null; }
  }));
  const choices=reads.filter(Boolean);
  choices.sort(newest);
  const winner=choices[choices.length-1];
  return {ok:errors.length === 0 || choices.length > 0,settings:winner?.settings || null,document:winner?.document || null,errors};
}

// Last complete catalog of this site, shown at once on the next visit while
// QDN is read again. It is display data only: every detail view, edit and
// ownership decision still reads QDN.
export const CATALOG_SNAPSHOT_SCHEMA = 'qms-cms-catalog-snapshot@1';
const SNAPSHOT_MAX_CHARS = 3000000;
const snapshotKey = (siteName) => CATALOG_SNAPSHOT_SCHEMA + ':' + String(siteName).normalize('NFKC').trim().toLowerCase();
const browserStorage = () => (typeof localStorage === 'undefined' ? null : localStorage);
export function readCatalogSnapshot(siteName, storage = browserStorage()) {
  if (!siteName || !storage) return null;
  try {
    const raw = JSON.parse(storage.getItem(snapshotKey(siteName)) || 'null');
    const dataset = raw && raw.dataset;
    if (raw?.schema !== CATALOG_SNAPSHOT_SCHEMA || !sameName(raw.siteName, siteName) || !dataset
      || !Array.isArray(dataset.posts) || !Array.isArray(dataset.pages) || !Array.isArray(dataset.categories)
      || !Array.isArray(dataset.tags) || !dataset.site || !dataset.availability || !dataset.urls) return null;
    return {...dataset, media: Array.isArray(dataset.media) ? dataset.media : [], notices: [], fromCache: true, cachedAt: raw.savedAt || null, loadingMore: true};
  } catch { return null; }
}
export function writeCatalogSnapshot(siteName, dataset, storage = browserStorage()) {
  if (!siteName || !storage || !dataset || dataset.state === 'error') return false;
  try {
    const {manifest, editOverlay, notices, loadingMore, fromCache, ...rest} = dataset;
    const text = JSON.stringify({schema: CATALOG_SNAPSHOT_SCHEMA, siteName, savedAt: new Date().toISOString(), dataset: {...rest, manifest: null}});
    if (text.length > SNAPSHOT_MAX_CHARS) return false;
    storage.setItem(snapshotKey(siteName), text);
    return true;
  } catch { return false; }
}

// Last published settings document of this site, so the first view already
// has the site's title, navigation and colours. It is validated again on read.
const SETTINGS_CACHE_SCHEMA = 'qms-cms-settings-cache@1';
const settingsKey = (siteName) => SETTINGS_CACHE_SCHEMA + ':' + String(siteName).normalize('NFKC').trim().toLowerCase();
export function readSettingsCache(siteName, storage = browserStorage()) {
  if (!siteName || !storage) return null;
  try {
    const raw = JSON.parse(storage.getItem(settingsKey(siteName)) || 'null');
    if (raw?.schema !== SETTINGS_CACHE_SCHEMA || !sameName(raw.siteName, siteName)) return null;
    const read = readSettingsDocument(raw.document);
    return read.ok ? read.settings : null;
  } catch { return null; }
}
export function writeSettingsCache(siteName, document, storage = browserStorage()) {
  if (!siteName || !storage) return;
  try {
    if (!document) storage.removeItem(settingsKey(siteName));
    else storage.setItem(settingsKey(siteName), JSON.stringify({schema: SETTINGS_CACHE_SCHEMA, siteName, document}));
  } catch { /* storage full or unavailable: the next visit reads QDN */ }
}

function deferred() {
  let resolve; const promise = new Promise((done) => { resolve = done; });
  return {promise, resolve};
}

export function withCollaboration(base,config,options,createBase) {
  let promise=null, current=null, teamState=null, latest=null, stages=null;
  let documents=[], importRepos=[], origins=new Map();
  let publishedDocuments=new Map();
  const listeners=new Set();
  const siteName = discoverHostedQdnName('') || config.deployment?.name || config.admin.qdnName || config.site.ownerName;
  const denylist = createSourceDenylist(config.content.excludedSources);
  const emit=(dataset)=>{ latest=dataset; for (const listener of [...listeners]) { try { listener(dataset); } catch { /* a view error must not stop loading */ } } };

  /** Collaborative post-processing of one working catalog. The input is not
   * modified, so an intermediate view can be shown while loading continues. */
  function finalize(input,{bundles,ownOverlay,warnings,loadingMore}) {
    let dataset=structuredClone(input);
    const notes=[...warnings];
    // Legacy CLI uses numeric term ids; QMS uses category:/tag: keys. Public
    // routes are shared by slug, so bind their posts to one canonical term.
    for (const [termKey,itemKey] of [['categories','categoryIds'],['tags','tagIds']]) {
      const bySlug=new Map(),ids=new Map();
      for(const term of dataset[termKey]) {
        const canonical=bySlug.get(term.slug)||term;
        bySlug.set(term.slug,canonical);ids.set(String(term.id),String(canonical.id));
      }
      dataset[termKey]=[...bySlug.values()];
      for(const item of [...dataset.posts,...dataset.pages])item[itemKey]=[...new Set((item[itemKey]||[]).map(id=>ids.get(String(id))||String(id)))];
    }
    // Resolve one winner per item across all editors, never by author list order.
    const versions=new Map();
    const allOverlays=[{name:siteName,doc:ownOverlay},...bundles.map(bundle=>({name:bundle.name,doc:bundle.docs['qms-cms-edit-overlay']}))];
    for(const {name,doc} of allOverlays){
      if(!doc)continue;
      if(!readOverlay(doc).ok){notes.push(name+': invalid shared edits');continue;}
      for(const entry of doc.entries){const value={name,entry,time:entry.edited_at};const old=versions.get(String(entry.source_item_id));if(!old||newest(old,value)<0)versions.set(String(entry.source_item_id),value);}
    }
    const entries=[];
    for(const winner of versions.values()){
      const item=[...dataset.posts,...dataset.pages].find(item=>String(item.id)===String(winner.entry.source_item_id));
      if(!item)continue;
      if(winner.entry.state==='deleted'){dataset.posts=dataset.posts.filter(p=>p.id!==item.id);dataset.pages=dataset.pages.filter(p=>p.id!==item.id);continue;}
      if(winner.name!==siteName || !item.edited)entries.push(winner.entry);
    }
    if(entries.length)dataset=mergeOverlayCatalog(dataset,{schema:'qms-cms-edit-overlay@1',version:1,entries});
    for(const item of [...dataset.posts,...dataset.pages]){
      const winner=versions.get(String(item.id));
      item.collaborationVersion=winner?overlayVersion(winner.entry,winner.name):'';
      item.collaborationPublisher=winner?.name||item.collaborationPublisher||siteName;
    }
    for (const key of ['posts','pages'])dataset[key]=dataset[key].filter(item=>!denylist.deniesItem(item));
    dataset.posts.sort((a,b)=>stamp(b.publishedAt)-stamp(a.publishedAt));
    const slugs=new Set();for(const key of ['posts','pages'])dataset[key]=dataset[key].filter(item=>{const slug=key+':'+item.slug;if(slugs.has(slug)){notes.push('Conflicting slug skipped: '+item.slug);return false;}slugs.add(slug);return true;});
    if(dataset.posts.length||dataset.pages.length){if(dataset.state==='error'){dataset.state='partial';dataset.notices=dataset.notices.filter(n=>n.level!=='error');}dataset.availability={posts:true,pages:true,categories:true,tags:true};}
    if(notes.length)dataset.notices.push({code:'coauthor-content-partial',level:'warning',message:notes.join(' | ')});
    if(notes.length&&dataset.state==='ready')dataset.state='partial';
    // Owner overrides (term and media edits) apply last, over every editor's content.
    dataset=applyCatalogOverrides(dataset,dataset.nativeIndex);
    if(loadingMore)dataset.loadingMore=true;
    return dataset;
  }

  /** Everything one coauthor contributes, read without waiting for the owner catalog. */
  async function loadBundle(author,refresh) {
    const docs={}; const issues=[];
    // A complete listing shows which editorial documents exist, so absent ones
    // cost no read and no index confirmation.
    let known=null;
    try { const listing=await listAllPublisherDocuments(author.name); if(listing.complete) known=new Set(listing.rows.map(row=>row.identifier)); } catch { known=null; }
    await Promise.all(docIds.filter(id=>id!==EDITOR_IMPORTS_ID).map(async(id)=>{try{docs[id]=await readEditorDocument(siteName,author.name,id,{cache:true,known,timeoutMs:OPTIONAL_DOCUMENT_TIMEOUT_MS});}catch(error){issues.push(id+': '+error.message);}}));
    let imports=[];
    try{imports=await readPublisherImports(siteName,author.name,config.site.id,{cache:true,known});}catch(error){issues.push('imports: '+error.message);}
    // Each connected catalog loads at once; merge order stays the connection order.
    const loaded=await Promise.all(imports.map(async(candidate)=>{
      const childConfig={...config,site:{...config.site,id:candidate.siteId,ownerName:author.name},admin:{...config.admin,qdnName:author.name},content:{...config.content,manifestIdentifier:candidate.ref.identifier,legacyManifestIdentifier:''}};
      const repo=createBase(childConfig,{...options,trustedPublisher:author.name,importOnly:true});
      return {candidate,repo,imported:await repo.loadDataset(refresh)};
    }));
    return {name:author.name,docs,imports:loaded,issues};
  }

  /** One load run. Its stages resolve as soon as their part of the catalog is
   * final enough to answer lookups: own (owner catalog), members (coauthor
   * documents and imported catalogs), then the returned complete dataset. */
  async function load(refresh,run) {
    const collaborative = base.source !== 'fixture' && Boolean(siteName);
    // The team, its documents and its imported catalogs load alongside the
    // owner catalog instead of after it.
    const teamPromise = collaborative ? loadTeam(siteName,null,{cache:true}).catch((error)=>({ok:false,message:error.message})) : null;
    const bundlesPromise = teamPromise ? teamPromise.then((team)=>team.ok ? mapPool(team.active,4,(author)=>loadBundle(author,refresh)) : []) : null;
    bundlesPromise?.catch(()=>{});
    const own = await base.loadDataset(refresh);
    run.ownIds = new Set([...own.posts,...own.pages].map((item)=>item.id));
    if (!collaborative) { run.own.resolve(); run.members.resolve(); return own; }
    const team = await teamPromise; teamState=team;
    documents=[]; importRepos=[]; origins=new Map(); publishedDocuments=new Map();
    if (!team.ok) { run.own.resolve(); run.members.resolve(); return {...own,notices:[...own.notices,{code:'coauthor-registry-unavailable',level:'warning',message:'Coauthor content could not be verified: '+team.message}]}; }
    let dataset={...own,posts:own.posts.map(item=>({...item})),pages:own.pages.map(item=>({...item})),categories:[...own.categories],tags:[...own.tags],media:[...own.media],notices:[...own.notices]};
    const warnings=[];
    if (run.current) emit(finalize(dataset,{bundles:[],ownOverlay:own.editOverlay,warnings:[],loadingMore:true}));
    run.own.resolve();
    const bundles=await bundlesPromise;
    for(const bundle of bundles) {
      if(bundle.issues.length) warnings.push(bundle.name+': '+bundle.issues.join('; '));
      for(const {repo,imported} of bundle.imports) {
        importRepos.push({name:bundle.name,repo});
        if(imported.state==='error'){warnings.push(bundle.name+': '+imported.message);continue;}
        const merge=(existing,incoming)=>{
          const byId=new Map(existing.map(item=>[item.id,item]));
          for(const item of incoming){const old=byId.get(item.id);if(!old||stamp(item.updatedAt)>stamp(old.updatedAt)){byId.set(item.id,{...item,collaborationPublisher:bundle.name});origins.set(item.id,repo);}}
          return [...byId.values()];
        };
        dataset.posts=merge(dataset.posts,imported.posts);dataset.pages=merge(dataset.pages,imported.pages);
        for(const key of ['categories','tags']){const terms=new Map(dataset[key].map(term=>[term.id,term]));for(const term of imported[key])if(!terms.has(term.id))terms.set(term.id,term);dataset[key]=[...terms.values()];}
        dataset.media=[...dataset.media,...imported.media];
      }
      const raw=bundle.docs['qms-cms-native-index'];
      if(raw){
        const read=readNativeIndex(raw);
        if(!read.ok || ![config.site.id,standaloneSiteId(siteName)].includes(raw.site_id)){warnings.push(bundle.name+': invalid editorial content index');}
        else {
          const before=new Set([...dataset.posts,...dataset.pages].map(item=>item.id));
          dataset=mergeNativeCatalog(dataset,read.index,{supplement:true});
          for(const item of [...dataset.posts,...dataset.pages])if(!before.has(item.id))item.collaborationPublisher=bundle.name;
        }
      }
      documents.push(bundle);
    }
    if (run.current) emit(finalize(dataset,{bundles:documents,ownOverlay:own.editOverlay,warnings,loadingMore:true}));
    run.members.resolve();
    const direct=await readUnindexedPublisherContent({dataset,sourceDataset:own,names:[siteName,...team.active.map(author=>author.name)],siteName,denylist,ownerKeys:new Set([...own.posts,...own.pages].map(item=>item.type+':'+item.slug))});
    warnings.push(...direct.warnings);
    for (const entry of direct.found) {
      const key=entry.item.type==='page'?'pages':'posts';
      const existing=dataset[key].findIndex(item=>item.id===entry.item.id);
      if(existing>=0 && stamp(dataset[key][existing].updatedAt)>stamp(entry.item.updatedAt))continue;
      if(existing>=0)dataset[key][existing]=entry.item;else dataset[key].push(entry.item);
      publishedDocuments.set(entry.item.id,entry);
      for(const termKey of ['categories','tags'])for(const term of entry[termKey])if(!dataset[termKey].some(current=>current.id===term.id))dataset[termKey].push(term);
      dataset.media.push(...entry.content.media);
    }
    // Catalog-loaded Publisher items lack dates, terms and excerpt in their index.
    const completed=await enrichCatalogPublisherItems({items:[...dataset.posts,...dataset.pages].filter(item=>origins.has(item.id)),siteName,sourceOrigins:direct.sourceOrigins});
    warnings.push(...completed.warnings);
    const deniedIds=new Set(completed.denied);
    // Owner-excluded sources never appear, whichever reader found them.
    for (const key of ['posts','pages'])dataset[key]=dataset[key].filter(item=>!deniedIds.has(item.id)&&!denylist.deniesItem(item));
    for (const entry of completed.enriched)for(const termKey of ['categories','tags'])for(const term of entry[termKey])if(!dataset[termKey].some(current=>current.id===term.id))dataset[termKey].push(term);
    if (direct.found.length)dataset.notices.push({code:'publisher-content-discovered',level:'info',message:'Loaded '+direct.found.length+' additional published Publisher item(s) directly from QDN.'});
    return finalize(dataset,{bundles:documents,ownOverlay:own.editOverlay,warnings,loadingMore:false});
  }

  /** Starts a load run unless one is already running or done. */
  function ensureStarted(refresh=false) {
    if (promise && !refresh) return stages;
    if (stages) stages.current=false;
    if (refresh) { latest=null; current=null; clearCatalogReadCache(); }
    const run={own:deferred(),members:deferred(),ownIds:new Set(),current:true};
    stages=run;
    const started=load(refresh,run);
    promise=started;
    started.then((dataset)=>{
      run.own.resolve(); run.members.resolve();
      if (!run.current) return;
      current=dataset; emit(dataset);
      if (!dataset.fromCache) writeCatalogSnapshot(siteName,dataset);
    },()=>{ run.own.resolve(); run.members.resolve(); });
    return run;
  }
  async function complete() {
    let run=promise;
    for(;;) { const dataset=await run; if(run===promise) return dataset; run=promise; }
  }
  const findIn=(dataset,key,slug)=>dataset?.[key].find(item=>item.slug===slug||item.slugAliases?.includes(slug))||null;
  async function findItem(key,slug) {
    const run=ensureStarted();
    await run.own.promise;
    // An item already shown is answered at once; a missing one waits for the full catalog.
    return findIn(run.current ? latest : null,key,slug) || findIn(await complete(),key,slug);
  }

  const api={...base,
    /** options.onUpdate receives every intermediate catalog of this run, so
     * the first page can be shown before the slowest coauthor reads finish. */
    async loadDataset(refresh=false,loadOptions={}){
      const listener=typeof loadOptions.onUpdate==='function'?loadOptions.onUpdate:null;
      if(listener){listeners.add(listener);}
      ensureStarted(refresh);
      if(listener&&latest)listener(latest);
      try{current=await complete();return current;}finally{if(listener)listeners.delete(listener);}
    },
    findPost(slug){return findItem('posts',slug);},
    findPage(slug){return findItem('pages',slug);},
    async loadContent(item){
      const run=ensureStarted();
      await run.own.promise;
      if(!run.ownIds.has(item.id)||!sameName(item.contentRef?.name,siteName)||publishedDocuments.has(item.id)){
        // Coauthor items load from their own catalog once it is known; items
        // found only by the direct QDN scan wait for that scan.
        await run.members.promise;
        if(!origins.has(item.id))await complete();
      }
      const entry=publishedDocuments.get(item.id);
      // Shared overlays replace the original content reference and must still win.
      if(entry && item.contentRef?.identifier===entry.item.contentRef.identifier && sameName(item.contentRef?.name,entry.item.contentRef.name)) {
        const dataset=current||latest||await complete();
        const content={...entry.content,item};
        return {...content,html:rewriteMediaUrls(content.html,{media:content.media,bySourceUrl:dataset.urls.bySourceUrl,createUrl:createQdnResourceUrl,defaultName:item.contentRef.name})};
      }
      return (origins.get(item.id)||base).loadContent(item);
    },
    async loadSearchIndex(refresh=false){
      const dataset=await api.loadDataset(refresh);const own=await base.loadSearchIndex(refresh);
      if(!teamState?.ok)return own;
      const candidates=[...own.entries.map(entry=>({entry,name:siteName}))];const notices=[...own.notices];
      for(const entry of publishedDocuments.values())candidates.push({entry:entry.search,name:entry.item.contentRef.name});
      for(const bundle of documents){const raw=bundle.docs['qms-cms-search-index'];if(raw){const read=readSearchIndex(raw);if(read.ok)for(const entry of read.index.entries)candidates.push({entry,name:bundle.name});else notices.push(bundle.name+': search index is invalid.');}}
      for(const imported of importRepos){const read=await imported.repo.loadSearchIndex(refresh);for(const entry of read.entries||[])candidates.push({entry,name:imported.name});}
      const entries=[];
      for(const item of [...dataset.posts,...dataset.pages]){
        const matches=candidates.filter(c=>c.entry.type===item.type&&(String(c.entry.id)===String(item.id)||c.entry.slug===item.slug));
        matches.sort((a,b)=>(Number(sameName(a.name,item.contentRef?.name))-Number(sameName(b.name,item.contentRef?.name)))||stamp(a.entry.updated_at)-stamp(b.entry.updated_at));
        const selected=matches[matches.length-1];if(selected)entries.push({...selected.entry,id:item.id,slug:item.slug,title:item.title});
      }
      return {...own,ok:own.ok||entries.length>0,state:own.ok||entries.length?'ready':'missing',entries,notices};
    },
    async loadGalleries(){
      await ensureStarted().members.promise;const own=await base.loadGalleries();const values=new Map((own.catalog?.galleries||[]).map(gallery=>[gallery.id,{gallery,time:gallery.updatedAt,name:siteName}]));
      for(const bundle of documents){const raw=bundle.docs['qms-cms-galleries'];if(!raw)continue;const read=readGalleryCatalog(raw);if(!read.ok)continue;for(const gallery of read.catalog.galleries){const value={gallery,time:gallery.updatedAt,name:bundle.name};if(!values.has(gallery.id)||newest(values.get(gallery.id),value)<0)values.set(gallery.id,value);}}
      return {...own,catalog:{...own.catalog,galleries:[...values.values()].map(v=>v.gallery)}};
    },
    /** One list from the owner and all coauthors; the newest form of an entry wins. */
    async loadCatalogItems(kind){
      const own=await base.loadCatalogItems(kind);
      if(base.source==='fixture')return own;
      await ensureStarted().members.promise;
      const values=new Map(own.map(item=>[item.id,item]));
      for(const bundle of documents)for(const item of readCatalog(kind,bundle.docs[kind.identifier]).items)if(!values.has(item.id)||stamp(item.updatedAt)>stamp(values.get(item.id).updatedAt))values.set(item.id,item);
      return [...values.values()];
    },
    async loadSections(){
      await ensureStarted().members.promise;const own=await base.loadSections();let doc=own.doc;
      const changes=[];
      for(const bundle of [{name:siteName,docs:{'qms-cms-sections':own.doc}},...documents]){
        const raw=bundle.docs['qms-cms-sections'];if(!raw)continue;const read=readSections(raw,config.site.id);if(!read.ok)continue;
        for(const change of raw.editor_changes||[])changes.push({...change,name:bundle.name,time:change.updated_at});
      }
      changes.sort(newest);
      for(const change of changes){doc=applyAssignment(doc,{postId:change.post_id,slugs:change.slugs,hideFromHome:change.hideFromHome},{baseRevision:doc.revision,siteId:config.site.id,now:stamp(change.updated_at)}).doc;}
      return {...own,doc};
    }
  };
  return api;
}
