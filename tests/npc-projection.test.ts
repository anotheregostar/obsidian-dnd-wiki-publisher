import test from 'node:test';
import assert from 'node:assert/strict';
import {projectNpc,makeNpcResolver} from '../src/core/npc-projection.js';
import {renderCoreNpc} from '../src/renderers/npc-core.js';
import type {Metadata,ProjectedNote,Note} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
const base='1-Campaigns/Test/',date='2026-01-02',next='2026-01-03';
const n=(p:string,d:Metadata):ProjectedNote=>({path:base+p+'.md',body:'',slug:p.split('/').at(-1)!,title:p.split('/').at(-1)!,data:{campaign:'Test',...d},assetApprovals:[]});
const npc=n('3 - NPC Summaries (Player Facing)/Hero NPC',{type:'npc',summary:'Stored overview',last_state:'Stored state',npc_relationships:{'[[PC|Persona One]]':{status:'Friendly',relationship:'Stored persona one'},'[[PC|Persona Two]]':{status:'Neutral',relationship:'Stored persona two'},'[[Missing]]':{status:'Neutral',relationship:'Unresolved reference'}}});
const pc=n('2 - The Party/PC',{type:'player',aliases:['PC Alias']}),rival=n('3 - NPC Summaries (Player Facing)/Rival',{type:'npc'}),event=n('7 - Events/Meeting',{type:'event'}),otherEvent=n('7 - Events/Unrelated',{type:'event'}),quest=n('4 - Quests/Task',{type:'quest'});
const ns=[npc,pc,rival,event,otherEvent,quest],paths=ns.map(n=>n.path);
const o=(day:string,d:Metadata):Note=>({path:base+'1 - Session Summaries/'+day+'/Test '+day+' Session Tracking.md',data:{campaign:'Test',session_date:day,type:'sessiontracking',...d},body:''});
const owners=new Map([['test|'+date,o(date,{entity_summary_updates:[{id:'old',entity:'[[Hero NPC]]',current_overview:'Imported overview',record_scope:'legacy_cumulative_baseline'},{id:'new',entity:'[[Hero NPC]]',current_overview:'Latest overview'}],
 timeline_beats:[{id:'s1',title:'Direct scene',summary:'SCENE_CONTEXT_ONLY',participants:['[[PC]]','[[Hero NPC]]'],related_event:'[[Meeting]]'},{id:'s2',title:'Linked scene',summary:'Shared scene',participants:['[[PC]]'],related_event:'[[Meeting]]'},{id:'s3',title:'Mere unrelated mention',summary:'NONACTOR_SCENE [[Hero NPC]]',participants:['[[Rival]]'],related_event:'[[Unrelated]]'},{id:'s4',title:'Archived scene',summary:'ARCHIVE_SCENE',record_scope:'undated_legacy_snapshot',participants:['[[Hero NPC]]']}],
 entity_details:[{id:'role',entity:'[[Meeting]]',participant:'[[Hero NPC]]',section:'involvement',text:'ACTOR_ROLE',beat_id:'s2'},{id:'otherRole',entity:'[[Unrelated]]',participant:'[[Rival]]',section:'involvement',text:'OTHER_ROLE [[Hero NPC]]',beat_id:'s3'},{id:'historic',entity:'[[Hero NPC]]',section:'event',participant:'[[Meeting]]',text:'ARCHIVED_ACCOUNT',record_scope:'undated_legacy_snapshot'},{id:'state',entity:'[[Hero NPC]]',section:'current_status',last_state:'TRACKING_STATE',latest_interaction:'Snapshot interaction',record_scope:'current_status_snapshot'},{id:'q',entity:'[[Task]]',participant:'[[Hero NPC]]',section:'involvement',text:'QUEST_ROLE'},{id:'rel',entity:'[[Hero NPC]]',participant:'[[PC Alias]]',section:'relationship',relationship_status:'Friendly',relationship_change:'established',relationship_description:'Recorded friendship',interaction:'Original interaction'},{id:'unchanged',entity:'[[Hero NPC]]',participant:'[[PC]]',section:'relationship',relationship_status:'Hostile',relationship_change:'interaction',interaction:'Later interaction without status change'},{id:'reverse',entity:'[[Rival]]',participant:'[[Hero NPC]]',section:'relationship',relationship_status:'Hostile',interaction:'REVERSE_SENTINEL'},{id:'hidden',entity:'[[Hero NPC]]',section:'event',participant:'[[Unrelated]]',text:'PRIVATE_SENTINEL',private:true},{id:'dup',entity:'[[Hero NPC]]',section:'timeline',text:'DUP_A'},{id:'dup',entity:'[[Hero NPC]]',section:'timeline',text:'DUP_B'}],
 npc_relationships:[{id:'unpaired',npc:'[[Hero NPC]]',current_state:'Relationship only',interaction:'Unpaired direct account'}],
 session_entity_mentions:[{id:'mention',entity:'[[Hero NPC]]',role:'Mention only'}]})],['test|'+next,o(next,{timeline_beats:[{id:'s2',title:'WRONG_DAY',summary:'Wrong-day scene',participants:['[[Rival]]']}],entity_summary_updates:[{id:'future',entity:'[[Hero NPC]]',current_overview:'Newest overview'}]})]]);
const model=()=>projectNpc(npc,ns,paths,owners);
test('NPC scene and event selections require explicit actor/owner links, preserve context without cross-session bleed',()=>{
 const m=model();assert.equal(m.overview?.value,'Newest overview');
 assert.deepEqual(m.scenes.flatMap(g=>g.entries.map(x=>x.scene.record.id)),['s1','s2']);assert.equal(m.scenes[0].entries[1].explicitParticipant,false);
 assert.equal(m.events.length,1);assert.equal(m.events[0].target.path,event.path);assert.deepEqual(m.events[0].dates.map(x=>x.date),[date]);assert.deepEqual(m.events[0].dates[0].accounts.map(x=>x.id),['role']);
 assert.equal(m.events[0].archive[0].record.text,'ARCHIVED_ACCOUNT');assert.equal(m.quests[0].target.path,quest.path);
 assert.equal(m.status.find(x=>x.label==='State')?.value,'Stored state');assert.equal(m.status.find(x=>x.label==='Latest interaction')?.source,'Tracking snapshot (not a dated event)');
 assert.equal(m.relationships.length,1);assert.equal(m.relationships[0].dated?.statusLabel,'Friendly');
 assert.deepEqual(m.relationships[0].group.manualEntries.map(x=>x.label),['Persona One','Persona Two']);assert.equal(m.unresolvedManual.length,1);
 assert.ok(m.direct.some(x=>x.id==='unpaired'));assert.ok(m.diagnostics.includes('CORE_NPC_DUPLICATE_RECORD'));
});
test('NPC reader separates scene context, event role, stored personas, unknown dates, and direct source references',async()=>{
 const c:EntityPageContext={notes:ns,value:async v=>Array.isArray(v)?v.join(', '):String(v??''),image:async()=>'',markdown:async v=>v,resolve:r=>ns.find(n=>n.path===r||n.title===r),dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>',diagnostic:()=>{}};
 const h=await renderCoreNpc(npc,'',c,model());
 for(const s of ['Newest overview','Stored overview','Stored NPC note','Tracking snapshot (not a dated event)','NPC-specific recorded accounts','SCENE_CONTEXT_ONLY','ACTOR_ROLE','ARCHIVED_ACCOUNT','Persona One','Persona Two','Original interaction','Later interaction without status change','Unresolved stored relationships','Unpaired direct account'])assert.ok(h.includes(s),s);
 assert.doesNotMatch(h,/NONACTOR_SCENE|OTHER_ROLE|WRONG_DAY|ARCHIVE_SCENE|PRIVATE_SENTINEL|REVERSE_SENTINEL|DUP_A|DUP_B|TRACKING_STATE/);
});
test('canonical same-campaign alias is unique; ambiguous and hidden exact references cannot resolve',()=>{
 const resolve=makeNpcResolver(npc,ns,paths);assert.equal(resolve('[[PC Alias]]')?.path,pc.path);
 const hidden=base+'3 - NPC Summaries (Player Facing)/PC Alias.md';assert.equal(makeNpcResolver(npc,ns,[...paths,hidden])('[[PC Alias]]'),undefined);
 const duplicate=n('3 - NPC Summaries (Player Facing)/Other',{type:'npc',aliases:['PC Alias']});assert.equal(makeNpcResolver(npc,[...ns,duplicate],[...paths,duplicate.path])('[[PC Alias]]'),undefined);
 assert.equal(resolve('[[PC#Anchor]]'),undefined);
});
