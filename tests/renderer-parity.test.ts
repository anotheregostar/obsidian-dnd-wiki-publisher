
import test from 'node:test';
import assert from 'node:assert/strict';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';
import {projectPCScenes,renderPCSceneTimeline} from '../src/core/pc-timeline.js';
import {projectLocationHistory,renderLocationHistory} from '../src/core/location-history.js';
import {Assets} from '../src/core/assets.js';
import sharp from 'sharp';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
const campaign='Test',date='2026-11-21',base='1-Campaigns/Test/',sessionPath=base+'1 - Session Summaries/'+date+'/';
function page(name:string,type:string,extra:Metadata={}):ProjectedNote{return {path:base+name+'.md',data:{campaign,type,...extra},title:name.split('/').at(-1)!,slug:name,body:'',assetApprovals:[]};}
const hero=page('2 - The Party/Hero','player'), other=page('2 - The Party/Other','player'), npc=page('3 - NPC Summaries (Player Facing)/NPC','npc'), theatre=page('5 - Locations/Theatre','location'), event=page('6 - Events/Meeting','event'), summary=page('1 - Session Summaries/'+date+'/Test '+date+' Session Summary','sessionsummary',{session_date:date});
const visible=[hero,other,npc,theatre,event,summary];
const owner=(extra:Metadata):Note=>({path:sessionPath+'Test '+date+' Session Tracking.md',data:{type:'sessiontracking',campaign,session_date:date,...extra},body:''});
const ctx:EntityPageContext={value:async v=>typeof v==='string'?v:JSON.stringify(v??''),image:async()=>'',markdown:async s=>s,notes:visible,resolve:()=>undefined,dateLink:(_n,s)=>s,diagnostic:()=>{}};
test('PC scenes use explicit participation or stable linked PC activity; highlights never create scene cards',async()=>{
 const beats=[
  {id:'a',order:1,title:'Direct scene',summary:'Same text',participants:['[[Hero]]'],location:'[[Theatre]]'},
  {id:'b',order:2,title:'Linked scene',summary:'A different scene',participants:['[[Other]]']},
  {id:'c',title:'Mention only',summary:'NOT_SHOWN',related_pcs:['[[Hero]]']},
  {id:'d',title:'Private scene',summary:'NOT_SHOWN',participants:['[[Hero]]'],private:true},
  {id:'e',title:'Duplicate scene',participants:['[[Hero]]']},{id:'e',title:'Duplicate hidden scene',private:true},
 ];
 const data=owner({timeline_beats:beats,entity_activity:[
  {id:'a1',entity:'[[Hero]]',activity_kind:'PC activity',beat_id:'b',summary:'Hero explicitly helped'},
  {id:'a2',entity:'[[Other]]',activity_kind:'PC activity',beat_id:'c',summary:'NOT_SHOWN'},
  {id:'a3',entity:'[[Hero]]',activity_kind:'NPC activity',beat_id:'c',summary:'NOT_SHOWN'},
  {id:'a4',entity:'[[Hero]]',activity_kind:'PC activity',beat_id:'c',beat_ids:['b'],summary:'NOT_SHOWN'},
 ],highlights:[{id:'h',title:'Direct scene',summary:'Same text',participants:['[[Hero]]'],beat_id:'a'},{id:'h2',title:'Different wording',summary:'Distinct linked detail',participants:['[[Hero]]'],beat_id:'a'},{id:'h3',title:'Unlinked highlight',summary:'NOT_SHOWN',participants:['[[Hero]]']}],character_arcs:[{character:'[[Hero]]',development:'NOT_SHOWN'}]});
 const sessions=projectPCScenes(hero,[data],[],visible);
 assert.deepEqual(sessions[0].scenes.map(s=>s.id),['a','b']);
 assert.equal(sessions[0].scenes[1].metadata.find(m=>m.label==='Character Involvement')?.values[0],'Hero explicitly helped');
 const html=await renderPCSceneTimeline(sessions,ctx);assert.equal((html.match(/class="session-entry pc-timeline-scene character-scene/g)||[]).length,2);
 assert.equal((html.match(/Same text/g)||[]).length,1);assert.match(html,/Distinct linked detail/);assert.doesNotMatch(html,/NOT_SHOWN|Mention only|Unlinked highlight|Duplicate scene/);
});
test('historical PC records require explicit source basis and locator and cannot duplicate current sessions',()=>{
 const old='2024-01-01',history=owner({session_date:old,timeline_beats:[{id:'A',title:'Historical scene',summary:'Accepted account',participants:['[[Hero]]'],record_scope:'session_event',source_basis:'accepted_campaign_note',source_locator:'Stored historical note'},{id:'B',title:'No evidence',summary:'Not shown',participants:['[[Hero]]']}]});
 history.path=base+'9 - Historical Records/Test '+old+' Historical Record.md';
 const s=projectPCScenes(hero,[],[history],visible);assert.deepEqual(s[0].scenes.map(r=>r.id),['A']);assert.equal(s[0].historical,true);
 assert.deepEqual(projectPCScenes(hero,[owner({session_date:old})],[history],visible),[]);
});
test('Location encounter and discovery selection uses exact identity; merges explicit event not related links; preserves distinct legacy accounts',async()=>{
 const n={...theatre,data:{...theatre.data,eai_encounters:{'[[Meeting]]':{summary:'Already stored encounter',characters:['[[Hero]]'],outcome:'Outcome'}},eai_discoveries:[{label:'Clue',text:'The clue.'},{label:'Legacy',text:'Unique old discovery.'}]}};
 const data=owner({timeline_beats:[{id:'b1',title:'Scene',summary:'Scene account',location:'[[Theatre]]',related_event:'[[Meeting]]',participants:['[[Hero]]'],source_basis:'transcript',review_status:'transcript_verified',transcript_reference:'Test '+date+' Final Transcript:L1-L2'},{id:'b2',title:'NOT_SHOWN',summary:'NOT_SHOWN',related_locations:['[[Theatre]]']},{id:'b3',title:'Private',summary:'NOT_SHOWN',location:'[[Theatre]]',private:true}],entity_details:[{id:'r1',entity:'[[Theatre]]',section:'event',related_event:'[[Meeting]]',text:'Already stored encounter'},{id:'r2',entity:'[[Theatre]]',section:'discovery',text:'Label: Clue\nText: The clue.'},{id:'r3',entity:'[[Theatre]]',section:'location_description_context',text:'NOT_SHOWN'}],session_entity_mentions:[{entity:'[[Theatre]]',role:'NOT_SHOWN'}]});
 const model=projectLocationHistory(n,[data],visible);
 assert.equal(model.entries.length,1);assert.equal(model.discoveries.length,2);
 const html=await renderLocationHistory(model,ctx);assert.equal((html.match(/Already stored encounter/g)||[]).length,1);assert.match(html,/Scene account|Outcome|Unique old discovery/);assert.doesNotMatch(html,/NOT_SHOWN|Label: Clue|Text: The clue/);
});
test('case-fold fallback only accepts unique typed location image in approved DM build',async()=>{
 const bytes=await sharp({create:{width:2,height:2,channels:3,background:'#123456'}}).webp().toBuffer();
 const file='z-Assets/Locations/Seven_Masks_Theatre.webp',vault={list:async()=>[file],read:async()=>bytes},diagnostics:import('../src/core/model.js').Diagnostic[]=[];
 const asset=new Assets(vault,[file],'dm',diagnostics);
 assert.ok(await asset.image('[[seven_masks_theatre.webp]]',theatre));assert.ok(diagnostics.some(d=>d.code==='CORE_LOCATION_ASSET_CASE_MATCH'));
 const player=new Assets(vault,[file],'players',[]);assert.equal(await player.image('[[seven_masks_theatre.webp]]',theatre),null);
});
