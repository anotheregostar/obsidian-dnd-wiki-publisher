import test from 'node:test';
import assert from 'node:assert/strict';
import {projectEvent} from '../src/core/event-projection.js';
import {renderProjectedEvent,type EventContext} from '../src/renderers/event.js';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';
const campaign='Test',date='2026-11-21',earlier='2026-10-17';
const entity=(kind:string,name:string,data:Metadata={}):ProjectedNote=>({
 path:'1-Campaigns/Test/'+({event:'7 - Events',npc:'3 - NPC Summaries (Player Facing)',player:'2 - The Party',location:'5 - Locations'} as Record<string,string>)[kind]+'/'+name+'.md',
 data:{type:kind,name,campaign,...data},body:'',assetApprovals:[],title:name,slug:name.toLowerCase().replaceAll(' ','-')
});
const event=entity('event','Festival',{summary:'Old overview',timeline:[date+': Older milestone'],consequences:['Agreed consequence'],hooks_and_threads:['Recorded hook'],npc_activity:{[date]:{'[[Alice|Captain Alice]]':'Old role',Bob:'Bob legacy role'},[earlier]:{'[[Alice]]':'Earlier role'}}});
const alice=entity('npc','Alice',{aliases:['Captain Alice']});
const bob=entity('player','Bob');
const carol=entity('npc','Carol');
const secret=entity('npc','Secret',{private:true});
const other=entity('event','Different event');
const location=entity('location','Square');
const visible=[event,alice,bob,carol,secret,other,location];
const owner=(d:Metadata,dateValue=date,historical=false):Note=>({
 path:'1-Campaigns/Test/'+(historical?'9 - Historical Records/Test '+dateValue+' Historical Record.md':'1 - Session Summaries/'+dateValue+'/Test '+dateValue+' Session Tracking.md'),
 data:{campaign,type:'sessiontracking',session_date:dateValue,...d},body:''
});
const beat=(metadata:Metadata):Metadata=>({record_scope:'session_event',...metadata});
const role=(metadata:Metadata):Metadata=>({entity:'[[Festival]]',section:'involvement',record_scope:'session_event',...metadata});
const scenario=owner({
 timeline_beats:[
  beat({id:'late',order:2,title:'Second scene',scene_type:'decision',summary:'Second scene prose',related_event:['[[Festival]]','[[Different event]]'],participants:['[[Alice]]','[[Carol]]']}),
  beat({id:'early',order:1,title:'First scene',scene_type:'combat',summary:'First scene prose',related_event:'[[Festival]]',participants:['[[Alice]]'],location:'[[Square]]'}),
  beat({id:'related-only',title:'RELATED_ONLY_SENTINEL',related_events:['[[Festival]]']}),
  beat({id:'other',title:'OTHER_SENTINEL',related_event:'[[Different event]]',participants:['[[Festival]]']}),
  beat({id:'dup',title:'DUPLICATE_SENTINEL',related_event:'[[Festival]]'}),
  beat({id:'dup',title:'DUPLICATE_TWO_SENTINEL',related_event:'[[Different event]]'}),
  beat({id:'private',title:'PRIVATE_SENTINEL',related_event:'[[Festival]]',dm_only:true}),
  beat({id:'wrong-date',title:'WRONG_DATE_SENTINEL',related_event:'[[Festival]]',event_date:earlier}),
 ],
 entity_details:[
  role({id:'r1',participant:'[[Alice]]',text:'Recorded role'}),
  role({id:'r2',participant:'[[Captain Alice]]',text:'Recorded role'}),
  role({id:'r3',participant:'[[Alice]]',text:'Distinct role'}),
  role({id:'r4',entity:'[[Different event]]',participant:'[[Bob]]',text:'UNRELATED_ROLE_SENTINEL'}),
  role({id:'r5',participant:'[[Secret]]',text:'HIDDEN_PERSON_SENTINEL'}),
  role({id:'r6',participant:'[[Bob]]',text:'CONFLICT_SENTINEL',related_event:'[[Different event]]'}),
  role({id:'r7',section:'timeline',text:'First scene prose'}),
  role({id:'r8',section:'timeline',text:'Distinct recorded milestone'}),
  role({id:'r9',section:'consequence',text:'Agreed consequence'}),
  role({id:'r10',section:'hook',text:'Recorded hook'}),
  role({id:'r11',section:'involvement',record_scope:'undated_legacy_snapshot',participant:'[[Alice]]',text:'Earlier archive, date unknown'})
 ],
 entity_summary_updates:[beat({id:'u1',entity:'[[Festival]]',current_overview:'Latest scene overview'}),beat({id:'u2',entity:'[[Different event]]',current_overview:'OTHER_OVERVIEW_SENTINEL'})]
});
test('exact Event scenes replace milestone main view; groups roles per actor/date with date-specific Tracking precedence',()=>{
 const model=projectEvent(event,[scenario],visible);
 assert.deepEqual(model.scenes.map(s=>s.title),['First scene','Second scene']);
 assert.deepEqual(model.scenes.map(s=>s.category),['Combat','Decision']);
 assert.equal(model.overview,'Latest scene overview');
 assert.equal(model.milestones.length,0);
 assert.deepEqual(model.roles.map(r=>r.path),[alice.path,bob.path]);
 assert.match(model.roles[0].person,/Captain Alice/);
 assert.deepEqual(model.roles[0].dates.map(d=>[d.date,d.paragraphs,d.source]),[[earlier,['Earlier role'],'legacy'],[date,['Recorded role','Distinct role'],'tracking']]);
 assert.deepEqual(model.roles[1].dates.map(d=>d.paragraphs),[['Bob legacy role']]);
 assert.deepEqual(model.references.map(r=>r.text),['Distinct recorded milestone','Older milestone','Old role','Earlier archive, date unknown']);
 assert.equal(model.references.at(-1)?.date,undefined);
 assert.ok(model.diagnostics.includes('CORE_EVENT_DUPLICATE_RECORD'));
 assert.ok(model.diagnostics.includes('CORE_EVENT_ROLE_EVENT_CONFLICT'));
});
test('unknown aliases, cross-campaign and conflicting source identities never authorize a new scene',()=>{
 const collision=entity('npc','Someone',{aliases:['Alice']});
 const model=projectEvent(event,[scenario,{...scenario,path:'1-Campaigns/Test/1 - Session Summaries/'+date+'/Copy.md'}],[...visible,collision]);
 assert.deepEqual(model.scenes.map(s=>s.title),['First scene','Second scene']);
 // Two competing canonically eligible owners with the same date are withheld.
 const duplicate=projectEvent(event,[scenario,scenario],visible);
 assert.equal(duplicate.scenes.length,0);
 assert.ok(duplicate.diagnostics.includes('CORE_EVENT_AMBIGUOUS_OWNER'));
 const wrong={...scenario,data:{...scenario.data,campaign:'Other'}};
 assert.equal(projectEvent(event,[wrong],visible).scenes.length,0);
 const group=model.roles.find(r=>r.path===alice.path);assert.deepEqual(group?.dates.map(d=>d.paragraphs),[['Recorded role']]);
});
test('vetted historical owners keep explicit historical dates; unknown-scope records cannot become scenes',()=>{
 const archived=owner({timeline_beats:[
  beat({id:'a',title:'Archived scene',summary:'Recorded historical account',related_event:'[[Festival]]',source_basis:'accepted_campaign_note',source_locator:'Earlier account'}),
  beat({id:'b',title:'No provenance',summary:'Should not render',related_event:'[[Festival]]'})
 ]},earlier,true);
 assert.deepEqual(projectEvent(event,[archived],visible).scenes.map(s=>[s.title,s.date,s.historical]),[['Archived scene',earlier,true]]);
 assert.equal(projectEvent(event,[archived,owner({},earlier)],visible).scenes.length,0);
});
test('stored timeline fallback preserves undated and legacy date-map rows without assigning an invented date',()=>{
 const empty=entity('event','Festival',{timeline:[earlier+': dated',{[date]:'Mapped historical milestone'},'No date supplied'],session_date:[date]});
 const model=projectEvent(empty,[],[empty]);
 assert.deepEqual(model.milestones.map(r=>[r.date,r.text]),[[earlier,'dated'],[date,'Mapped historical milestone'],[undefined,'No date supplied']]);
});
test('renderer uses collapsed scene cards and two-column per-person roles, never generic Tracking dump',async()=>{
 const c:EventContext={notes:visible,image:async()=>'',value:async v=>v==null?'':Array.isArray(v)?v.join(' '):String(v),participant:async r=>r,diagnostic:()=>{},nativeInfobox:true};
 const html=await renderProjectedEvent(event,c,[scenario]);
 assert.equal((html.match(/event-scene-card/g)||[]).length,2);
 assert.match(html,/Event Timeline/);
 assert.match(html,/<th scope="col">NPC \/ PC<\/th><th scope="col">Role \/ Action in this Event<\/th>/);
 assert.match(html,/Latest scene overview/);
 assert.match(html,/Recorded role Distinct role/);
 assert.match(html,/Bob legacy role/);
 assert.match(html,/Agreed consequence/);
 assert.match(html,/Recorded hook/);
 assert.doesNotMatch(html,/RELATED_ONLY_SENTINEL|OTHER_SENTINEL|DUPLICATE_SENTINEL|DUPLICATE_TWO_SENTINEL|PRIVATE_SENTINEL|WRONG_DATE_SENTINEL|HIDDEN_PERSON_SENTINEL|UNRELATED_ROLE_SENTINEL|CONFLICT_SENTINEL|OTHER_OVERVIEW_SENTINEL|Campaign Core activity \(preview\)|Record type:/);
 assert.equal((html.match(/Recorded role Distinct role/g)||[]).length,1);
});
