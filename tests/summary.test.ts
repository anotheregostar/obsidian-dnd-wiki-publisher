import test from 'node:test';
import assert from 'node:assert/strict';
import { stringify } from 'yaml';
import { build } from '../src/core/build.js';
import { sessionContext } from '../src/core/chronology.js';
import { project } from '../src/core/visibility.js';
import { type Metadata, type Note } from '../src/core/model.js';
const p='1-Campaigns/Test/Chronicle.md';
const data=(extra:Metadata={})=>({type:'longsummary',template:'LongSummaryTemplate',campaign:'Test',session_date:'2026-01-02',...extra});
async function run(meta:Metadata,body:string,audience:'players'|'dm'='dm',others:Record<string,string>={}){
 const files:Record<string,string>={[p]:'---\n'+stringify(meta)+'---\n'+body,...others};
 return build({list:async()=>Object.keys(files),read:async path=>Buffer.from(files[path])},{audience,notes:Object.keys(files)});
}
const approved=(fields:string[]=[],body=false)=>({visibility:'players',player:{title:'Approved chronicle',slug:'chronicle',fields,body}});
test('summary preserves authored headings, prose, entity lists and tables without YAML duplication',async()=>{
 const r=await run(data({summary:'YAML_ONLY'}),'## Narrative\n\nFirst paragraph.\n\nSecond paragraph.\n\n## Entities\n- Entry\n\n| A | B |\n|---|---|\n| 1 | 2 |');
 const html=r.renderedPages[0].html;
 assert.match(html,/<h2>Narrative<\/h2>/);assert.match(html,/<p>First paragraph.<\/p>/);
 assert.ok(html.indexOf('Second paragraph')<html.indexOf('<h2>Entities'));
 assert.match(html,/<table>/);assert.doesNotMatch(html,/YAML_ONLY|infobox/);
});
test('session overview properties use projected fields, with body approval separate',async()=>{
 const m=data({type:'sessionsummary',template:'sessionsummarytemplate',campaign:'CAMPAIGN_SENTINEL',summary:'SUMMARY_SENTINEL',wiki:approved(['session_date'],true)});
 const r=await run(m,'# Overview\n\nDate: `=this.session_date`\n\nCampaign: `=this.campaign`','players');
 const html=r.renderedPages[0].html;assert.match(html,/2026-01-02/);assert.doesNotMatch(html,/SENTINEL/);
 const denied=await run({...m,wiki:approved(['session_date'])},'# BODY_SENTINEL','players');
 for(const bytes of denied.files.values())assert.doesNotMatch(Buffer.from(bytes).toString(),/SENTINEL/);
 assert.ok(denied.diagnostics.some(d=>d.code==='SUMMARY_BODY_NOT_INCLUDED'));
});
test('both summary families remain player default deny even with player-facing names',async()=>{
 for(const type of ['sessionsummary','longsummary','session_summary','long_session_summary']){
  assert.equal((await run(data({type,template:null}),'Private narrative','players')).pages,0);
  assert.equal((await run(data({type,template:null}),'Narrative')).pages,1);
 }
});
test('summary display titles avoid wikilink syntax and generic name while player titles win',async()=>{
 const r=await run(data({name:'Session Long Summary',title:'[[Chronicle]]'}),'Body');
 assert.equal(r.renderedPages[0].title,'Chronicle');
 assert.equal((await run(data({name:'Generic',title:'Custom title'}),'Body')).renderedPages[0].title,'Custom title');
 assert.equal((await run(data({title:'[[IDENTITY_SENTINEL]]',wiki:approved([],true)}),'Body','players')).renderedPages[0].title,'Approved chronicle');
});
test('summary versions and invalid dates fail; no authoring JavaScript executes',async()=>{
 await assert.rejects(run(data({template:'other'}),'Body'),/UNKNOWN_SUMMARY_TEMPLATE/);
 await assert.rejects(run(data({session_date:'2026-02-30'}),'Body'),/INVALID_SUMMARY_DATE/);
 await assert.rejects(run(data(),'\x60\x60\x60dataviewjs\ndv.pages()\n\x60\x60\x60'),/UNSUPPORTED_CODE_BLOCK/);
});
test('restricted source links, aliases and transclusions never expose identities',async()=>{
 const denied='1-Campaigns/Test/PRIVATE_SENTINEL.md';
 const r=await run(data({wiki:approved([],true)}),'[[PRIVATE_SENTINEL|ALIAS_SENTINEL]] ![[PRIVATE_SENTINEL]]','players',{[denied]:'---\nwiki:\n  visibility: hidden\n---\nBODY_SENTINEL'});
 for(const [path,bytes]of r.files)assert.doesNotMatch(path+Buffer.from(bytes).toString(),/SENTINEL/);
});
test('summary chronology supports folder-template types and refuses duplicate dates',()=>{
 const projected=(path:string,type:string)=>project({path,data:data({type,template:null}),body:'Body'} as Note,'dm',[])!;
 const origin=projected('1-Campaigns/Test/Quest.md','quest');
 const session=projected('1-Campaigns/Test/Session.md','session_summary');
 const long=projected('1-Campaigns/Test/Long.md','long_session_summary');
 session.data.chapter=['Chapter'];
 assert.equal(sessionContext(origin,[session,long],'2026-01-02').dateTarget,long);
 assert.equal(sessionContext(origin,[session,long],'2026-01-02').chapter,'Chapter');
 assert.throws(()=>sessionContext(origin,[long,{...long,path:'1-Campaigns/Test/Duplicate.md'}],'2026-01-02'),/AMBIGUOUS_SESSION_DATE/);
 assert.equal(sessionContext({...origin,data:{campaign:'Other'}},[session,long],'2026-01-02').dateTarget,undefined);
});
test('legacy property casing is diagnosed without guessing or broadening field approval',async()=>{
 const r=await run(data({wiki:approved(['session_date'],true)}),'Date: `=this.Date`','players');
 assert.ok(r.diagnostics.some(d=>d.code==='UNAVAILABLE_PROPERTY'));
 assert.doesNotMatch(r.renderedPages[0].html,/2026-01-02/);
});


