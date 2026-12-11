import {describe,it,expect,vi} from 'vitest';
import {publishedContentItem,readUnindexedPublisherContent,enrichCatalogPublisherItems} from '../src/lib/publisherContent.js';

const name='developer iffi', siteName='My Site';
const ref={service:'DOCUMENT',name,identifier:'qms-nszf6dmyg3tetrre-con25pvbpaoc6duuelo'};
function document(overrides:any={}) {return {
  schema:'qms-qdn-content@1',version:1,id:'src_wordpress_post-278386',content_type:'post',
  publication_status:'publish',title:'Published November post',qdn:ref,
  identity:{slug:'nwnw644',canonical_url:'https://example.org/nwnw644/'},
  dates:{published_at:'2026-11-19T21:37:14.000Z',modified_at:'2026-11-21T00:23:48.000Z'},
  body:{html:'<p>Published text</p>',text:'Published text',summary:'Summary'},
  media:[{role:'featured',url:'https://example.org/cover.jpg',qdn:{service:'IMAGE',name,identifier:'cover'}}],
  terms:{categories:[{key:'category:716',name:'NWNW',slug:'nwnw'}],tags:[]},...overrides
};}
const dataset=()=>({posts:[{id:'old',legacy:{oldUrl:'https://example.org/old/'},contentRef:{service:'DOCUMENT',name:siteName,identifier:'old'}}],pages:[]});
describe('published QMS documents without a catalog',()=>{
  it('reads the observed QMS format with dates, category, full text and featured QDN image',()=>{
    const entry=publishedContentItem(document(),ref,siteName,new Set(['example.org']))!;
    expect(entry.item.slug).toBe('nwnw644');expect(entry.item.publishedAt).toBe('2026-11-19T21:37:14.000Z');
    expect(entry.item.featuredImageRef?.identifier).toBe('cover');expect(entry.categories[0].slug).toBe('nwnw');
    expect(entry.search?.text).toBe('Published text');expect(entry.content.html).toBe('<p>Published text</p>');
  });
  it('rejects other source sites, forged publishers, drafts and a different canonical marker',()=>{
    const origins=new Set(['another.example']);
    expect(publishedContentItem(document(),ref,siteName,origins)).toBeNull();
    expect(publishedContentItem(document({canonical_site_name:siteName}),ref,siteName,origins)).not.toBeNull();
    expect(publishedContentItem(document({canonical_site_name:'Another CMS'}),ref,siteName,new Set(['example.org']))).toBeNull();
    expect(publishedContentItem(document({publication_status:'draft',canonical_site_name:siteName}),ref,siteName,origins)).toBeNull();
    expect(publishedContentItem(document({qdn:{...ref,name:'attacker'},canonical_site_name:siteName}),ref,siteName,origins)).toBeNull();
  });
  it('finds incomplete Publisher content without changing QDN or saved catalog choices',async()=>{
    const read=vi.fn(async()=>document());const search=vi.fn(async()=>[ref]);
    const result=await readUnindexedPublisherContent({dataset:dataset(),names:[name],siteName,read,search});
    expect(result.found).toHaveLength(1);expect(read).toHaveBeenCalledWith(ref);expect(result.warnings).toEqual([]);
  });
  it('keeps content visible after its catalog appears, without requiring a new manual connection',async()=>{
    const read=vi.fn(async()=>document());
    const result=await readUnindexedPublisherContent({dataset:dataset(),names:[name],siteName,read,search:async()=>[
      ref,{...ref,identifier:'qms-nszf6dmyg3tetrre-man-site-manifest-d67cb2ae5d'}
    ]});
    expect(result.found).toHaveLength(1);expect(read).toHaveBeenCalledTimes(1);
  });
  it('does not download content that is already represented by a connected catalog',async()=>{
    const initial:any=dataset();initial.posts.push({id:'already-indexed',contentRef:ref});
    const read=vi.fn(async()=>document());
    const result=await readUnindexedPublisherContent({dataset:initial,names:[name],siteName,read,search:async()=>[ref]});
    expect(result.found).toHaveLength(0);expect(read).not.toHaveBeenCalled();
  });
  it('reads only approved names and excludes resources returned under another name',async()=>{
    const read=vi.fn(async()=>document());const search=vi.fn(async()=>[{...ref,name:'not-approved'}]);
    const result=await readUnindexedPublisherContent({dataset:dataset(),names:[name],siteName,read,search});
    expect(search).toHaveBeenCalledWith(name,0);expect(result.found).toHaveLength(0);expect(read).not.toHaveBeenCalled();
  });
  it('uses an owner document to bind newer catalog formats to the source site',async()=>{
    const initial=dataset();initial.posts[0].legacy.oldUrl='';
    const read=vi.fn(async(ref:any)=>ref.name===siteName?{identity:{canonical_url:'https://www.example.org/old/'}}:document());
    const result=await readUnindexedPublisherContent({dataset:initial,names:[name],siteName,read,search:async()=>[ref]});
    expect(result.found).toHaveLength(1);expect(read).toHaveBeenCalledTimes(2);
  });
  it('leaves a coauthor copy out when the owner catalog already has the same post',async()=>{
    const read=vi.fn(async()=>document());
    const result=await readUnindexedPublisherContent({dataset:dataset(),names:[name],siteName,read,search:async()=>[ref],ownerKeys:new Set(['post:nwnw644'])});
    expect(result.found).toHaveLength(0);expect(result.warnings).toEqual([]);
    const other=await readUnindexedPublisherContent({dataset:dataset(),names:[name],siteName,read,search:async()=>[ref],ownerKeys:new Set(['page:nwnw644'])});
    expect(other.found).toHaveLength(1);
  });
  it('does not derive owner source identity from a previously connected coauthor catalog',async()=>{
    const merged=dataset();merged.posts[0].legacy.oldUrl='https://unrelated.example/old/';
    const raw=document({identity:{slug:'unrelated',canonical_url:'https://unrelated.example/new/'}});
    const result=await readUnindexedPublisherContent({dataset:merged,sourceDataset:dataset(),names:[name],siteName,read:async()=>raw,search:async()=>[ref]});
    expect(result.found).toHaveLength(0);
  });
});

describe('catalog-loaded Publisher items without index metadata',()=>{
  const origins=()=>new Set(['example.org']);
  const catalogItem=(overrides:any={})=>({id:'res_catalog',type:'post',slug:'nwnw644',title:'Catalog title',excerpt:'',categoryIds:[],tagIds:[],
    publishedAt:null,createdAt:null,updatedAt:null,contentRef:ref,featuredImageRef:{service:'IMAGE',name,identifier:'index-cover'},legacy:null,...overrides});
  it('fills dates, terms and excerpt from the item\'s own content document and keeps its identity',async()=>{
    const item:any=catalogItem();const read=vi.fn(async()=>document());
    const result=await enrichCatalogPublisherItems({items:[item],siteName,sourceOrigins:origins(),read});
    expect(read).toHaveBeenCalledWith(ref);expect(result.warnings).toEqual([]);
    expect(item.id).toBe('res_catalog');expect(item.contentRef).toBe(ref);expect(item.featuredImageRef.identifier).toBe('index-cover');
    expect(item.publishedAt).toBe('2026-11-19T21:37:14.000Z');expect(item.updatedAt).toBe('2026-11-21T00:23:48.000Z');
    expect(item.excerpt).toBe('Summary');expect(item.categoryIds).toEqual(['category:716']);
    expect(result.enriched[0].categories.map((term:any)=>term.slug)).toEqual(['nwnw']);
  });
  it('never overwrites metadata the index already carries and skips complete items',async()=>{
    const partial:any=catalogItem({publishedAt:'2026-01-01T00:00:00.000Z',categoryIds:['own-category']});
    const complete:any=catalogItem({id:'complete',publishedAt:'2026-01-01T00:00:00.000Z',categoryIds:['x'],excerpt:'Done'});
    const read=vi.fn(async()=>document());
    await enrichCatalogPublisherItems({items:[partial,complete],siteName,sourceOrigins:origins(),read});
    expect(read).toHaveBeenCalledTimes(1);
    expect(partial.publishedAt).toBe('2026-01-01T00:00:00.000Z');expect(partial.categoryIds).toEqual(['own-category']);
    expect(partial.tagIds).toEqual([]);expect(partial.excerpt).toBe('Summary');expect(partial.updatedAt).toBe('2026-11-21T00:23:48.000Z');
  });
  it('does not take metadata from another source site, another publisher, a draft or a different slug',async()=>{
    for (const raw of [
      document({identity:{slug:'nwnw644',canonical_url:'https://another.example/nwnw644/'}}),
      document({qdn:{...ref,name:'attacker'}}),
      document({publication_status:'draft'}),
      document({identity:{slug:'another-post',canonical_url:'https://example.org/another-post/'}})
    ]) {
      const item:any=catalogItem();
      const result=await enrichCatalogPublisherItems({items:[item],siteName,sourceOrigins:origins(),read:async()=>raw});
      expect(result.enriched).toHaveLength(0);expect(item.publishedAt).toBeNull();expect(item.categoryIds).toEqual([]);
    }
  });
  it('keeps the item visible and reports when its content cannot be read',async()=>{
    const item:any=catalogItem();
    const result=await enrichCatalogPublisherItems({items:[item],siteName,sourceOrigins:origins(),read:async()=>{throw Error('offline');}});
    expect(result.enriched).toHaveLength(0);expect(result.warnings).toHaveLength(1);expect(item.title).toBe('Catalog title');
  });
});
