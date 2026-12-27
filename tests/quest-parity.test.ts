import test from 'node:test';
import assert from 'node:assert/strict';
import {projectQuest} from '../src/core/quest-projection.js';
import {renderProjectedQuest,type QuestContext} from '../src/renderers/quest.js';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';

const campaign='Test',base='1-Campaigns/Test/',date='2026-11-21';
const note=(name:string,type:string,data:Metadata={}):ProjectedNote=>({path:base+(type==='quest'?'4 - Quests/':type==='npc'?'3 - NPCs/':'2 - The Party/')+name+'.md',data:{type,campaign,...data},slug:name,title:name,body:'',assetApprovals:[]});
const q=note('Find Token','quest',{status:'Active',summary:'Author summary',timeline:['2026-11-21: Found the gate','Beyond recorded sessions'],objectives:['- [x] Already done','- [ ] Find gate','- [ ] Future question'],key_info:['The clue','Undated clue'],rewards_promised:['A separate old reward'],rewards_received:['Five coins'],npc_activity:{[date]:{'[[Hero]]':'Hero actually found gate','[[Scholar]]':'Retained legacy aid'}}});
const other=note('Other','quest'),hero=note('Hero','pc'),scholar=note('Scholar','npc'),wrong={...hero,path:'1-Campaigns/Else/2 - The Party/Hero.md',data:{...hero.data,campaign:'Else'}};
const summary:ProjectedNote={path:base+'1 - Session Summaries/'+date+'/Test '+date+' Session Summary.md',data:{campaign,type:'sessionsummary',session_date:date,chapter:'Specific chapter'},body:'',title:'Session',slug:'session',assetApprovals:[]};
const visible=[q,other,hero,scholar,wrong,summary];
const own=(r:Metadata)=>({entity:'[[Find Token]]',record_scope:'session_event',...r});
const data:Metadata={timeline_beats:[{id:'B2',related_quests:['[[Find Token]]'],participants:['[[Scholar]]'],title:'Scene only should not be quest progress',summary:'Scene only sentinel',transcript_reference:'Test '+date+' Final Transcript:L30-L60'},{id:'B1',transcript_reference:'Test '+date+' Final Transcript:L1-L29'}],
 quest_progress:[{id:'P',quest:'[[Find Token]]',status:'active',change:'advanced',update:'The main advancement',completed_steps:['Find gate'],open_objectives:['The next action'],beat_ids:['B1'],transcript_reference:'Test '+date+' Final Transcript:L10-L20'},{id:'Other',quest:'[[Other]]',related_quests:['[[Find Token]]'],status:'completed',change:'completed',update:'Unrelated sentinel'}],
 entity_details:[
 own({id:'O',section:'objective',text:'Find gate',completed:false}),
 own({id:'D',section:'discovery',text:'The clue',beat_id:'B2'}),
 own({id:'L',section:'timeline',text:'Found the gate',beat_id:'B2'}),
 own({id:'Lcopy',section:'timeline',text:'Found the gate',beat_id:'B2'}),
 own({id:'I',section:'involvement',participant:'[[Hero]]',text:'Hero actually found gate',transcript_reference:'Test '+date+' Final Transcript:L40-L43',beat_id:'B2'}),
 own({id:'Icopy',section:'involvement',participant:'[[Hero]]',text:'Hero actually found gate',beat_id:'B2'}),
 own({id:'I2',section:'involvement',participant:'[[Hero]]',text:'Hero inspected a token',transcript_reference:'Test '+date+' Final Transcript:L5-L8'}),
 own({id:'N',section:'involvement',participant:'[[1-Campaigns/Else/2 - The Party/Hero]]',text:'Other campaign sentinel'}),
 own({id:'R',section:'reward_promised',text:'A recorded payment'}),
 own({id:'R2',section:'reward_received',text:'Five coins'}),
 own({id:'private-1',section:'discovery',text:'Private sentinel',dm_only:true}),
 own({id:'dup',section:'discovery',text:'Duplicate ID sentinel'}),
 own({id:'dup',section:'discovery',text:'Second duplicate ID sentinel',private:true}),
 own({id:'archive-1',section:'timeline',text:'Undated archive sentinel',record_scope:'undated_legacy_snapshot'}),
 own({id:'false-link',section:'quest_reference_context',text:'Reference context sentinel'}),
 ]};
const owner=(d:Metadata= data):Note=>({path:base+'1 - Session Summaries/'+date+'/Test '+date+' Session Tracking.md',data:{campaign,type:'sessiontracking',session_date:date,...d},body:''});
const c:QuestContext={notes:visible,value:async v=>Array.isArray(v)?v.join(' / '):String(v??''),image:async()=>'',participant:async ref=>ref,resolveNote:()=>undefined,diagnostic:()=>{},dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>'};
test('Quest state, typed categories and participants come only from exact canonical quest ownership',()=>{
 const m=projectQuest(q,[owner()],visible);
 assert.equal(m.status,'active');
 assert.equal(m.objective.checklist.find(o=>o.text==='Find gate')?.status,'open','progress step must not complete checklist');
 assert.equal(m.objective.checklist.find(o=>o.text==='Already done')?.status,'complete');
 assert.equal(m.objective.checklist.find(o=>o.text==='Future question')?.status,'open');
 assert.deepEqual(m.discoveries,[{date,text:'The clue'},{text:'Undated clue'}]);
 assert.deepEqual(m.rewards.promised,['A recorded payment']);
 assert.deepEqual(m.rewards.olderPromised,['A separate old reward']);
 assert.deepEqual(m.rewards.received,['Five coins']);
 assert.equal(m.activity.filter(a=>a.text==='Found the gate').length,1);
 assert.equal(m.activity.find(a=>a.text==='Beyond recorded sessions')?.date,undefined);
 assert.equal(m.involvement.length,3);
 assert.deepEqual(m.involvement.map(a=>a.text),['Hero inspected a token','Hero actually found gate','Retained legacy aid']);
 assert.doesNotMatch(JSON.stringify(m),/sentinel/i);
});
test('Quest activity sorts by exact transcript scene then line, excludes cross-campaign/hidden owners and empty sources',()=>{
 const m=projectQuest(q,[owner(),{...owner(),path:base+'unapproved.md'}],visible);
 assert.equal(m.activity[0].text,'The main advancement');
 assert.ok(m.activity.findIndex(a=>a.text==='Found the gate')>0);
 const duplicate=projectQuest(q,[owner(),owner()],visible);
 assert.ok(!duplicate.activity.some(a=>a.text==='The main advancement'));
 const priv=projectQuest(q,[owner({...data,private:true})],visible);
 assert.ok(!priv.activity.some(a=>a.text==='The main advancement'));
});
test('Explicit latest status conflicts are not decided via objective flags or incidentally related quest progress',()=>{
 const p=owner({...data,quest_progress:[{quest:'[[Find Token]]',status:'completed',change:'completed',id:'C'},{quest:'[[Find Token]]',status:'active',change:'advanced',id:'A'}]});
 assert.equal(projectQuest(q,[p],visible).status,'conflict');
 assert.equal(projectQuest(q,[p],visible).statusConflict,true);
});
test('A dated historical record is a valid explicitly sourced milestone without a fabricated session link',()=>{
 const old=note('History','quest'),oldDate='2025-01-01';
 const hist:Note={path:base+'9 - Historical Records/Test '+oldDate+' Historical Record.md',data:{type:'sessiontracking',campaign,session_date:oldDate,entity_details:[{id:'historical',entity:'[[History]]',section:'timeline',record_scope:'session_event',text:'Recorded earlier milestone',source_basis:'accepted_campaign_note',source_locator:'timeline[0]'}]},body:''};
 const m=projectQuest(old,[hist],[...visible,old]);assert.equal(m.activity[0].date,oldDate);
 assert.equal(m.activity[0].text,'Recorded earlier milestone');
 const wrongHistory={...hist,path:base+'9 - Historical Records/Bad copied note.md'};
 assert.equal(projectQuest(old,[wrongHistory],[...visible,old]).activity.length,0);
});
test('Projected quest renderer is three-column native activity/involvement and nests explicit supporting details',async()=>{
 const html=await renderProjectedQuest(q,c,[owner()]);
 assert.match(html,/<h2>Objectives &amp; Progress<\/h2>/);
 assert.match(html,/1 of 3 objectives completed/);
 assert.match(html,/quest-objective-open/);
 assert.match(html,/<th>Session Date \/ Chapter<\/th><th>Quest Activity<\/th><th>Development \/ Outcome<\/th>/);
 assert.match(html,/<th>Session Date \/ Chapter<\/th><th>NPC \/ PC<\/th><th>Role \/ Action for this Quest<\/th>/);
 assert.match(html,/session\.html">2026-11-21/);assert.match(html,/Specific chapter/);
 assert.match(html,/Date unknown/);assert.match(html,/data-quest-filter-group/);assert.match(html,/data-quest-filter="all"/);assert.match(html,/data-quest-key=/);
 assert.doesNotMatch(html,/sentinel|Campaign Core activity \(preview\)|Record type:/i);
});

test('edited quest note milestones fold only into uniquely correlated same-date source records',()=>{
 const edited=note('Find Token','quest',{timeline:[date+': Revised wording of the first account',date+': A second distinct milestone',date+': Ambiguous source is preserved',date+': Wrong source is preserved']});
 const source=(id:string,index:number,text:string,ref='[[Find Token]]')=>own({id,section:'timeline',text,source_basis:'accepted_campaign_note',source_entity_note:ref,source_locator:'timeline['+index+']'});
 const m=projectQuest(edited,[owner({entity_details:[source('M',0,'Earlier migration wording'),source('A',2,'Ambiguous one'),source('B',2,'Ambiguous two'),source('W',3,'Wrong source migration','[[Other]]')]})],[edited,other,summary]);
 assert.equal(m.activity.filter(a=>a.text==='Revised wording of the first account').length,0);
 assert.deepEqual(m.activity.find(a=>a.text==='Earlier migration wording')?.supporting.map(a=>a.text),['Revised wording of the first account']);
 for(const text of ['A second distinct milestone','Ambiguous source is preserved','Wrong source is preserved'])assert.ok(m.activity.some(a=>a.text===text));
});
