import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {CorePreview} from '../src/core/core-compat.js';
import {renderItem,type EntityPageContext} from '../src/renderers/entity-pages.js';
import {project} from '../src/core/visibility.js';
import {build} from '../src/core/build.js';
import type {Metadata,ProjectedNote,Diagnostic} from '../src/core/model.js';
const base='1-Campaigns/Test/',item=base+'6 - Items/Relic.md',second=base+'6 - Items/Other.md',a=base+'2 - The Party/A.md',b=base+'2 - The Party/B.md',date='2026-01-02',later='2026-01-03';
const tracker=(d:string)=>base+'1 - Session Summaries/'+d+'/Test '+d+' Session Tracking.md';
const fm=(data:Metadata,body='')=>'---\n'+stringify({campaign:'Test',...data})+'---\n'+body;
const value=async(v:unknown)=>String(v??'');
const note:ProjectedNote={path:item,data:{type:'item',campaign:'Test',current_holder:'[[B]]'},title:'Relic',slug:'relic',body:'',assetApprovals:[]};
const fixtures:Record<string,string>={
 [item]:fm(note.data),[second]:fm({type:'item'}),[a]:fm({type:'player'}),[b]:fm({type:'player'}),
 [tracker(date)]:fm({type:'sessiontracking',session_date:date,inventory_log:[
 {id:'a',item:'[[Relic]]',action:'acquired',to_holder:'[[A]]',certainty:'confirmed',details:'Exact receipt.'},
 {id:'hidden',item:'[[Relic]]',action:'transferred',to_holder:'[[B]]',certainty:'confirmed',details:'SECRET_MOVEMENT',dm_only:true},
 {id:'other',item:'[[Other]]',action:'transferred',to_holder:'[[B]]',details:'OTHER_ITEM',related_items:['[[Relic]]']},
 {id:'snapshot',item:'[[Relic]]',action:'transferred',to_holder:'[[B]]',details:'SNAPSHOT_MOVEMENT',record_scope:'current_status_snapshot'}],
 entity_details:[
 {id:'d',entity:'Relic',section:'state_change',state_key:'identification',state_value:'Identified',certainty:'confirmed',text:'Exact state.'},
 {id:'m',entity:'Relic',item:'Relic',section:'item_reference_context',text:'Exact reference.'},
 {id:'conflict',entity:'Relic',item:'Other',section:'state_change',state_key:'location',state_value:'CONFLICTING_IDENTITY'}]}),
 [tracker(later)]:fm({type:'sessiontracking',session_date:later,inventory_log:[
 {id:'u',item:'[[Relic]]',action:'used',details:'Exact use.'},
 {id:'t',item:'[[Relic]]',action:'transferred',from_holder:'[[A]]',to_holder:'[[B]]',certainty:'partial',details:'Uncertain transfer.'},
 {id:'wrong',item:'[[Relic]]',action:'transferred',to_holder:'[[B]]',session_date:date,details:'WRONG_DATE'}]})
};
const vault=(f:Record<string,string>)=>({list:async()=>Object.keys(f),read:async(p:string)=>Buffer.from(f[p])});
test('item activity uses pinned custody model, dated exact identity and separate typed state',async()=>{
 const d:Diagnostic[]=[];const core=await CorePreview.load(vault(fixtures),Object.keys(fixtures),[note],d);
 const view=await core.itemHistory(note,value);
 assert.match(view.state,/Last explicitly confirmed holder/);assert.match(view.state,/Later uncertain custody-changing records require review/);assert.match(view.state,/Identified/);
 for(const s of ['Exact receipt','Exact use','Exact state','Exact reference','Uncertain transfer'])assert.match(view.activity,new RegExp(s));
 assert.doesNotMatch(view.state+view.activity,/SECRET_MOVEMENT|SNAPSHOT_MOVEMENT|OTHER_ITEM|CONFLICTING_IDENTITY|WRONG_DATE/);
});
test('confirmed item holder differing from stored holder is surfaced, not overwritten',async()=>{
 const f={...fixtures,[tracker(later)]:fm({type:'sessiontracking',session_date:later,inventory_log:[]})};
 const d:Diagnostic[]=[];const core=await CorePreview.load(vault(f),Object.keys(f),[note],d);
 const v=await core.itemHistory(note,value);assert.match(v.state,/Stored holder and last confirmed Tracking holder differ/);assert.equal(note.data.current_holder,'[[B]]');
 assert.ok(d.some(x=>x.code==='CORE_ITEM_STORED_CUSTODY_DIFFERS'));
});
test('item profile displays permanent abilities and distinct historical/rumor/current-state accounts',async()=>{
 const n={...note,data:{...note.data,summary:'Exact item summary',abilities:['Magical ability'],properties:['Property'],rarity:'Rare',current_state:{location:'Stored location',knowledge_level:'Identified',attunement:null,active_powers:''},ownership_history:{holders:[{holder:'[[A]]',notes:'Stored ownership'}]},history_lore:{known_history:['Documented lore'],rumors_legends:[{label:'Rumor',text:'Rumor account'}]},timeline:['Recorded timeline'],related_events:['[[Event]]']},body:''};
 const c:EntityPageContext={value:async v=>JSON.stringify(v??''),image:async()=>'',markdown:async v=>v,notes:[],resolve:()=>undefined,dateLink:()=>'',diagnostic:()=>{}};
 const html=await renderItem(n,'> Additional authored detail.',c,{state:'Tracking holder separate',activity:'Tracking activity'});
 assert.doesNotMatch(html,/Additional authored detail|Additional authored item notes/);
 for(const s of ['Exact item summary','Magical ability','Property','Stored location','Stored ownership','Documented lore','Rumor account','Recorded timeline','Tracking holder separate','Tracking activity'])assert.match(html,new RegExp(s));
 assert.match(html,/Stored item-note state/);assert.match(html,/Rumors and legends/);assert.match(html,/Knowledge level/);assert.doesNotMatch(html,/knowledge_level|active_powers|>Attunement</);
});
test('item self-links use clean canonical display name, public title remains explicitly approved',()=>{
 const n={path:item,data:{type:'item',name:'[[Relic]]',title:'[[Relic]]'},body:''};
 assert.equal(project(n,'dm',[])?.title,'Relic');
 assert.equal(project({...n,data:{...n.data,wiki:{visibility:'players',player:{title:'Approved relic',slug:'relic',fields:[]}}}},'players',[])?.title,'Approved relic');
});
test('item renderer fails closed on unknown template body and player approval does not enable new Core export',async()=>{
 const fence=String.fromCharCode(96).repeat(3),body=fence+'meta-bind-embed\n[[Item Body]]\n'+fence;
 const data= {...fixtures,[item]:fm({type:'item',template:'itemtemplate'},body),'templates/Item Body.md':'Unknown template'};
 await assert.rejects(build(vault(data),{audience:'dm',notes:[item]}),/TEMPLATE_CHANGED/);
 const p={...data,[item]:fm({type:'item',template:'itemtemplate',wiki:{visibility:'players',player:{title:'Relic',slug:'relic',fields:['name'],body:true}}},body)};
 await assert.rejects(build(vault(p),{audience:'players',notes:[item]}),/CORE_PLAYER_REVIEW_REQUIRED/);
});

test('mistyped item PNG extension accepted exclusively for valid PNG bytes in DM item preview',async()=>{
 const {Assets,hash}=await import('../src/core/assets.js');const {default:sharp}=await import('sharp');
 const png=await sharp({create:{width:4,height:4,channels:3,background:'#aabbcc'}}).png().toBuffer();
 const jpeg=await sharp(png).jpeg().toBuffer();const ref='z-Assets/image.wepb';const d:Diagnostic[]=[];
 const v={list:async()=>[ref],read:async()=>png};const a=new Assets(v,[ref],'dm',d);
 const out=await a.image(ref,note);assert.ok(out?.endsWith('.png'));assert.ok(d.some(x=>x.code==='ITEM_LEGACY_PNG_EXTENSION'));
 await assert.rejects(new Assets({...v,read:async()=>jpeg},[ref],'dm',[]).image(ref,note),/UNSUPPORTED_ASSET/);
 await assert.rejects(new Assets(v,[ref],'dm',[]).image(ref,{...note,data:{type:'npc'}}),/UNSUPPORTED_ASSET/);
 await assert.rejects(new Assets(v,[ref],'players',[]).image(ref,{...note,assetApprovals:[{path:ref,sha256:hash(png)}]}),/UNSUPPORTED_ASSET/);
});

test('dated custody confirmation can supersede older movement without claiming a dated transfer',async()=>{
 const f={...fixtures,[tracker(later)]:fm({type:'sessiontracking',session_date:later,inventory_log:[
  {id:'confirmation',item:'[[Relic]]',action:'updated',custody:'holder_confirmed',to_holder:'[[B]]',certainty:'confirmed',details:'Earlier transfer confirmed; exact handoff date unknown.'}]})};
 const d:Diagnostic[]=[];const core=await CorePreview.load(vault(f),Object.keys(f),[note],d);
 const view=await core.itemHistory(note,value);
 assert.match(view.state,/Last explicitly confirmed holder: \[\[B\]\] \(confirmation on 2026-01-03; transfer date not established/);
 assert.match(view.state,/Earlier movement evidence/);assert.match(view.state,/\[\[A\]\]/);
 assert.match(view.activity,/Holder confirmation/);assert.ok(!d.some(x=>x.code==='CORE_ITEM_STORED_CUSTODY_DIFFERS'));
});
test('later possible transfer prevents a stale custody confirmation from dominating',async()=>{
 const f={...fixtures,[tracker(later)]:fm({type:'sessiontracking',session_date:later,inventory_log:[
  {id:'confirmation',item:'[[Relic]]',action:'updated',custody:'holder_confirmed',to_holder:'[[B]]',certainty:'confirmed'},
  {id:'later',item:'[[Relic]]',action:'transferred',to_holder:'[[A]]',certainty:'partial'}]})};
 const d:Diagnostic[]=[];const core=await CorePreview.load(vault(f),Object.keys(f),[note],d);
 const view=await core.itemHistory(note,value);assert.doesNotMatch(view.state,/confirmation on/);assert.match(view.state,/Later uncertain custody-changing records/);
});
