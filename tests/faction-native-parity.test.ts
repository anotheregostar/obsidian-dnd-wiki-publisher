import test from 'node:test';
import assert from 'node:assert/strict';
import {projectFaction} from '../src/core/faction-native-projection.js';
import {renderProjectedFaction} from '../src/renderers/faction-native.js';
import type {ProjectedNote,Metadata,Note} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
const base='1-Campaigns/Test/',d='2026-01-02',old='2025-01-01',d2='2026-01-03';
const n=(folder:string,name:string,data:Metadata):ProjectedNote=>({path:base+folder+'/'+name+'.md',data:{campaign:'Test',...data},body:'',title:name,slug:name.toLowerCase(),assetApprovals:[]});
const faction=n('8 - Factions','Guild',{type:'faction',summary:'Written overview'});
const hero=n('2 - The Party','Hero',{type:'player',affiliations:['[[Guild]]']});
const other=n('3 - NPC Summaries (Player Facing)','Other',{type:'npc',related_factions:['[[Guild]]']});
const secret=n('3 - NPC Summaries (Player Facing)','Secret',{type:'npc',private:true,affiliations:['[[Guild]]']});
const meeting=n('7 - Events','Meeting',{type:'event'}),meeting2=n('7 - Events','Meeting Two',{type:'event'}),unrelated=n('7 - Events','Unrelated',{type:'event'}),rival=n('8 - Factions','Rival',{type:'faction'});
const summary=n('1 - Session Summaries/'+d,'Test '+d+' Session Summary',{type:'sessionsummary',session_date:d,chapter:['[[Chapter One]]']});
const notes=[faction,hero,other,secret,meeting,meeting2,unrelated,rival,summary];
const owner=(day:string,data:Metadata):Note=>({path:base+'1 - Session Summaries/'+day+'/Test '+day+' Session Tracking.md',body:'',data:{campaign:'Test',type:'sessiontracking',session_date:day,...data}});
const context:EntityPageContext={notes,resolve:r=>notes.find(n=>n.title===r),dateLink:(n,l)=>'<a href="'+n.slug+'.html">'+l+'</a>',value:async v=>JSON.stringify(v??''),image:async()=>'',markdown:async s=>s,diagnostic:()=>{}};
const local={...faction,data:{...faction.data,timeline:[d+': The delegation met.',old+': A genuinely older milestone','Undated timeline reference.'],npc_events:{'[[Meeting]]':{summary:'The delegation met.',outcome:'Original note outcome'},'[[Unrelated]]':{summary:'Distinct archived event'}}}};
const tracks=owner(d,{timeline_beats:[{id:'s',title:'Meeting',summary:'A broader scene',related_factions:['[[Guild]]'],record_scope:'session_event'}],entity_details:[
 {id:'e',entity:'[[Guild]]',section:'event',related_event:'[[Meeting]]',text:'The delegation met.',outcome:'Recorded outcome'},
 {id:'t',entity:'[[Guild]]',section:'timeline',text:'The delegation met'},
 {id:'e2',entity:'[[Guild]]',section:'event',related_event:'[[Meeting Two]]',text:'The delegation met.'},
 {id:'h',entity:'[[Guild]]',section:'timeline',text:'HIDDEN',dm_only:true},
 {id:'q',entity:'[[Guild]]',section:'timeline',text:'WRONG_DAY',event_date:d2},
 {id:'duplicate',entity:'[[Guild]]',section:'timeline',text:'DUPLICATE ONE'},
 {id:'duplicate',entity:'[[Guild]]',section:'timeline',text:'DUPLICATE TWO'},
 {id:'mention',entity:'[[Guild]]',section:'session_mention_context',text:'MENTION'},
 {id:'relation',entity:'[[Guild]]',section:'relationship',participant:'[[Hero]]',text:'Direct action'},
 {id:'event-role',entity:'[[Meeting]]',section:'involvement',participant:'[[Hero]]',text:'Explicit extra role for [[Guild]]'},
 {id:'event-role2',entity:'[[Meeting Two]]',section:'involvement',participant:'[[Hero]]',text:'Explicit extra role for [[Guild]]'},
 {id:'mere',entity:'[[Meeting]]',section:'involvement',participant:'[[Other]]',text:'NOT_FACTION_ROLE'},
 {id:'unrelated-event',entity:'[[Unrelated]]',section:'involvement',participant:'[[Other]]',text:'NOT_LINKED_EVENT [[Guild]]'},
 {id:'hidden-actor',entity:'[[Guild]]',section:'involvement',participant:'[[Secret]]',text:'SECRET_ACTOR'},
 {id:'reverse',entity:'[[Rival]]',section:'relationship',participant:'[[Guild]]',interaction:'REVERSE_ONLY'}],
 entity_activity:[{id:'dev',entity:'[[Guild]]',summary:'A distinct development.'},{id:'context',entity:'[[Other]]',entities:['[[Guild]]'],summary:'A related development.'}],
 entity_summary_updates:[{id:'overview',entity:'[[Guild]]',current_overview:'New overview'}]});
test('faction activity groups by date; older notes remain explicit, duplicate compatible text merges and distinct Event identities survive',()=>{
 const model=projectFaction(local,[tracks],notes);
 assert.equal(model.groups.length,2);assert.equal(model.groups[0].date,old);assert.equal(model.groups[1].date,d);
 const group=model.groups[1];assert.equal(group.primary.kind,'event');
 assert.equal([group.primary,...group.additional].filter(a=>a.text==='The delegation met.'&&a.event).length,2);
 // Same text without an event is redundant, not attributed to either Event.
 assert.equal([group.primary,...group.additional].filter(a=>a.text==='The delegation met.'&&!a.event).length,0);
 assert.equal(group.additional.filter(a=>a.text==='A distinct development.').length,1);
 assert.equal(group.additional.find(a=>a.kind==='context')?.contextOnly,true);
 assert.equal(model.references[0]?.text,'MENTION');
 assert.equal(model.overview?.value,'New overview');
 assert.ok(model.archive.some(a=>a.text==='Distinct archived event'&&!a.date));
 assert.ok(!model.archive.some(a=>a.text==='The delegation met.'));
 assert.match(JSON.stringify(group.primary.metadata),/Original note outcome/);
 assert.doesNotMatch(JSON.stringify(model),/HIDDEN|WRONG_DAY|DUPLICATE ONE|DUPLICATE TWO/);
 assert.ok(model.diagnostics.includes('FACTION_DUPLICATE_RECORD'));
});
test('actor-specific role requires exact canonical faction, actor, event and date; distinct Event accounts do not collapse',()=>{
 const model=projectFaction(local,[tracks,owner(d2,{entity_details:[{id:'wrong',entity:'[[Meeting]]',section:'involvement',participant:'[[Hero]]',text:'WRONG_DATE_ROLE [[Guild]]'}]})],notes);
 assert.deepEqual(model.roles.map(r=>r.actor.title),['Hero']);
 assert.deepEqual(model.roles[0].actions.map(a=>[a.text,a.event?.title,a.context]),[['Direct action',undefined,false],['Explicit extra role for [[Guild]]','Meeting',true],['Explicit extra role for [[Guild]]','Meeting Two',true]]);
 assert.doesNotMatch(JSON.stringify(model.roles),/NOT_FACTION_ROLE|NOT_LINKED_EVENT|SECRET_ACTOR|WRONG_DATE_ROLE|REVERSE_ONLY/);
});
test('identical dated authored milestone and Tracking copies collapse while undated references never borrow Event date',()=>{
 const model=projectFaction({...faction,data:{...faction.data,timeline:[d+': Same milestone.'],npc_events:{'[[Meeting]]':{summary:'Earlier stored account'}}}},[owner(d,{entity_details:[{id:'row',entity:'[[Guild]]',section:'timeline',text:'Same milestone'}]})],notes);
 assert.equal(model.groups[0].additional.length,0);
 assert.equal(model.archive[0].date,undefined);
});
test('native faction page uses readable labeled sections, actor/date table, explicit membership and unchanged DM disclosure',async()=>{
 const projected={...local,data:{...local.data,known_members:['[[Hero]]'],faction_identity:[{label:'Purpose',text:'Identity prose'}],assets_capabilities:{political_leverage:'Leverage prose'},faction_relationships:[{target:'[[Rival]]',status:'Neutral',nature:'Stored posture'}],rumors_secrets_hooks:{external_knowledge:['Public context'],internal_secrets:['Secret context'],plot_hooks:['Plot hook']}}};
 const html=await renderProjectedFaction(projected,'> Authored tail',context,{activity:'GENERIC_ACTIVITY',involvement:'GENERIC_INVOLVEMENT',relationships:'EXACT DIRECTIONAL TRACKING',overview:'OLD OVERVIEW'},[tracks]);
 for(const t of ['Current Overview','Faction Identity','Political Leverage','Identity prose','Leverage prose','Known members','Affiliations recorded','Faction Relationships','Stored posture','EXACT DIRECTIONAL TRACKING','Significant Faction Activity','Development / Outcome','NPC / PC Involvement','Role / Action for this Faction','Additional recorded accounts','Private DM reference: secrets and hooks','Secret context','Public context','Plot hook'])assert.ok(html.includes(t),t);
 assert.doesNotMatch(html,/Authored tail|Additional authored faction notes/);
 assert.match(html,/class="faction-role-row" data-quest-key=/);
 assert.match(html,/class="faction-activity-row"/);
 assert.doesNotMatch(html,/Historical faction-note accounts|Other faction references/);
 assert.doesNotMatch(html,/GENERIC_ACTIVITY|GENERIC_INVOLVEMENT|OLD OVERVIEW|SECRET_ACTOR|NOT_FACTION_ROLE|other\.html|secret\.html|political_leverage/);
});
