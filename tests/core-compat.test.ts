import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import {CorePreview} from '../src/core/core-compat.js';
import type {Metadata,ProjectedNote} from '../src/core/model.js';
const campaign='Test';
const prefix='1-Campaigns/Test/1 - Session Summaries/2026-01-02/';
const tracking=prefix+'Test 2026-01-02 Session Tracking.md';
const summary=prefix+'Test 2026-01-02 Session Summary.md';
const npc='1-Campaigns/Test/NPCs/Alex.md';
const other='1-Campaigns/Other/1 - Session Summaries/2026-01-02/Other 2026-01-02 Session Tracking.md';
const fm=(data:Metadata,body='')=>'---\n'+stringify(data)+'---\n'+body;
const trackingData={type:'sessiontracking',campaign,session_date:'2026-01-02',session_entity_mentions:[{id:'mention1',entity:'[[Alex]]',category:'npc',role:'Approved role'},{id:'secret1',entity:'[[Alex]]',role:'PRIVATE_ROW_SENTINEL',dm_only:true}],timeline_beats:[{id:'scene1',title:'Scene title',summary:'Scene narrative',participants:['[[Alex]]']}],pcs_present:['[[Alex]]'],entity_details:[{id:'detail1',entity:'[[Alex]]',section:'events',text:'History narrative'}]};
const body='## Mentions\n\n```session-report\nsection: mentions\n```\n\n> ```session-embed\n> view: timeline\n> ```';
function fixture(player=false,extra:Record<string,string>={}){
 const files:Record<string,string>={
 [summary]:fm({type:'sessionsummary',campaign,session_date:'2026-01-02',...(player?{wiki:{visibility:'players',player:{title:'Public session',slug:'session',fields:['campaign','session_date'],body:true}}}:{})},body),
 [tracking]:fm(trackingData),
 [npc]:fm({type:'npc',campaign}),
 [other]:fm({...trackingData,campaign:'Other',session_entity_mentions:[{entity:'[[Alex]]',role:'OTHER_CAMPAIGN_SENTINEL'}]}),...extra};
 const reads:string[]=[];
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>{reads.push(p);return Buffer.from(files[p]);}};
 return {vault,reads};
}
test('DM preview resolves only canonical matching-campaign Tracking; hidden rows and raw block syntax omitted',async()=>{
 const {vault,reads}=fixture();
 const r=await build(vault,{audience:'dm',notes:[summary]});
 const html=r.renderedPages[0].html;
 assert.match(html,/Approved role/);assert.match(html,/Scene narrative/);
 assert.doesNotMatch(html,/PRIVATE_ROW_SENTINEL|OTHER_CAMPAIGN_SENTINEL|<pre><code|session-report/);
 assert.ok(reads.includes(tracking));assert.ok(!reads.includes(other));
});
test('player Core block fails closed before loading unapproved Tracking',async()=>{
 const {vault,reads}=fixture(true);
 await assert.rejects(build(vault,{audience:'players',notes:[summary]}),/CORE_PLAYER_REVIEW_REQUIRED/);
 assert.ok(!reads.includes(tracking));assert.ok(!reads.includes(other));
});
test('unknown dynamic block produces visible diagnostic in DM preview, not raw source',async()=>{
 const {vault}=fixture(false,{[summary]:fm({type:'sessionsummary',campaign,session_date:'2026-01-02'},'```session-new-feature\nPRIVATE_CONFIG_SENTINEL\n```')});
 const r=await build(vault,{audience:'dm',notes:[summary]});
 assert.match(r.renderedPages[0].html,/Unsupported Campaign Core block/);
 assert.doesNotMatch(r.renderedPages[0].html,/PRIVATE_CONFIG_SENTINEL/);
 assert.ok(r.diagnostics.some(d=>d.code==='CORE_DYNAMIC_BLOCK_UNSUPPORTED'));
});
test('pinned engine supplies entity history and ignores hidden records, scoped by canonical identity',async()=>{
 const {vault}=fixture();
 const ctx=await CorePreview.load(vault,await vault.list(),[{path:npc,data:{campaign,type:'npc'},body:'',title:'Alex',slug:'alex',assetApprovals:[]}],[]);
 const n:ProjectedNote={path:npc,data:{campaign,type:'npc'},body:'',title:'Alex',slug:'alex',assetApprovals:[]};
 const html=await ctx.history(n,async v=>String(v));
 assert.match(html,/History narrative/);assert.match(html,/Approved role/);
 assert.doesNotMatch(html,/PRIVATE_ROW_SENTINEL|OTHER_CAMPAIGN_SENTINEL/);
});
test('hidden Tracking owner is withheld and source text never rendered',async()=>{
 const {vault}=fixture(false,{[tracking]:fm({...trackingData,wiki:{visibility:'hidden'}})});
 const r=await build(vault,{audience:'dm',notes:[summary]});
 assert.match(r.renderedPages[0].html,/Tracking source unavailable/);
 assert.doesNotMatch(r.renderedPages[0].html,/Approved role/);
});

test('Core blocks in Tracking narrative are withheld instead of recursively expanding',async()=>{
 const rdata={...trackingData,session_entity_mentions:[{id:'r1',entity:'[[Alex]]',category:'npc',role:'\n```session-report\nsection: mentions\n```'}]};
 const {vault}=fixture(false,{[tracking]:fm(rdata)});
 const r=await build(vault,{audience:'dm',notes:[summary]});
 assert.match(r.renderedPages[0].html,/Unsupported nested Campaign Core block/);
 assert.ok(r.diagnostics.some(d=>d.code==='CORE_DYNAMIC_BLOCK_UNSUPPORTED'));
});
test('Quest state comes from pinned engine and snapshots are not displayed as dated activity',async()=>{
 const quest='1-Campaigns/Test/Quests/Goal.md';
 const rdata={...trackingData,entity_details:[{id:'objective1',entity:'[[Goal]]',section:'objective',text:'Find key',completed:true,record_scope:'current_status_snapshot'}],quest_progress:[{id:'progress1',quest:'[[Goal]]',status:'active',update:'Searched',open_objectives:['Find door']}]};
 const {vault}=fixture(false,{[tracking]:fm(rdata),[quest]:fm({type:'quest',campaign})});
 const n:ProjectedNote={path:quest,data:{type:'quest',campaign},title:'Goal',slug:'goal',body:'',assetApprovals:[]};
 const ctx=await CorePreview.load(vault,await vault.list(),[n],[]);
 const html=await ctx.history(n,async v=>String(v));
 assert.match(html,/Last recorded quest status: active/);
 assert.match(html,/Find key/);
 assert.match(html,/Find door/);
 assert.doesNotMatch(html,/2026-01-02 · Entity details/);
});
