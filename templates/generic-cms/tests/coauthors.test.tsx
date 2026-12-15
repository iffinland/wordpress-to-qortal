import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { clearCatalogReadCache, resolveViewerIdentity, revalidateViewerIdentity, sha256Hex } from '../src/lib/qortal.js';
import { TEAM_ID, TEAM_SCHEMA, editorIdentifier, loadTeam, buildTeamChange, assertSharedDraftFresh, EDITOR_IMPORTS_ID } from '../src/lib/collaboration.js';
import { createCmsRepository } from '../src/lib/repository.js';
import { publishBatch, publishJsonResource, serialiseJsonDocument } from '../src/lib/publish.js';
import { publishOverlayDraft, publishNativePostDraft, deleteSharedItem } from '../src/lib/authoring.js';
import { emptyNativeIndex } from '../src/lib/nativeCatalog.js';
import { emptyOverlay } from '../src/lib/overlay.js';
import { cmsConfig } from '../src/config/cmsConfig';
import { readFixture, ownerIdentity } from './support/fixtures';
import { CoauthorsPanel } from '../src/pages/admin/CoauthorsPanel';
import { AdminPage } from '../src/pages/AdminPage';
import { App } from '../src/App';
import { storageScope } from '../src/lib/storageScope.js';
import { readSettingsDocument, defaultSettingsDraft, buildSettingsDocument, integrityOf } from '../src/lib/settings.js';

const site='Editorial Site',writer='Author One',other='Author Two';
const ownerAddress=ownerIdentity.address,writerAddress='QWriter11111111111111111111111111',otherAddress='QWriter22222222222222222222222222';
let account={address:writerAddress};let names=[writer];let registry:any;
let docs:Map<string,any>;let stored:Map<string,string>;let calls:any[];let records:Map<string,string>;let broken:Set<string>;
const key=(name:string,id:string)=>name+'|'+id;
const team=()=>({schema:TEAM_SCHEMA,version:1,canonical_site_name:site,owner_address:ownerAddress,revision:1,authors:[{name:writer,address:writerAddress},{name:other,address:otherAddress}]});
const config=()=>({...cmsConfig,deployment:{service:'WEBSITE' as const,name:site,identifier:'default'},site:{...cmsConfig.site,id:'site-fixture',ownerName:site},admin:{...cmsConfig.admin,qdnName:site},content:{...cmsConfig.content,manifestIdentifier:'qms-cms-manifest',legacyManifestIdentifier:''}});
function native(id:string,title:string,name=writer){return {id,type:'post',title,slug:id,status:'published',category_ids:[],tag_ids:[],published_at:'2026-11-26T10:00:00.000Z',updated_at:'2026-11-26T10:00:00.000Z',qdn:{service:'DOCUMENT',name,identifier:id}};}
async function putScoped(name:string,id:string,doc:any){docs.set(key(name,await editorIdentifier(id,site)),{...doc,canonical_site_name:site});}
function rows(name:string,id?:string){return [...docs.keys(),...stored.keys(),key(site,TEAM_ID)].filter((value,i,all)=>all.indexOf(value)===i).map(value=>{const [name,identifier]=value.split('|');return {service:'DOCUMENT',name,identifier};}).filter(row=>row.name===name&&(!id||row.identifier===id));}
beforeEach(()=>{
  registry=team();account={address:writerAddress};names=[writer];docs=new Map();stored=new Map();calls=[];broken=new Set();records=new Map([[site,ownerAddress],[writer,writerAddress],[other,otherAddress]]);
  Object.assign(window,{_qdnName:site,_qdnService:'WEBSITE',_qdnIdentifier:'default'});
  vi.stubGlobal('fetch',vi.fn(async(input:any)=>{
    const url=new URL(String(input),'http://localhost');
    if(url.pathname.startsWith('/names/address/')){const address=decodeURIComponent(url.pathname.slice(15));if(address.startsWith('QBad'))return {ok:false,status:400,json:async()=>({error:102,message:'invalid address'})};return {ok:true,status:200,json:async()=>[...records].filter(([,owner])=>owner===address).map(([name])=>({name,owner:address}))};}
    if(url.pathname.startsWith('/names/')){const asked=decodeURIComponent(url.pathname.slice(7));const name=[...records.keys()].find(entry=>entry.toLowerCase()===asked.toLowerCase())||asked;return {ok:records.has(name),status:records.has(name)?200:404,json:async()=>({name,owner:records.get(name)})};}
    if(url.pathname==='/arbitrary/resources/search')return {ok:true,json:async()=>rows(url.searchParams.get('name')||'',url.searchParams.get('identifier')||undefined)};
    const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent);const name=parts[2],id=parts[3];const k=key(name,id);
    if(broken.has(k))return {ok:false,status:404,json:async()=>({})};
    if(name===site&&id===TEAM_ID)return {ok:true,json:async()=>registry};
    const value=docs.get(k);if(value)return {ok:true,json:async()=>value};
    if(stored.has(k))return {ok:true,json:async()=>JSON.parse(atob(stored.get(k)!))};
    return {ok:false,status:404,json:async()=>({}),text:async()=>''};
  }));
  (window as any).qortalRequest=vi.fn(async(payload:any)=>{
    calls.push(payload);
    if(payload.action==='GET_USER_ACCOUNT')return account;
    if(payload.action==='GET_ACCOUNT_NAMES')return names.map(name=>({name}));
    if(payload.action==='GET_PRIMARY_NAME')return names[0];
    if(payload.action==='GET_NAME_DATA')return records.has(payload.name)?{name:payload.name,owner:records.get(payload.name)}:null;
    if(payload.action==='SEARCH_QDN_RESOURCES')return rows(payload.name,payload.identifier);
    if(payload.action==='PUBLISH_MULTIPLE_QDN_RESOURCES'){for(const item of payload.resources)stored.set(key(item.name,item.identifier),item.data64);return {ok:true};}
    if(payload.action==='PUBLISH_QDN_RESOURCE'){stored.set(key(payload.name,payload.identifier),payload.data64);return {signature:'confirmed'};}
    if(payload.action==='FETCH_QDN_RESOURCE')return stored.get(key(payload.name,payload.identifier))||null;
    if(payload.action==='GET_QDN_RESOURCE_STATUS')return {status:'NOT_FOUND'};
    return null;
  });
});
afterEach(()=>{cleanup();window.history.replaceState(null,'','/');vi.unstubAllGlobals();localStorage.clear();for(const k of ['_qdnName','_qdnService','_qdnIdentifier','qortalRequest'])delete (window as any)[k];});

describe('owner-managed editorial trust',()=>{
  it('grants editorial access to an address-pinned registered name, without owner rights',async()=>{
    const identity=await resolveViewerIdentity();expect(identity).toMatchObject({role:'coauthor',owner:false,canEdit:true,qdnName:writer,siteName:site});
    expect(storageScope({identity,siteId:'site-fixture',deployment:config().deployment})).not.toBeNull();
    render(<AdminPage identity={identity as any} qdnName={site} dataset={null} identityLoading={false} identityNotice="" onRefresh={()=>{}} />);expect(screen.getByRole('heading',{name:'Dashboard'})).toBeTruthy();expect(screen.queryByRole('link',{name:'Coauthors'})).toBeNull();expect(screen.getByRole('link',{name:'Publisher imports'})).toBeTruthy();
  });
  it('does not trust a matching account name without the pinned on-chain address',async()=>{account={address:otherAddress};names=[writer];expect((await resolveViewerIdentity()).role).toBe('reader');});
  it('revokes access if the coauthor name is transferred',async()=>{records.set(writer,'QNewOwner');expect((await resolveViewerIdentity()).role).toBe('reader');});
  it('revokes access if the canonical owner changes',async()=>{records.set(site,'QNewSiteOwner');expect((await resolveViewerIdentity()).role).toBe('reader');});
  it('does not grant access from query parameters or local storage',async()=>{registry.authors=[];localStorage.setItem('coauthors',JSON.stringify([writer]));window.history.replaceState(null,'','/?viewerName='+writer+'&name='+writer);expect((await resolveViewerIdentity()).role).toBe('reader');window.history.replaceState(null,'','/');});
  it('fails closed when a listed registry cannot be read',async()=>{broken.add(key(site,TEAM_ID));expect((await loadTeam(site)).ok).toBe(false);expect((await resolveViewerIdentity()).role).toBe('reader');});
  it('keeps canonical owner access independent of the team registry',async()=>{registry={invalid:true};account={address:ownerAddress};names=[site];expect((await resolveViewerIdentity()).role).toBe('owner');});
  it('revalidates revocation immediately before a batch and sends nothing',async()=>{const identity=await resolveViewerIdentity();registry.authors=[];const result=await publishBatch({identity,name:writer,resources:[{identifier:'post-test',document:{body:'x'}}],storage:localStorage,verifyTimeoutMs:50});expect(result.ok).toBe(false);expect(calls.filter(c=>c.action.startsWith('PUBLISH'))).toHaveLength(0);});
  it('detects account switches and hosting changes',async()=>{const identity=await resolveViewerIdentity();account={address:otherAddress};names=[other];expect((await revalidateViewerIdentity(identity)).ok).toBe(false);(window as any)._qdnName='Different Site';expect((await revalidateViewerIdentity(identity)).ok).toBe(false);});
  it('prevents coauthors from changing the registry or publishing under the owner name',async()=>{
    const identity=await resolveViewerIdentity();const registryWrite=await publishJsonResource({identity,name:writer,identifier:TEAM_ID,document:registry,title:'Registry',description:'',storage:localStorage});expect(registryWrite.ok).toBe(false);
    const ownerWrite=await publishBatch({identity,name:site,resources:[{identifier:'post-test',document:{body:'x'}}],storage:localStorage,verifyTimeoutMs:50});expect(ownerWrite.ok).toBe(false);expect(calls.filter(c=>c.action.startsWith('PUBLISH'))).toHaveLength(0);
  });
  it('only lets the owner prepare verified coauthor changes with a revision guard',async()=>{
    const identity=await resolveViewerIdentity();await expect(buildTeamChange({identity,names:[writer],baseRevision:1})).rejects.toThrow(/owner/);
    account={address:ownerAddress};names=[site];const owner=await resolveViewerIdentity();const doc=await buildTeamChange({identity:owner,names:[writer],baseRevision:1});expect(doc.authors).toEqual([{name:writer,address:writerAddress}]);expect(doc.revision).toBe(2);await expect(buildTeamChange({identity:owner,names:[writer],baseRevision:0})).rejects.toThrow(/changed/);
  });
  it('shows the owner coauthor controls and no management controls to coauthors',async()=>{
    account={address:ownerAddress};names=[site];const identity=await resolveViewerIdentity();render(<CoauthorsPanel identity={identity as any} onRefresh={()=>{}}/>);await screen.findByRole('button',{name:'Remove '+writer});expect(screen.getByRole('button',{name:'Review coauthor changes'})).toBeTruthy();
  });
  async function ownerPanel(){account={address:ownerAddress};names=[site];const identity=await resolveViewerIdentity();const view=render(<CoauthorsPanel identity={identity as any} onRefresh={()=>{}}/>);await screen.findByRole('button',{name:'Remove '+writer});return {identity,view};}
  function enter(value:string){fireEvent.change(screen.getByLabelText('Registered Qortal name'),{target:{value}});fireEvent.click(screen.getByRole('button',{name:'Add coauthor'}));}
  it('offers the registered names of an address instead of adding the address',async()=>{
    records.set('Third Name','QThird3333333333333333333333333333');records.set('Third Alias','QThird3333333333333333333333333333');
    await ownerPanel();enter('QThird3333333333333333333333333333');
    await screen.findByText(/This is a Qortal address, not a name/);expect(screen.queryByText('QThird3333333333333333333333333333')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Add Third Alias'}));
    expect(await screen.findByRole('button',{name:'Remove Third Alias'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Add Third Name'})).toBeNull();
    enter('QNone44444444444444444444444444444');await screen.findByText(/has no registered name/);
    enter('QBad777777777777777777777777777777');await screen.findByText(/it is not valid/);
  });
  it('does not add an unregistered name and adds a registered one with its exact spelling',async()=>{
    records.set('Mixed Case','QMixed5555555555555555555555555555');await ownerPanel();
    enter('No Such Name');await screen.findByText(/is not a registered Qortal name/);expect(screen.queryByRole('button',{name:'Remove No Such Name'})).toBeNull();
    enter('mixed case');expect(await screen.findByRole('button',{name:'Remove Mixed Case'})).toBeTruthy();expect(screen.getByText(/not saved on Qortal yet/,{selector:'p'})).toBeTruthy();
  });
  it('keeps an unpublished draft on this device until it is discarded',async()=>{
    records.set('Draft Name','QDraft666666666666666666666666666666');
    let {view}=await ownerPanel();enter('Draft Name');await screen.findByRole('button',{name:'Remove Draft Name'});
    fireEvent.click(screen.getByRole('button',{name:'Remove '+other}));
    view.unmount();({view}=await ownerPanel());
    expect(await screen.findByRole('button',{name:'Remove Draft Name'})).toBeTruthy();expect(screen.getByRole('button',{name:'Keep '+other})).toBeTruthy();
    expect(screen.getByText(/were restored/)).toBeTruthy();expect(calls.filter(c=>c.action.startsWith('PUBLISH'))).toHaveLength(0);
    fireEvent.click(screen.getByRole('button',{name:'Discard changes'}));expect(screen.queryByRole('button',{name:'Remove Draft Name'})).toBeNull();
    view.unmount();await ownerPanel();expect(screen.queryByRole('button',{name:'Remove Draft Name'})).toBeNull();expect(screen.queryByText(/were restored/)).toBeNull();
  });
  it('drops a restored draft when the published list changed meanwhile',async()=>{
    records.set('Draft Name','QDraft666666666666666666666666666666');
    const {view}=await ownerPanel();enter('Draft Name');await screen.findByRole('button',{name:'Remove Draft Name'});view.unmount();
    registry={...registry,revision:2};await ownerPanel();
    expect(screen.queryByRole('button',{name:'Remove Draft Name'})).toBeNull();expect(screen.getByText(/were discarded, because the coauthor list on Qortal has changed/)).toBeTruthy();
  });
});

describe('scoped author publications and merged content',()=>{
  it('publishes a native post, index and search under the author name, with exact byte read-back',async()=>{
    const identity=await resolveViewerIdentity();const result=await publishNativePostDraft({identity,name:writer,siteId:'site-fixture',draft:{id:'draft-new',title:'New author article',slug:'new-author-article',html:'<p>Author text</p>',categories:[],tags:[]},baseRevision:0,storage:localStorage,author:writer,timestamp:Date.parse('2026-11-26T10:00:00Z')});
    expect(result.ok).toBe(true);const sent=calls.find(c=>c.action==='PUBLISH_MULTIPLE_QDN_RESOURCES').resources;expect(sent.every((r:any)=>r.name===writer)).toBe(true);expect(sent.some((r:any)=>r.identifier===awaitId)).toBe(false);
    const idx=await editorIdentifier('qms-cms-native-index',site);expect(stored.has(key(writer,idx))).toBe(true);expect(JSON.parse(atob(stored.get(key(writer,idx))!)).canonical_site_name).toBe(site);
    const repo=createCmsRepository(config());const dataset=await repo.loadDataset();expect(dataset.posts.some((p:any)=>p.title==='New author article')).toBe(true);const content=await repo.loadContent(dataset.posts.find((p:any)=>p.slug==='new-author-article'));expect(content.html).toContain('Author text');
    const search=await repo.loadSearchIndex();expect(search.entries.some((e:any)=>e.title==='New author article')).toBe(true);
  },15000);
  it('preserves a settings document integrity hash after adding canonical-site binding',async()=>{
    const identity=await resolveViewerIdentity();const document=await buildSettingsDocument({draft:defaultSettingsDraft(cmsConfig),identity});const result=await publishJsonResource({identity,name:writer,identifier:'qms-cms-site-settings',document,title:'Settings',description:'',storage:localStorage,verifyTimeoutMs:100});expect(result.ok).toBe(true);const raw=JSON.parse(atob(stored.get(key(writer,await editorIdentifier('qms-cms-site-settings',site)))!));expect(raw.integrity.value).toBe(await integrityOf(raw));expect(readSettingsDocument(raw).ok).toBe(true);
  });
  it('keeps imports, author-native posts and cross-author edits together',async()=>{
    const raw:any=JSON.parse(JSON.stringify(readFixture('qms-cms-manifest.json')).split('QortalDemo').join(site));docs.set(key(site,'qms-cms-manifest'),raw);for(const [id,ref]of Object.entries<any>(raw.resources.by_identifier))docs.set(key(site,id),JSON.parse(JSON.stringify(readFixture(ref.local_path)).split('QortalDemo').join(site)));
    await putScoped(writer,'qms-cms-native-index',{...emptyNativeIndex('site-fixture'),revision:1,entries:[native('author-item','Author original')]});
    await putScoped(other,'qms-cms-edit-overlay',{...emptyOverlay('site-fixture'),revision:1,entries:[{source_item_id:'author-item',source_type:'post',source_slug:'author-item',slug:'author-item',title:'Edited by another author',content:{service:'DOCUMENT',name:other,identifier:'edited-article'},edited_at:'2026-11-26T11:00:00Z',state:'published'}]});
    const dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.some((p:any)=>p.title==='Hello Qortal')).toBe(true);expect(dataset.posts.filter((p:any)=>p.id==='author-item')).toHaveLength(1);expect(dataset.posts.find((p:any)=>p.id==='author-item')).toMatchObject({title:'Edited by another author',contentRef:{name:other}});
  });
  it('excludes contributions after revocation, even when the same repository was previously loaded',async()=>{
    await putScoped(writer,'qms-cms-native-index',{...emptyNativeIndex('site-fixture'),entries:[native('author-item','Visible author')]});const repo=createCmsRepository(config());expect((await repo.loadDataset()).posts.some((p:any)=>p.title==='Visible author')).toBe(true);registry.authors=[];expect((await repo.loadDataset(true)).posts.some((p:any)=>p.title==='Visible author')).toBe(false);
  });
  it('rejects an editorial index scoped to another canonical site',async()=>{await putScoped(writer,'qms-cms-native-index',{...emptyNativeIndex('site-fixture'),entries:[native('wrong','Must not appear')]});const id=await editorIdentifier('qms-cms-native-index',site);docs.get(key(writer,id)).canonical_site_name='Wrong site';const dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.some((p:any)=>p.title==='Must not appear')).toBe(false);});
  it('blocks a stale shared draft when another editor publishes an edit',async()=>{await putScoped(other,'qms-cms-edit-overlay',{...emptyOverlay('site-fixture'),entries:[{source_item_id:'shared-post',edited_at:'2026-11-26T11:00:00Z',state:'published',content_hash:'new'}]});const identity=await resolveViewerIdentity();await expect(assertSharedDraftFresh(identity,{sourceItemId:'shared-post',sharedVersion:''})).rejects.toThrow(/Another editor/);});
  it('uses deterministic site-specific resource identifiers',async()=>{expect(await editorIdentifier('qms-cms-native-index',site)).not.toBe(await editorIdentifier('qms-cms-native-index','Other Site'));expect((await editorIdentifier('qms-cms-native-index',site)).length).toBeLessThanOrEqual(64);});
});
const awaitId='qms-cms-native-index';

it('shows a direct Publisher post in the existing legacy newsletter category and search, and removes it after revocation',async()=>{
  const ref=(identifier:string)=>({service:'DOCUMENT',name:site,identifier});
  docs.set(key(site,'qms-cms-manifest'),{schema:'qms-cms-manifest@1',version:1,site:{id:'site-fixture',owner_name:site},entrypoints:{posts:ref('posts'),pages:ref('pages'),categories:ref('categories'),tags:ref('tags')}});
  for(const id of ['posts','pages','tags'])docs.set(key(site,id),[]);
  docs.set(key(site,'categories'),[{id:'590',slug:'newsletter',name:'Newsletter'}]);
  const identifier='qms-nszf6dmyg3tetrre-conuuhsif6sy7oxonln';
  docs.set(key(writer,identifier),{schema:'qms-qdn-content@1',version:1,canonical_site_name:site,id:'new-publisher',content_type:'post',publication_status:'publish',title:'New newsletter',qdn:{service:'DOCUMENT',name:writer,identifier},identity:{slug:'new-newsletter'},body:{html:'<p>New newsletter text</p>',text:'New newsletter text'},terms:{categories:[{key:'category:590',name:'Newsletter',slug:'newsletter'}]},dates:{published_at:'2026-11-19T21:00:00Z'}});
  const repo=createCmsRepository(config());const dataset=await repo.loadDataset();
  expect(dataset.categories.filter((term:any)=>term.slug==='newsletter')).toHaveLength(1);
  expect(dataset.posts.find((post:any)=>post.id==='new-publisher')?.categoryIds).toEqual(['590']);
  expect((await repo.loadSearchIndex()).entries.some((entry:any)=>entry.title==='New newsletter')).toBe(true);
  registry.authors=[];expect((await repo.loadDataset(true)).posts.some((post:any)=>post.id==='new-publisher')).toBe(false);
});

describe('Publisher and cross-editor end-to-end cases',()=>{
  async function installImport(name:string,id='qms-publisher-man-site-manifest-test') {
    const raw:any=JSON.parse(JSON.stringify(readFixture('qms-cms-manifest.json')).split('QortalDemo').join(name));
    docs.set(key(name,id),raw);
    for(const [resource,ref]of Object.entries<any>(raw.resources.by_identifier))docs.set(key(name,resource),JSON.parse(JSON.stringify(readFixture(ref.local_path)).split('QortalDemo').join(name)));
    return id;
  }
  it('automatically reads a coauthor Publisher catalog with the canonical site ID',async()=>{
    await installImport(writer);
    const repo=createCmsRepository(config());const dataset=await repo.loadDataset();const post=dataset.posts.find((p:any)=>p.slug==='hello-qortal');expect(post?.contentRef.name).toBe(writer);expect((await repo.loadContent(post)).html).toContain('neutral fixture site');
  });
  it('uses an explicit site-scoped connection for a different Publisher import identity',async()=>{
    const id=await installImport(writer);docs.get(key(writer,id)).site.id='another-import-id';
    let dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.some((p:any)=>p.slug==='hello-qortal')).toBe(false);
    await putScoped(writer,EDITOR_IMPORTS_ID,{schema:'qms-cms-imports@1',version:1,catalogs:[{service:'DOCUMENT',name:writer,identifier:id}]});
    clearCatalogReadCache(); // a new page view
    dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.some((p:any)=>p.slug==='hello-qortal')).toBe(true);
  });
  it('never accepts an import pointer to an unapproved publishing name',async()=>{
    const id=await installImport('Untrusted');await putScoped(writer,EDITOR_IMPORTS_ID,{schema:'qms-cms-imports@1',version:1,catalogs:[{service:'DOCUMENT',name:'Untrusted',identifier:id}]});const dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.some((p:any)=>p.slug==='hello-qortal')).toBe(false);
  });
  it('publishes another author’s edit as an overlay under the current author name',async()=>{
    await putScoped(other,'qms-cms-native-index',{...emptyNativeIndex('site-fixture'),entries:[native('shared-native','Original shared article',other)]});
    const identity=await resolveViewerIdentity();const result=await publishOverlayDraft({identity,name:writer,siteId:'site-fixture',draft:{id:'shared-native',sourceItemId:'shared-native',type:'post',sourceSlug:'shared-native',slug:'shared-native',title:'Edited by Author One',html:'<p>Shared edit</p>',sharedVersion:'',originalSlug:'shared-native'},baseRevision:0,storage:localStorage,author:writer,timestamp:Date.parse('2026-11-26T12:00:00Z')});
    expect(result.ok).toBe(true);const dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.find((p:any)=>p.id==='shared-native').title).toBe('Edited by Author One');expect(calls.filter(c=>c.action.startsWith('PUBLISH')).every(c=>c.name===writer||c.resources?.every((r:any)=>r.name===writer))).toBe(true);
  });
  it('hides another author’s item through an overlay without overwriting its source',async()=>{
    await putScoped(other,'qms-cms-native-index',{...emptyNativeIndex('site-fixture'),entries:[native('shared-native','Original shared article',other)]});
    const repo=createCmsRepository(config());const item=(await repo.loadDataset()).posts.find((p:any)=>p.id==='shared-native');const identity=await resolveViewerIdentity();const result=await deleteSharedItem({identity,name:writer,siteId:'site-fixture',item,baseRevision:0,storage:localStorage,onProgress:undefined});expect(result.ok).toBe(true);expect((await repo.loadDataset(true)).posts.some((p:any)=>p.id==='shared-native')).toBe(false);expect(stored.has(key(other,'shared-native'))).toBe(false);
  });
  it('shows the owner catalog first and adds coauthor content as a later stage',async()=>{
    await putScoped(other,'qms-cms-native-index',{...emptyNativeIndex('site-fixture'),entries:[native('shared-native','Original shared article',other)]});
    const updates:any[]=[];const repo=createCmsRepository(config());
    const final=await repo.loadDataset(false,{onUpdate:(next:any)=>updates.push(next)});
    expect(updates.length).toBeGreaterThanOrEqual(2);
    expect(updates[0].loadingMore).toBe(true);
    expect(updates[0].posts.some((p:any)=>p.id==='shared-native')).toBe(false);
    expect(updates[updates.length-1]).toBe(final);expect(final.loadingMore).toBeFalsy();
    expect(final.posts.find((p:any)=>p.id==='shared-native').collaborationPublisher).toBe(other);
    expect((await repo.findPost('shared-native'))?.id).toBe('shared-native');
    // A later subscriber is given the newest catalog at once.
    const late:any[]=[];await repo.loadDataset(false,{onUpdate:(next:any)=>late.push(next)});expect(late[0]).toBe(final);
  });
  it('merges cross-editor galleries and per-post page assignments',async()=>{
    await putScoped(writer,'qms-cms-galleries',{schema:'qms-cms-gallery@1',version:1,revision:1,galleries:[{id:'g',slug:'gallery',title:'Writer gallery',images:[],updatedAt:'2026-11-26T10:00:00Z'}]});
    await putScoped(other,'qms-cms-galleries',{schema:'qms-cms-gallery@1',version:1,revision:1,galleries:[{id:'g',slug:'gallery',title:'Shared gallery edit',images:[],updatedAt:'2026-11-26T11:00:00Z'}]});
    await putScoped(writer,'qms-cms-sections',{schema:'qms-cms-sections@1',version:1,sections:[],home_hidden_ids:[],editor_changes:[{post_id:'one',slugs:['files'],hideFromHome:true,updated_at:'2026-11-26T10:00:00Z'}]});
    await putScoped(other,'qms-cms-sections',{schema:'qms-cms-sections@1',version:1,sections:[],home_hidden_ids:[],editor_changes:[{post_id:'two',slugs:['files'],hideFromHome:false,updated_at:'2026-11-26T11:00:00Z'}]});
    const repo=createCmsRepository(config());expect((await repo.loadGalleries()).catalog.galleries[0].title).toBe('Shared gallery edit');const sections=await repo.loadSections();expect(sections.doc.sections[0].post_ids.sort()).toEqual(['one','two']);expect(sections.doc.home_hidden_ids).toEqual(['one']);
  });
  it('requires explicit owner approval to rebuild a previous owner’s registry',async()=>{
    records.set(site,'QNewOwner');account={address:'QNewOwner'};names=[site];const identity=await resolveViewerIdentity();await expect(buildTeamChange({identity,names:[],baseRevision:1})).rejects.toThrow(/previous/);expect((await buildTeamChange({identity,names:[],baseRevision:1,reset:true})).owner_address).toBe('QNewOwner');
  });
});

 it('opens the real App editor as a coauthor and edits another author’s native post',async()=>{
   await putScoped(other,'qms-cms-native-index',{...emptyNativeIndex('cms:editorial site'),entries:[native('shared-ui','Shared UI article',other)]});
   const content:any=JSON.parse(JSON.stringify(readFixture('content/post-design.json')));content.title='Shared UI article';docs.set(key(other,'shared-ui'),content);
   render(<App />);await screen.findByRole('link',{name:'Admin'},{timeout:10000});
   window.location.hash='#/admin/editor';window.dispatchEvent(new HashChangeEvent('hashchange'));
   await screen.findByRole('heading',{name:'Posts'},{timeout:10000});
   const edit=await screen.findByRole('button',{name:'Edit Shared UI article'},{timeout:10000});fireEvent.click(edit);
   expect((await screen.findByLabelText('Title') as HTMLInputElement).value).toBe('Shared UI article');
   expect(screen.queryByRole('link',{name:'Coauthors'})).toBeNull();
 },15000);

 it('keeps coauthor-native content visible across the first canonical import connection',async()=>{
   const identity=await resolveViewerIdentity();
   const result=await publishNativePostDraft({identity,name:writer,siteId:'generic-site',draft:{id:'before-import',title:'Before first import',slug:'before-first-import',html:'<p>Native</p>'},baseRevision:0,storage:localStorage,author:writer,timestamp:Date.parse('2026-11-26T10:00:00Z')});
   expect(result.ok).toBe(true);
   const dataset=await createCmsRepository(config()).loadDataset();expect(dataset.posts.some((post:any)=>post.id==='before-import')).toBe(true);
 });

 it('scopes private working state to the actual canonical host when deployment metadata is absent',async()=>{
   const identity=await resolveViewerIdentity();const one=storageScope({identity,siteId:'same-source'});expect(one?.binding.name).toBe(site);
   (window as any)._qdnName='Different canonical site';expect(storageScope({identity,siteId:'same-source'})).toBeNull();
 });
