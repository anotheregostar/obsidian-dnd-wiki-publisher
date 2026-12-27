import test from 'node:test';
import assert from 'node:assert/strict';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
import {renderLocation} from '../src/renderers/entity-pages.js';
import {projectLocationHistory,renderLocationHistoryParts} from '../src/core/location-history.js';
const campaign='Test',date='2026-11-21',older='2026-10-17',archived='2024-07-01',base='1-Campaigns/Test/';
const note=(slug:string,type:string,extra:Metadata={}):ProjectedNote=>({path:base+slug+'.md',data:{type,campaign,...extra},title:slug.split('/').at(-1)!,slug,body:'',assetApprovals:[]});
const location=note('5 - Locations/Manor','location',{summary:'Old summary',general_description:'Permanent general description',physical_description:{sensory_details:['Cold floor'],points_of_interest:[{label:'Door',text:'A door'}]},history_lore:{known_history:'Established lore',rumors_legends:['An old tale'],current_events:['CONTEXT_NOT_SHOWN']},encounters_events:{'[[Meeting]]':{summary:'LEGACY_NOT_SHOWN'}},eai_encounters:{'[[Meeting]]':{summary:'Original account'}},eai_discoveries:[{label:'Retained discovery',text:'A clue'}]});
const event=note('7 - Events/Meeting','event'),newEvent=note('7 - Events/New meeting','event'),summary=note('1 - Session Summaries/'+date+'/Test '+date+' Session Summary','sessionsummary',{session_date:date,chapter:['[[Chapter]]']});
const owner=(date:string,extra:Metadata):Note=>({path:base+'1 - Session Summaries/'+date+'/Test '+date+' Session Tracking.md',data:{type:'sessiontracking',session_date:date,campaign,...extra},body:''});
const archive:Note={path:base+'9 - Historical Records/Test '+archived+' Historical Record.md',data:{type:'sessiontracking',campaign,session_date:archived,entity_details:[
 ...[['outcome','Outcome, Decisions & Consequences','The outcome'],['summary','Summary of Event','Historical account'],['characters','Characters Involved','Hero'],['style',null,'> [!plain-yellow]']].map(([id,label,text])=>({id,entity:'[[Manor]]',section:'event',source_basis:'accepted_campaign_note',record_scope:'session_event',review_status:'confirmed',source_entity_note:'[['+location.path+']]',source_locator:'> #### [[Meeting]] :: L11-L11',text:label?'> - **'+label+'**: '+text:text})),
 {id:'unbound',entity:'[[Manor]]',section:'event',text:'UNBOUND_NOT_SHOWN',record_scope:'session_event',source_basis:'accepted_campaign_note',source_locator:'L2'},
]},body:''};
const visible=[location,event,newEvent,summary];
const c:EntityPageContext={value:async v=>typeof v==='string'?'<p>'+v+'</p>':JSON.stringify(v??''),image:async()=>'',markdown:async v=>v,notes:visible,resolve:()=>undefined,dateLink:(_n,s)=>'<a href="session.html">'+s+'</a>',diagnostic:()=>{}};
const scene=(id:string,event:string,extra:Metadata={})=>({id,title:id,location:'[[Manor]]',summary:'Scene '+id,related_event:event,source_basis:'transcript',review_status:'transcript_verified',transcript_reference:'Test '+date+' Final Transcript:L20-L21',...extra});
test('location projection matches modern overview, typed event history, historic source fragments and compact disclosure',async()=>{
 const m=projectLocationHistory(location,[owner(older,{entity_summary_updates:[{id:'old',entity:'[[Manor]]',current_overview:'Old current overview'}]}),owner(date,{entity_summary_updates:[{id:'current',entity:'[[Manor]]',current_overview:'Current canonical overview'},{id:'private',entity:'[[Manor]]',current_overview:'PRIVATE_NOT_SHOWN',private:true}],timeline_beats:[scene('linked','[[New meeting]]'),scene('later','[[New meeting]]',{transcript_reference:'Test '+date+' Final Transcript:L40-L41'}),scene('unresolved','[[Missing]]'),scene('unverified','[[New meeting]]',{review_status:'needs_transcript_verification'}),scene('wrong-date','[[New meeting]]',{transcript_reference:'Test '+older+' Final Transcript:L1-L2'}),scene('mention','[[New meeting]]',{location:undefined,related_locations:['[[Manor]]']})],entity_details:[{id:'discovery',entity:'[[Manor]]',section:'discovery',text:'Label: Retained discovery\nText: A clue'}]})],visible,[archive]);
 assert.equal(m.overview,'Current canonical overview');assert.equal(m.entries.length,2);assert.equal(m.entries[0].date,archived);assert.deepEqual(m.entries[0].primary,['Historical account']);assert.deepEqual(m.entries[0].outcome,['The outcome']);assert.equal(m.entries[1].scenes.length,2);assert.equal(m.discoveries.length,1);
 const parts=await renderLocationHistoryParts(m,c),html=await renderLocation(location,'DO_NOT_RENDER',c,{...parts,overview:m.overview});
 assert.match(html,/Current Overview.*Current canonical overview.*General Overview.*Permanent general description/s);
 assert.match(html,/Physical Features.*Sensory Details.*Points of Interest/s);
 assert.match(html,/location-lore.*Established Background.*Rumors and Legends/s);
 assert.match(html,/Related Event.*Session Date \/ Chapter.*Summary of Interaction/s);
 assert.match(html,/2024-07-01.*Historical account.*<details class="pc-scene-details"><summary>Details<\/summary>.*Original account/s);
 assert.match(html,/href="session.html">2026-11-21<\/a><small class="item-activity-chapter">\[\[Chapter\]\]<\/small>/s);
 assert.match(html,/location-discoveries.*Retained discovery.*A clue/s);
 assert.doesNotMatch(html,/Old summary|Old current overview|NOT_SHOWN|DO_NOT_RENDER|plain-yellow|unresolved|unverified|wrong-date|mention/);
 assert.match(parts.encounters,/Scene linked.*<details class="pc-scene-details"><summary>Details<\/summary>.*Scene later/s);
 assert.doesNotMatch(parts.encounters,/<details[^>]*\bopen\b/);
});
