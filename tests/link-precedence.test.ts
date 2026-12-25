import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import {Resolver} from '../src/core/links.js';
import {project} from '../src/core/visibility.js';
import type {Note,Metadata,Diagnostic} from '../src/core/model.js';
const root='1-Campaigns/Test/';
const raw=(path:string,data:Metadata={}):Note=>({path:root+path+'.md',data,body:''});
function resolver(notes:Note[],audience:'dm'|'players'='dm'){
 const diagnostics:Diagnostic[]=[];
 const visible=new Map(notes.flatMap(n=>{const p=project(n,audience,diagnostics);return p?[[n.path,p] as const]:[];}));
 return {r:new Resolver(notes,visible,diagnostics),diagnostics};
}
test('a unique exact basename wins over aliases shared by supplemental notes',()=>{
 const source=raw('Sessions/Current'),primary=raw('Party/Hero'),embed=raw('Party/Embeds/Hero Embed',{aliases:['Hero']}),backup=raw('Party/Backups/Hero Test',{aliases:['Hero']});
 const {r}=resolver([source,primary,embed,backup]);
 assert.equal(r.find('Hero',source.path)?.path,primary.path);
 assert.equal(r.find('Hero.md',source.path)?.path,primary.path);
 assert.equal(r.find('Hero Embed',source.path)?.path,embed.path);
});
test('relative and explicit full paths retain precedence even with same basenames and aliases',()=>{
 const source=raw('Sessions/Current'),relative=raw('Sessions/Hero'),primary=raw('Party/Hero'),alias=raw('Party/Embed',{aliases:['Hero']});
 const {r}=resolver([source,relative,primary,alias]);
 assert.equal(r.find('Hero',source.path)?.path,relative.path);
 assert.equal(r.find('1-Campaigns/Test/Party/Hero',source.path)?.path,primary.path);
});
test('genuine duplicate basenames still block; aliases cannot decide between them',()=>{
 const source=raw('Sessions/Current'),a=raw('Party/Hero'),b=raw('Other/Hero'),alternate=raw('Other/Alternate',{aliases:['Hero']});
 assert.throws(()=>resolver([source,a,b,alternate]).r.find('Hero',source.path),/AMBIGUOUS_LINK/);
});
test('unique aliases still resolve and ambiguous alias-only matches are withheld',()=>{
 const source=raw('Sessions/Current'),a=raw('Party/Hero',{aliases:['Nickname']}),b=raw('Other/Alternate',{aliases:['Nickname']});
 assert.equal(resolver([source,a]).r.find('Nickname',source.path)?.path,a.path);
 assert.throws(()=>resolver([source,a,b]).r.find('Nickname',source.path),/AMBIGUOUS_LINK/);
});
test('case-folded matches remain ambiguous if they do not have a unique exact match',()=>{
 const source=raw('Sessions/Current'),a=raw('Party/Hero'),b=raw('Other/HERO');
 const {r}=resolver([source,a,b]);
 assert.equal(r.find('Hero',source.path)?.path,a.path);
 assert.throws(()=>r.find('hero',source.path),/AMBIGUOUS_LINK/);
});
test('player projection never redirects a hidden exact note to a visible alias',async()=>{
 const policy=(title:string,slug:string)=>({visibility:'players',player:{title,slug,fields:[],body:true}});
 const entries:Record<string,string>={
  [root+'Sessions/Current.md']:'---\n'+stringify({wiki:policy('Session','session')})+'---\n[[HIDDEN_SENTINEL|LABEL_SENTINEL]] ![[HIDDEN_SENTINEL]]',
  [root+'Party/HIDDEN_SENTINEL.md']:'---\n'+stringify({wiki:{visibility:'dm'}})+'---\nSECRET_BODY_SENTINEL',
  [root+'Party/Alternate.md']:'---\n'+stringify({aliases:['HIDDEN_SENTINEL'],wiki:policy('Approved alternate','alternate')})+'---\nReviewed alternate',
 };
 const r=await build({list:async()=>Object.keys(entries),read:async p=>Buffer.from(entries[p])},{audience:'players',notes:Object.keys(entries)});
 const session=r.renderedPages.find(p=>p.slug==='session')!.html;
 assert.match(session,/Unavailable/);assert.doesNotMatch(session,/alternate\.html|Reviewed alternate|SENTINEL/);
 for(const [p,b] of r.files)assert.doesNotMatch(p+Buffer.from(b).toString(),/SENTINEL/);
 assert.equal(r.pages,2);
});
