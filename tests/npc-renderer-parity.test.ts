import test from 'node:test';
import assert from 'node:assert/strict';
import {projectNpc} from '../src/core/npc-projection.js';
import {renderCoreNpc} from '../src/renderers/npc-core.js';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
const campaign='Test',base='1-Campaigns/Test/',date='2026-01-02',next='2026-01-03';
const page=(p:string,data:Metadata):ProjectedNote=>({path:base+p+'.md',data:{campaign,...data},title:p.split('/').at(-1)!,slug:p.split('/').at(-1)!,body:'',assetApprovals:[]});
const npc=page('3 - NPC Summaries (Player Facing)/Hero NPC',{type:'npc',summary:'Original overview',npc_events:{
 '[[Meeting]]':{summary:'Same dated narrative',outcome:'A unique retained archive outcome',locations:['[[Place]]']},
 '[[Other Meeting]]':{summary:'Same dated narrative',outcome:'A genuinely distinct event archive'},
 },revealed_secrets:{shared_personal:['PLAYER_SECRET'],plot_hooks:['PLOT_HOOK_SENTINEL']},abilities_items:{abilities_skills:[{label:'Arcane skill',description:'Description without raw map keys.'}],inventory_assets:{possessions:['A staff','[Unknown]'],resources_connections:'An ally',wealth:'[None]'}}});
const other=page('3 - NPC Summaries (Player Facing)/Other NPC',{type:'npc'});
const event=page('7 - Events/Meeting',{type:'event',related_npcs:['[[Hero NPC]]'],session_date:[date,next],npc_activity:{[date]:{'[[Hero NPC]]':'Same dated narrative'},[next]:{'[[Hero NPC]]':'Same dated narrative'}}});
const event2=page('7 - Events/Other Meeting',{type:'event'}),loc=page('5 - Locations/Place',{type:'location'});
const notes=[npc,other,event,event2,loc];const paths=notes.map(n=>n.path);
const owner=(d:string,data:Metadata):Note=>({path:base+'1 - Session Summaries/'+d+'/Test '+d+' Session Tracking.md',data:{campaign,type:'sessiontracking',session_date:d,...data},body:''});
const owners=new Map([['one',owner(date,{
 timeline_beats:[
  {id:'s1',title:'Participant scene',order:2,summary:'Participant context',participants:['[[Hero NPC]]'],related_event:'[[Meeting]]'},
  {id:'s2',title:'Anchored actor scene',order:1,summary:'Anchor context',participants:['[[Other NPC]]'],related_event:'[[Meeting]]'},
  {id:'s3',title:'Reference only',summary:'NEVER_REF_ONLY',participants:['[[Other NPC]]'],related_npcs:['[[Hero NPC]]'],related_event:'[[Meeting]]'},
  {id:'s4',title:'Conflict',summary:'NEVER_CONFLICT',participants:['[[Other NPC]]']},
  {id:4,title:'Duplicate numeric id',summary:'NEVER_DUP',participants:['[[Hero NPC]]']},{id:'4',title:'Duplicate string id',summary:'NEVER_DUP',participants:['[[Hero NPC]]']},
  {id:'hidden',title:'Hidden scene',summary:'NEVER_HIDDEN',participants:['[[Hero NPC]]'],visibility:'dm'},
 ],
 entity_details:[
  {id:'r1',entity:'[[Meeting]]',section:'involvement',participant:'[[Hero NPC]]',beat_id:'s2',text:'Anchored involvement'},
  {id:'r2',entity:'[[Hero NPC]]',section:'event',participant:'[[Meeting]]',text:'Same dated narrative',locations:['[[Place]]']},
  {id:'r3',entity:'[[Hero NPC]]',section:'event',participant:'[[Meeting]]',text:'Same dated narrative',outcome:'Distinct dated outcome'},
  {id:'r4',entity:'[[Hero NPC]]',section:'event',participant:'[[Meeting]]',text:'Same dated narrative',record_scope:'undated_legacy_snapshot'},
  {id:'r5',entity:'[[Hero NPC]]',section:'event',participant:'[[Meeting]]',text:'Distinct migrated archive',record_scope:'undated_legacy_snapshot'},
  {id:'r6',entity:'[[Hero NPC]]',section:'timeline',text:'Conflicting link account',beat_id:'s4',beat_ids:['s2']}
 ],
 entity_activity:[{id:'generic',entity:'[[Hero NPC]]',activity_kind:'faction mention',summary:'Non-actor activity',beat_id:'s3'}]
})],['two',owner(next,{timeline_beats:[{id:'s2',title:'Different day',summary:'NEVER_WRONG_DAY',participants:['[[Other NPC]]']}]})]]);
const model=()=>projectNpc(npc,notes,paths,owners);
const ctx:EntityPageContext={notes,value:async v=>Array.isArray(v)?v.join(', '):String(v??''),image:async()=>'',markdown:async v=>v,resolve:r=>notes.find(n=>n.path===r||n.title===r),dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>',diagnostic:()=>{}};
test('NPC timeline uses exact participants or stable same-owner actor links and native scene order, never related refs alone',()=>{
 const m=model();assert.deepEqual(m.scenes.flatMap(g=>g.entries.map(s=>s.scene.record.id)),['s2','s1']);
 assert.deepEqual(m.events[0].dates[0].scenes.map(s=>s.record.id),['s2','s1']);
 assert.ok(m.diagnostics.includes('CORE_NPC_DUPLICATE_RECORD'));
 assert.equal(m.archived.length,0,'event archives are not repeated in global archive');
});
test('deduplicate event/date accounts, preserve distinct dated details and suppress archival reading clutter',async()=>{
 const html=await renderCoreNpc(npc,'ADDITIONAL_AUTHORED_SENTINEL',ctx,model());
 assert.match(html,/PLAYER_SECRET/);
 assert.doesNotMatch(html,/PLOT_HOOK_SENTINEL|ADDITIONAL_AUTHORED_SENTINEL|Stored NPC-note overview|NEVER_REF_ONLY|NEVER_CONFLICT|NEVER_DUP|NEVER_HIDDEN|NEVER_WRONG_DAY/);
 assert.doesNotMatch(html,/Distinct migrated archive|A unique retained archive outcome|A genuinely distinct event archive|Historical source references|Other recorded activity and references/);
 assert.equal((html.match(/Same dated narrative/g)||[]).length,1,'one canonical dated account');
 assert.match(html,/Distinct dated outcome/);
 assert.match(html,/class="npc-native-relationships"/);
 assert.match(html,/Arcane skill.*Description without raw map keys/s);
 assert.match(html,/Resources Connections.*An ally/s);
 assert.doesNotMatch(html,/resources_connections|\[Unknown\]|\[None\]/);
});
