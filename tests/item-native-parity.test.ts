import test from 'node:test';
import assert from 'node:assert/strict';
import type {Metadata,Note,ProjectedNote} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
import {projectItemNative} from '../src/core/item-native-projection.js';
import {renderProjectedItem,itemValue} from '../src/renderers/item-native.js';
const campaign='Test',base='1-Campaigns/Test/',day='2026-01-02',oldDay='2025-01-01',p=base+'6 - Items/Relic.md';
const note:ProjectedNote={path:p,title:'Relic',data:{campaign,type:'item'},body:'',slug:'relic',assetApprovals:[]};
const other:ProjectedNote={...note,path:base+'6 - Items/Other.md',title:'Other',slug:'other'};
const owner=(extra:Metadata,date=day,path=base+'1 - Session Summaries/'+date+'/Test '+date+' Session Tracking.md'):Note=>({path,body:'',data:{campaign,type:'sessiontracking',session_date:date,...extra}});
const context:EntityPageContext={notes:[note,other],value:async v=>String(v??''),image:async()=>'',markdown:async v=>v,resolve:r=>r==='Relic'?note:undefined,dateLink:(_n,label)=>label,diagnostic:()=>{},nativeInfobox:false};
test('native Item significant history uses exact typed item identity and public dated records, not mentions',()=>{
 const n={...note,data:{...note.data,timeline:[day+': Exact milestone.',day+': Preserved legacy milestone.',oldDay+': Exact milestone.']}};
 const input=owner({inventory_log:[
  {id:'i1',item:'[[Relic]]',action:'received',details:'Exact received item.',to_holder:'[[A]]',certainty:'confirmed'},
  {id:'i2',item:'[[Other]]',related_items:['[[Relic]]'],action:'received',details:'OTHER_ITEM'},
  {id:'i3',item:'[[Relic]]',action:'received',details:'HIDDEN_ITEM',dm_only:true},
  {id:'i4',item:'[[Relic]]',action:'transferred',details:'UNDATED_TRANSFER',record_scope:'undated_legacy_snapshot'},
  {id:'i5',item:'[[Relic]]',action:'transferred',details:'WRONG_DATE',event_date:oldDay},
 ],entity_details:[
  {id:'m1',entity:'Relic',section:'timeline',text:'Exact milestone.'},
  {id:'m2',entity:'Relic',section:'item_reference_context',text:'MENTION_ONLY'},
  {id:'m3',entity:'Relic',item:'Other',section:'state_change',state_key:'condition',state_value:'CONFLICTING_TARGET'},
  {id:'d',entity:'[[Relic]]',section:'state_change',state_key:'identification',state_value:'Verified',text:'Same ID'},
  {id:'d',entity:'[[Relic]]',section:'state_change',state_key:'identification',state_value:'Different result',text:'Same ID conflicting'}
 ],timeline_beats:[
  {id:'b1',title:'Scene',summary:'Direct scene',related_items:['[[Relic]]']},
  {id:'b2',item:'[[Relic]]',summary:'INCIDENTAL_REFERENCE'},
  {id:'b3',related_items:['[[Other]]'],summary:'OTHER_SCENE'}
 ]});
 const m=projectItemNative(n,[n,other],[input]);
 assert.equal(m.groups.length,3);
 assert.deepEqual(m.legacyTimeline.map(r=>r.value),['Preserved legacy milestone.','Exact milestone.']);
 assert.equal(m.omittedDuplicateMilestones,1);
 assert.doesNotMatch(JSON.stringify(m.groups),/OTHER_ITEM|HIDDEN_ITEM|UNDATED_TRANSFER|WRONG_DATE|MENTION_ONLY|CONFLICTING_TARGET|Same ID|INCIDENTAL_REFERENCE|OTHER_SCENE/);
});
test('explicit linked activity groups preserve one event and archived dates never create custody',()=>{
 const canonical=owner({inventory_log:[{id:'recv',item:'[[Relic]]',action:'received',details:'Same account',certainty:'confirmed',to_holder:'[[A]]',beat_id:'B1'}],timeline_beats:[{id:'B1',related_items:['[[Relic]]'],summary:'Same account'}]});
 const archive=owner({entity_details:[
 {id:'hist',entity:'[[Relic]]',section:'timeline',text:'Explicit recorded historical event',source_basis:'accepted_campaign_note',source_entity_note:'[['+p.replace(/\.md$/,'')+']]',source_locator:'timeline[0]',record_scope:'session_event'},
 {id:'unknown',entity:'[[Relic]]',section:'timeline',text:'Unknown source',record_scope:'session_event'},
 {id:'snapshot',entity:'[[Relic]]',section:'timeline',text:'Unknown date',source_basis:'accepted_campaign_note',source_entity_note:'[[Relic]]',source_locator:'timeline[1]',record_scope:'undated_legacy_snapshot'}
 ],inventory_log:[{id:'a',item:'[[Relic]]',action:'received',to_holder:'[[B]]',details:'Would change holder'}]},oldDay,base+'9 - Historical Records/Test '+oldDay+' Historical Record.md');
 const m=projectItemNative(note,[note,other],[canonical,archive]);
 assert.equal(m.groups.length,2);assert.equal(m.historicalGroupCount,1);
 assert.equal(m.groups.find(g=>g.row.date===day)?.rows.length,2);
 assert.doesNotMatch(JSON.stringify(m.groups),/Unknown source|Unknown date|Would change holder/);
});
test('native Item renderer preserves pinned holder and typed state, readable properties, distinct archives and no duplicate narrative',async()=>{
 const n={...note,data:{...note.data,summary:'Summary',description:'Summary',general_description:'Distinct overview',abilities:['Power'],properties:[{label:'Shield',text:'Protection'}],current_state:{attunement:'Requires attunement',knowledge_level:'Identified',other_property:'Special'},ownership_history:{discovered_by:{who:'Party',where:'Cave',during:'Battle'},holders:[{holder:'A',notes:'Older holder account'}]},timeline:[day+': Same account',oldDay+': Distinct milestone'],history_lore:{known_history:'Known lore',rumors_legends:['Rumor account']}}};
 const tracker=owner({inventory_log:[{id:'a',item:'[[Relic]]',action:'updated',custody:'holder_confirmed',certainty:'confirmed',details:'Same account',activity_id:'A1',to_holder:'[[B]]'}],entity_details:[{id:'m',entity:'Relic',section:'timeline',text:'Same account',activity_id:'A1'}]});
 const html=await renderProjectedItem(n,'Authored additional prose.',{...context,notes:[n,other]}, {state:'PINNED HOLDER — confirmation date is not a transfer date',activity:'NOT_THE_NATIVE_ACTIVITY',current:{custody:{status:'holder',holder:'B',text:'Confirmed prior handoff'},states:{},holderDiffers:false}},[tracker]);
 for(const s of ['Current Holder','\\[\\[B\\]\\]','Holder confirmation','Attunement Status','Distinct overview','Discovered by','Older holder account','Distinct milestone','Known Lore','Rumor account','Significant Activity','Shield'])assert.match(html,new RegExp(s));
 assert.equal((html.match(/Same account/g)||[]).length,1);
 assert.doesNotMatch(html,/Authored additional prose|Additional authored item notes|NOT_THE_NATIVE_ACTIVITY|knowledge_level|other_property|discovered_by|PINNED HOLDER|Recorded Item-note State|Attunement requirement|Other Property|Earlier recorded holders|Recorded details/);
 assert.match(html,/Further Ownership History/);assert.match(html,/data-quest-filter-group/);assert.match(html,/Earlier Item-note timeline/);assert.doesNotMatch(html,/Historical Item-note References/);
 assert.match(await itemValue({label:'Lore',text:'Recorded note',power_level:'Nine'},context),/Power Level/);
});


test('schema-2 Item groups the exact retained discovery occurrence, but never folds distinct or ambiguous movements',async()=>{
 const n={...note,data:{...note.data,note_schema_version:2,current_holder:'[[B]]',current_state:{location:'Stored place',attunement:'[Unknown]',active_powers:'NOT_IN_STATE'},timeline:[day+': It was found on a heavy brass chair.',day+': Party handed it to Cote for safekeeping.']}};
 const t=owner({inventory_log:[{id:'recv',item:'[[Relic]]',action:'acquired',certainty:'confirmed',to_holder:'[[B]]',details:'Recorded acquisition.'}],entity_details:[
  {id:'discover',entity:'[[Relic]]',section:'discovery',text:'The artifact was found on a heavy brass chair.',review_status:'transcript_verified',record_scope:'session_event',related_inventory_id:'recv'},
  {id:'retained',entity:'[[Relic]]',section:'timeline',text:'It was found on a heavy brass chair.',review_status:'confirmed',record_scope:'session_event',source_basis:'accepted_campaign_note',source_entity_note:'[[Relic]]',source_locator:'timeline[0]'},
  {id:'distinct',entity:'[[Relic]]',section:'timeline',text:'Party handed it to Cote for safekeeping.',review_status:'confirmed',record_scope:'session_event',source_basis:'accepted_campaign_note',source_entity_note:'[[Relic]]',source_locator:'timeline[1]'},
  {id:'unreviewed',entity:'[[Relic]]',section:'timeline',text:'UNREVIEWED_ACTIVITY'},
 ],timeline_beats:[{id:'scene',related_items:['[[Relic]]'],summary:'INCIDENTAL_SCENE'}]});
 const m=projectItemNative(n,[n,other],[t]);assert.equal(m.groups.length,2);assert.equal(m.groups[0].related?.[0].row.id,'retained');assert.equal(m.groups[1].row.id,'distinct');
 const html=await renderProjectedItem(n,'',{...context,notes:[n,other]},{state:'OUTDATED_STATE',activity:''},[t]);
 assert.match(html,/Current Holder:<\/strong> \[\[B\]\]/);assert.match(html,/Last Known Location:<\/strong> Stored place/);assert.match(html,/Attunement Status:<\/strong> \[Unknown\]/);
 assert.match(html,/class="item-activity-extra"><summary aria-label="Show more activity details"/);assert.match(html,/Acquisition notes/);assert.match(html,/Current holder/);assert.match(html,/Party handed it to Cote/);
 assert.doesNotMatch(html,/UNREVIEWED_ACTIVITY|INCIDENTAL_SCENE|NOT_IN_STATE|OUTDATED_STATE|Recorded details|Earlier movement evidence/);
 const t2=owner({...t.data,entity_details:[...(t.data.entity_details as Metadata[]),{id:'ambiguous',entity:'[[Relic]]',section:'discovery',text:'Artifact found on a heavy brass chair.',review_status:'confirmed',record_scope:'session_event'}]});
 assert.equal(projectItemNative(n,[n,other],[t2]).groups.length,4);
});
