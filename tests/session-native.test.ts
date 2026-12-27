import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSessionNative,projectCampaignHandoff,sessionResolver,sessionTranscript} from '../src/core/session-native-projection.js';
import {renderSessionNative} from '../src/renderers/session-native.js';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';
const campaign='Test',date='2026-11-21',prior='2026-10-17';
const base=(day:string)=>'1-Campaigns/Test/1 - Session Summaries/'+day+'/Test '+day;
const tracking=(day:string,fields:Metadata):Note=>({path:base(day)+' Session Tracking.md',data:{type:'sessiontracking',campaign,session_date:day,...fields},body:''});
const entity=(name:string,type:string,extra:Metadata={}):ProjectedNote=>({path:'1-Campaigns/Test/Entities/'+name+'.md',title:name,slug:name,assetApprovals:[],data:{type,campaign,...extra},body:''});
const pc=entity('Hero','player',{aliases:['H']});const npc=entity('Sage','npc');const loc=entity('Hall','location');const event=entity('Feast','event');const faction=entity('Order','faction');const quest=entity('Quest','quest');const stone=entity('Stone','item');
const receiver:ProjectedNote={path:base(date)+' Session Summary.md',title:'Test session',slug:'test',assetApprovals:[],data:{type:'sessionsummary',campaign,session_date:date,note_schema_version:2,session_tracking_note:'[['+base(date)+' Session Tracking]]',dashboard_title:'Curated title',session_hook:'Curated question?',previously_on:'Curated previous',closing_state:'Curated closing',dashboard_key_locations:['[[Hall]]'],dashboard_key_highlights:['Feast highlight'],dm:'DM'},body:''};
const tr='1-Campaigns/Test/1 - Session Summaries/'+date+'/Transcript/Test '+date+' Final Transcript.md#L1-L20';
const scene={id:'s1',title:'A feast',summary:'Scene body',scene_type:'Roleplay',participants:['[[Hero]]','[[Sage]]'],location:'[[Hall]]',related_event:'[[Feast]]',transcript_reference:tr};
const item={id:'gold',item:'Gold pieces',action:'updated',certainty:'confirmed',quantity:1000,session_summary:'Given to a friend'};
const data:Metadata={
 pcs_present:['[[Hero]]'],pcs_absent:[],npcs:['[[Sage]]'],locations:['[[Hall]]'],events:['[[Feast]]'],factions:['[[Order]]'],quests:['[[Quest]]'],items:['[[Stone]]'],dashboard_title:'Conflicting tracker title',session_hook:'Conflict',
 timeline_beats:[scene,{...scene,id:'s2',title:'Another part',scene_type:'Discovery'},{...scene,id:'hidden',title:'HIDDEN_SCENE',private:true},{...scene,id:'dupe',title:'DUPLICATE_SCENE'},{...scene,id:'dupe',title:'DUPLICATE_SCENE2'}],
 highlights:[{...scene,id:'h1',category:'Roleplay',beat_id:'s1'},{...scene,id:'h2',category:'Discovery',beat_id:'s2'},{...scene,id:'other',summary:'OTHER_CAMPAIGN',event_date:'2020-01-01'}],
 session_entity_mentions:[{id:'m1',category:'npc',entity:'[[Sage]]',role:'NPC role'},{id:'m2',category:'location',entity:'[[Hall]]',appearance:'visited',role:'Location role'},{id:'m3',category:'event',entity:'[[Feast]]',role:'Event mention'},{id:'m4',category:'faction',entity:'[[Order]]',role:'Faction mention'}],
 entity_activity:[{id:'event1',entity:'[[Feast]]',activity_kind:'Event',summary:'Actual event activity',beat_id:'s1',transcript_reference:tr},{id:'faction1',entity:'[[Order]]',activity_kind:'Faction activity',summary:'Actual faction activity'},{id:'pc1',entity:'[[Hero]]',activity_kind:'PC activity',summary:'Actual player action'}],
 character_arcs:[{id:'arc1',character:'[[Hero]]',title:'Arc title',development:'Arc detail',next_step:'Arc next',status:'active'}],
 quest_progress:[{id:'quest1',quest:'[[Quest]]',change:'started',status:'Active',update:'Quest update',open_objectives:['Find door']}],
 inventory_log:[item,{...item,id:'item2',item:'[[Stone]]',quantity:1,session_summary:'Item update'}],
 session_discoveries:[{id:'d1',text:'Found lore'}],
 decisions:[{id:'decision1',title:'Decision title',decision:'Do thing',status:'resolved'}],
 mystery_tracker:[{id:'mystery1',title:'Mystery title',question:'What happened?',status:'open',clues:[{text:'Clue'},{text:'HIDDEN_CLUE',dm_only:true}]}],
 player_spotlights:[{id:'player1',character:'[[Hero]]',first_person_summary:'Journal summary',interesting_moments:['Interesting moment'],quotes:[{text:'Recorded quote',context:'Context text'},{text:'HIDDEN_QUOTE',private:true}]}],
 tracking_handoff:[{id:'handoff1',summary:'Next step',status:'open'}],
 continuity_threads:[{id:'thread',title:'Thread title',development:'New account',next_step:'Pending follow-up',status:'open'}],
};
const owner=tracking(date,data);
const previous=tracking(prior,{mystery_tracker:[{id:'older-mystery',title:'Older mystery',question:'Old question?',status:'open'}],continuity_threads:[{id:'thread',title:'Thread title',development:'Original account',next_step:'Pending follow-up',status:'open'},{id:'still-old',title:'Prior thread',development:'Old account',status:'open'}]});
const visible=[receiver,pc,npc,loc,event,faction,quest,stone];
const value=async(v:unknown)=>typeof v==='string'?'<p>'+v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</p>':v==null?'':'<p>'+JSON.stringify(v)+'</p>';
test('modern native overview, scene cards, compact summaries and historical handoff use exact records',async()=>{
 const p=projectSessionNative(receiver,owner,[previous,owner],visible)!;
 assert.ok(p);assert.equal(p.scenes.length,2);assert.equal(p.highlights.length,2);assert.equal(p.spotlights.length,1);
 for(const [k,n] of Object.entries({mentions:1,npc_interactions:1,locations:1,long_events:1,long_factions:1,long_quests:1,items:2,discoveries:1,decisions:1,mysteries:1,player_actions:1}))assert.equal(p.reports[k].length,n,k);
 assert.equal(p.reports.long_events[0].summary,'Actual event activity');assert.equal(p.reports.long_events[0].related?.length,2);
 assert.equal(p.reports.player_actions[0].summary,'Actual player action');assert.equal(p.reports.player_actions[0].related?.length,1);
 assert.equal(p.prior.outstanding.length,2);assert.ok(p.prior.addressed.some(x=>x.id==='thread'));assert.ok(p.prior.resolved.some(x=>x.id==='decision1'));
 const sections=['dashboard','timeline','highlights','mentions','locations','long_events','long_factions','long_quests','items','discoveries','decisions','mysteries','npc_interactions','player_actions','spotlights','handoff','unresolved'];
 const html=Object.fromEntries(await Promise.all(sections.map(async k=>[k,await renderSessionNative(k,p,value)])));
 assert.match(html.dashboard,/Curated title/);assert.match(html.dashboard,/Curated question/);assert.match(html.dashboard,/1 present/);assert.doesNotMatch(html.dashboard,/Conflict/);
 assert.match(html.timeline,/data-session-filter="roleplay"/);assert.match(html.timeline,/data-session-scene=/);assert.match(html.timeline,/Test 2026-11-21 Final Transcript · Lines 1-20/);
 assert.match(html.highlights,/data-session-jump=/);assert.match(html.items,/1000 × .*Gold pieces/);assert.match(html.long_quests,/Remaining objectives/);
 assert.match(html.spotlights,/Recorded quote/);assert.match(html.spotlights,/Interesting moment/);
 assert.match(html.unresolved,/Established clues/);assert.match(html.handoff,/Not addressed this session \(2\)/);
 assert.doesNotMatch(Object.values(html).join(''),/HIDDEN_|DUPLICATE_SCENE|OTHER_CAMPAIGN|Transcript\.md#L/);
});
test('canonical source mismatch and schema-2 attendance ambiguity do not invent roster or spotlight',()=>{
 assert.equal(projectSessionNative({...receiver,data:{...receiver.data,session_tracking_note:'[[Wrong source]]'}},owner,[owner],visible),undefined);
 assert.equal(projectSessionNative(receiver,{...owner,path:'Alternate.md'},[owner],visible),undefined);
 const ambiguous=tracking(date,{...data,pcs_absent:['[[Hero]]']});
 const p=projectSessionNative(receiver,ambiguous,[ambiguous],visible)!;
 assert.equal(p.lists.pcs_present,undefined);assert.equal(p.spotlights.length,0);
});
test('handoff requires matching durable IDs, explicit statuses and typed references; snapshots cannot close a prior record',()=>{
 const a=tracking(prior,{mystery_tracker:[{id:'m',title:'Existing',question:'Unknown?',status:'open'},{id:'M01',title:'Old generated ID',question:'Question?',status:'open'}]});
 const b=tracking(date,{mystery_tracker:[{id:'m',title:'Existing',question:'Unknown?',status:'answered',record_scope:'current_status_snapshot',confirmed_answer:'Ineligible answer'},{id:'M01',title:'Different generated ID',question:'Different?',status:'answered',confirmed_answer:'Wrong identity'}],decisions:[{id:'invalid',title:'Wrong target',decision:'Action',status:'resolved',related_events:['[[Quest]]']}]});
 const result=projectCampaignHandoff(campaign,date,[a,b],visible);
 assert.equal(result.outstanding.length,1);assert.equal(result.outstanding[0].id,'m');assert.equal(result.resolved.length,0);assert.equal(result.partial,true);
});
test('typed aliases resolve only when unambiguous; transcript displays only exact current-session line references',()=>{
 const resolve=sessionResolver(campaign,visible);assert.equal(resolve('[[H]]',['player'])?.path,pc.path);assert.equal(resolve('[[H]]',['npc']),undefined);
 const duplicate=entity('Another NPC','npc',{aliases:['H']});assert.equal(sessionResolver(campaign,[...visible,duplicate])('[[H]]'),undefined);
 const hidden=entity('H','npc',{private:true});assert.equal(sessionResolver(campaign,[...visible,hidden])('[[H]]'),undefined);
 assert.equal(sessionResolver(campaign,visible,[...visible.map(n=>n.path),hidden.path])('[[H]]'),undefined);
 assert.equal(sessionTranscript(tr,campaign,date),'Test 2026-11-21 Final Transcript · Lines 1-20');assert.equal(sessionTranscript(tr,campaign,prior),undefined);assert.equal(sessionTranscript('https://external.invalid/Transcript:L1-L20',campaign,date),undefined);
});
