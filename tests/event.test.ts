import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEvent, eventMilestones, type EventContext } from '../src/renderers/event.js';
import { type ProjectedNote, type Metadata } from '../src/core/model.js';
import { project } from '../src/core/visibility.js';
import { bodyContracts, structuralBody } from '../src/core/templates.js';
import { build } from '../src/core/build.js';
import { stringify } from 'yaml';
const embed='\x60\x60\x60meta-bind-embed\n[[Event Body]]\n\x60\x60\x60';
const note=(data:Metadata={}):ProjectedNote=>({path:'1-Campaigns/Test/Festival.md',title:'Festival',slug:'festival',body:embed,assetApprovals:[],data:{type:'event',template:'eventtemplate',campaign:'Test',...data}});
const ctx=(notes:ProjectedNote[]=[]):EventContext=>({notes,value:async v=>v==null?'':String(v),image:async()=>'',participant:async r=>r,diagnostic:()=>{},dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>'});
test('Event Body golden sections, details and chronological involvement',async()=>{
 const n=note({name:'Festival',location:'Square',session_date:'2026-02-01',summary:'Arrival',timeline:['2026-02-01: Opened'],npc_activity:{'2026-02-01':{Scholar:'Read'},'2026-01-01':{Scholar:'Prepared'}},consequences:'Agreement',hooks_and_threads:'Next visit'});
 const html=await renderEvent(n,ctx());
 const expected='<aside class="infobox"><h2>Event Details</h2><table><tbody><tr><th scope="row">Event Name</th><td>Festival</td></tr><tr><th scope="row">Location</th><td>Square</td></tr><tr><th scope="row">Dates</th><td>2026-02-01</td></tr></tbody></table></aside>'+
 '<section class="callout" data-callout="plain-dark-blue"><h2>Event Summary</h2>Arrival</section>'+
 '<section class="callout" data-callout="plain-dark-blue"><h2>Timeline</h2><table><thead><tr><th>Session Date</th><th>Chapter</th><th>Milestone</th></tr></thead><tbody><tr><td>February 1, 2026</td><td>—</td><td>Opened</td></tr></tbody></table></section>'+
 '<section class="callout" data-callout="plain-dark-blue"><h2>NPC/PC Involvement</h2><table><thead><tr><th>Session Date</th><th>Name</th><th>Activity</th></tr></thead><tbody><tr><td>January 1, 2026</td><td>Scholar</td><td>Prepared</td></tr><tr><td>February 1, 2026</td><td>Scholar</td><td>Read</td></tr></tbody></table></section>'+
 '<section class="callout" data-callout="plain-dark-cyan"><h2>Consequences and Significance</h2>Agreement</section>'+
 '<section class="callout" data-callout="plain-dark-blue"><h2>Hooks and Threads</h2>Next visit</section>';
 assert.equal(html,expected);
});
test('event milestones preserve explicit dates, input order, positional dates and undated prose',()=>{
 const diagnostics:string[]=[];
 assert.deepEqual(eventMilestones(note({session_date:['2026-02-01','2026-01-01'],timeline:['2026-03-01 - Explicit','Positional','Undated']}),c=>diagnostics.push(c)),[
  {date:'2026-03-01',milestone:'Explicit'},{date:'2026-01-01',milestone:'Positional'},{date:undefined,milestone:'Undated'}]);
 assert.deepEqual(diagnostics,['UNDATED_EVENT_MILESTONE']);
 assert.deepEqual(eventMilestones(note({session_date:'2026-01-01'}),()=>{}),[{date:'2026-01-01',milestone:'—'}]);
 assert.throws(()=>eventMilestones(note({timeline:['2026-02-30: Invalid']}),()=>{}),/INVALID_EVENT_DATE/);
 assert.throws(()=>eventMilestones(note({timeline:[{bad:'value'}]}),()=>{}),/INVALID_EVENT_TIMELINE/);
});
test('event chapter/date joins use only matching projected campaigns and own chapter fallback',async()=>{
 const n=note({chapter:['Own chapter'],timeline:['2026-01-01: Milestone']});
 const session={...note({type:'sessionsummary',session_date:'2026-01-01',chapter:['Canonical chapter']}),path:'1-Campaigns/Test/Session.md'};
 const long={...note({type:'longsummary',session_date:'2026-01-01'}),path:'1-Campaigns/Test/Long.md',slug:'long'};
 let html=await renderEvent(n,ctx([session,long]));
 assert.match(html,/href="long.html">January 1, 2026/);assert.match(html,/Canonical chapter/);assert.doesNotMatch(html,/Own chapter/);
 html=await renderEvent(n,ctx([{...session,data:{...session.data,campaign:'Other'}}]));
 assert.match(html,/Own chapter/);assert.doesNotMatch(html,/Canonical chapter|href=/);
 html=await renderEvent({...n,data:{...n.data,campaign:undefined}},ctx([session,long]));
 assert.doesNotMatch(html,/Canonical chapter|href=/);
});
test('unapproved participant row is discarded before evaluating activity',async()=>{
 const n=note({npc_activity:{'2026-01-01':{Restricted:'ACTIVITY_SENTINEL',Scholar:'Approved'}}});
 const c=ctx();c.participant=async r=>r==='Restricted'?undefined:'Scholar';
 c.value=async v=>{assert.doesNotMatch(String(v),/SENTINEL/);return String(v??'');};
 const html=await renderEvent(n,c);assert.match(html,/Approved/);assert.doesNotMatch(html,/Restricted|SENTINEL/);
});
test('event field projection retains only a recognized structural embed without prose approval',async()=>{
 const raw=note({name:'NAME_SENTINEL',summary:'Approved',consequences:'CONSEQUENCE_SENTINEL',hooks_and_threads:'HOOK_SENTINEL',
 wiki:{visibility:'players',hidden_fields:['consequences'],player:{title:'Public event',slug:'public-event',fields:['summary','consequences']}}});
 raw.body='%% COMMENT_SENTINEL %%\n'+embed;
 const p=project(raw,'players',[])!;
 assert.equal(p.body,embed);assert.equal(p.data.name,'Public event');
 const html=await renderEvent(p,ctx());assert.match(html,/Approved/);assert.doesNotMatch(html,/SENTINEL/);
 assert.equal(structuralBody({...raw,body:embed+'\nEXTRA_PROSE'}),undefined);
});
test('event activity shape/date errors fail rather than silently discard content',async()=>{
 for(const npc_activity of [[],{'2026-01-01':'flat'}, {Scholar:'flat'},{'2026-02-30':{Scholar:'action'}}])
  await assert.rejects(renderEvent(note({npc_activity}),ctx()),/INVALID_EVENT/);
});
test('registered event template rejects missing, changed, ambiguous and unknown versions',async()=>{
 const path='1-Campaigns/Test/Festival.md';
 const noteText=(template='eventtemplate')=>'---\n'+stringify({type:'event',template})+'---\n'+embed;
 const run=(entries:Record<string,string>)=>build({list:async()=>Object.keys(entries),read:async p=>Buffer.from(entries[p])},{audience:'dm',notes:[path]});
 await assert.rejects(run({[path]:noteText()}),/MISSING_EVENT_BODY/);
 await assert.rejects(run({[path]:noteText(),'Templates/Event Body.md':'untrusted script'}),/TEMPLATE_CHANGED/);
 await assert.rejects(run({[path]:noteText(),'A/Event Body.md':'one','B/Event Body.md':'two'}),/AMBIGUOUS_TEMPLATE/);
 await assert.rejects(run({[path]:noteText('other')}),/UNKNOWN_EVENT_TEMPLATE/);
 assert.equal(bodyContracts.event.hash.length,64);
});
test('legacy ordinary event bodies remain explicit basic Markdown rather than silently using shared template',async()=>{
 const path='1-Campaigns/Test/Legacy.md';
 const r=await build({list:async()=>[path],read:async()=>Buffer.from('---\ntype: event\ntemplate: EventTemplate\n---\nLegacy prose')},{audience:'dm',notes:[path]});
 assert.ok(r.diagnostics.some(d=>d.code==='LEGACY_EVENT_BODY'));assert.match(r.renderedPages[0].html,/Legacy prose/);
});


test('participant lookup never re-emits raw alias/identity syntax, including surrounding whitespace',async()=>{
 const {Renderer}=await import('../src/core/render.js');
 const {Resolver}=await import('../src/core/links.js');
 const {Assets}=await import('../src/core/assets.js');
 const publicNpc={...note(),path:'1-Campaigns/Test/NPC_SENTINEL.md',title:'Archivist',slug:'archivist'};
 const event=note();
 const resolver=new Resolver([publicNpc,event],new Map([[publicNpc.path,publicNpc],[event.path,event]]),[]);
 const assets=new Assets({list:async()=>[],read:async()=>new Uint8Array()},[],'players',[]);
 const renderer=new Renderer('players',resolver,assets,[],undefined);
 assert.equal(renderer.participant('  [[NPC_SENTINEL|ALIAS_SENTINEL]]  ',event),'<a href="archivist.html">Archivist</a>');
 assert.equal(renderer.participant('MISSING_SENTINEL',event),undefined);
 assert.throws(()=>renderer.participant('[[NPC_SENTINEL#heading]]',event),/ANCHOR_REFERENCE_UNSUPPORTED/);
 assert.throws(()=>renderer.participant('',event),/INVALID_EVENT_PARTICIPANT/);
});

