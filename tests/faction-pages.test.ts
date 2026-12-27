import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {CorePreview} from '../src/core/core-compat.js';
import {renderFaction,type EntityPageContext} from '../src/renderers/entity-pages.js';
import {build} from '../src/core/build.js';
import type {Metadata,ProjectedNote,Diagnostic} from '../src/core/model.js';
const base='1-Campaigns/Test/',faction=base+'8 - Factions/Guild.md',rival=base+'8 - Factions/Rival.md',hero=base+'2 - The Party/Hero.md',other=base+'3 - NPC Summaries (Player Facing)/Other.md',secret=base+'3 - NPC Summaries (Player Facing)/Secret.md',event=base+'7 - Events/Meeting.md',unrelated=base+'7 - Events/Unrelated.md',date='2026-01-02',date2='2026-01-03';
const tracker=(d:string)=>base+'1 - Session Summaries/'+d+'/Test '+d+' Session Tracking.md';
const fm=(data:Metadata,body='')=>'---\n'+stringify({campaign:'Test',...data})+'---\n'+body;
const n=(path:string,data:Metadata):ProjectedNote=>({path,data:{campaign:'Test',...data},body:'',title:path.split('/').at(-1)!.replace(/\.md$/,''),slug:path.split('/').at(-1)!.replace(/\.md$/,'').toLowerCase(),assetApprovals:[]});
const f=n(faction,{type:'faction',known_members:['[[Hero]]']}),v=[f,n(rival,{type:'faction'}),n(hero,{type:'player',affiliations:['[[Guild]]']}),n(other,{type:'npc',related_factions:['[[Guild]]']}),n(secret,{type:'npc',affiliations:['[[Guild]]'],dm_only:true}),n(event,{type:'event'}),n(unrelated,{type:'event'})];
const files:Record<string,string>=Object.fromEntries(v.map(x=>[x.path,fm(x.data)]));
files[tracker(date)]=fm({type:'sessiontracking',session_date:date,entity_details:[
 {id:'event',entity:'[[Guild]]',section:'event',related_event:'[[Meeting]]',text:'Exact faction event',outcome:'Exact outcome'},
 {id:'role',entity:'[[Guild]]',section:'involvement',participant:'[[Hero]]',text:'Direct role'},
 {id:'rel',entity:'[[Guild]]',section:'relationship',participant:'[[Rival]]',relationship_status:'Allied',relationship_change:'status_changed',relationship_description:'Directional alliance',interaction:'Specific negotiation'},
 {id:'reverse',entity:'[[Rival]]',section:'relationship',participant:'[[Guild]]',relationship_status:'Hostile',relationship_change:'status_changed',interaction:'REVERSE_SENTINEL'},
 {id:'eventrole',entity:'[[Meeting]]',section:'involvement',participant:'[[Hero]]',text:'Second action for [[Guild]]'},
 {id:'unrelated',entity:'[[Unrelated]]',section:'involvement',participant:'[[Hero]]',text:'UNRELATED_EVENT [[Guild]]'},
 {id:'merepresence',entity:'[[Meeting]]',section:'involvement',participant:'[[Other]]',text:'NO_FACTION_LINK'},
 {id:'secretrole',entity:'[[Guild]]',section:'involvement',participant:'[[Secret]]',text:'SECRET_ACTOR'},
 {id:'duplicate',entity:'[[Guild]]',section:'timeline',text:'DUPLICATE_A'},
 {id:'duplicate',entity:'[[Guild]]',section:'timeline',text:'DUPLICATE_B'},
 {id:'hidden',entity:'[[Guild]]',section:'timeline',text:'HIDDEN_SENTINEL',dm_only:true},
 {id:'snapshot',entity:'[[Guild]]',section:'timeline',text:'SNAPSHOT_SENTINEL',record_scope:'current_status_snapshot'}],
 entity_activity:[{id:'world',entity:'[[Guild]]',activity_kind:'Faction activity',summary:'Exact development'},{id:'related',entity:'[[Other]]',entities:['[[Guild]]'],summary:'Related development only'}],session_entity_mentions:[{id:'mention',category:'faction',entity:'[[Guild]]',role:'Exact mention'}]});
files[tracker(date2)]=fm({type:'sessiontracking',session_date:date2,entity_details:[{id:'otherday',entity:'[[Meeting]]',section:'involvement',participant:'[[Hero]]',text:'WRONG_DAY [[Guild]]'}]});
const vault=(a:Record<string,string>)=>({list:async()=>Object.keys(a),read:async(p:string)=>Buffer.from(a[p])});
test('faction activity is exact and grouped by session, with distinct roles and directional relationship',async()=>{
 const d:Diagnostic[]=[];const core=await CorePreview.load(vault(files),Object.keys(files),v,d);
 const h=await core.factionHistory(f,v,async x=>String(x??''));
 for(const s of ['Exact faction event','Exact outcome','Exact development','Related development only','Exact mention'])assert.match(h.activity,new RegExp(s));
 assert.match(h.activity,/Additional recorded accounts/);assert.match(h.involvement,/Direct role/);assert.match(h.involvement,/Second action for/);assert.match(h.relationships,/Directional alliance/);assert.match(h.relationships,/Allied/);
 assert.doesNotMatch(h.activity+h.involvement+h.relationships,/REVERSE_SENTINEL|UNRELATED_EVENT|WRONG_DAY|NO_FACTION_LINK|SECRET_ACTOR|DUPLICATE_A|DUPLICATE_B|HIDDEN_SENTINEL|SNAPSHOT_SENTINEL/);
 assert.ok(d.some(d=>d.code==='CORE_FACTION_DUPLICATE_RECORD'));
});
test('faction profile distinguishes stored members and direct character affiliations from mere connections and shows eligible lore without a private-DM disclosure',async()=>{
 const note={...f,data:{...f.data,summary:'Exact overview',faction_identity:[{label:'Purpose',text:'Exact identity'}],assets_capabilities:{political_leverage:'Exact leverage'},faction_relationships:[{target:'[[Rival]]',status:'Neutral',nature:'Stored posture'}],rumors_secrets_hooks:{external_knowledge:['Public context'],internal_secrets:['Secret context',{label:'HIDDEN_SECRET_SENTINEL',text:'restricted',dm_only:true}],plot_hooks:['Hook']},timeline:['Dated stored history'],npc_events:{'[[Meeting]]':{summary:'Stored event'}}}};
 const c:EntityPageContext={value:async x=>JSON.stringify(x??''),image:async()=>'',markdown:async x=>x,notes:v,resolve:r=>r==='Guild'?f:undefined,dateLink:(x,label)=>'<a href="'+x.slug+'.html">'+label+'</a>',diagnostic:()=>{}};
 const h=await renderFaction(note,'> Authored tail',c,{activity:'Exact activity',involvement:'Exact role',relationships:'Exact relationship',overview:''});
 for(const s of ['Exact overview','Exact identity','Exact leverage','Hero','Stored posture','Public context','Secret context','Dated stored history','Stored event','Exact activity','Exact role','Exact relationship'])assert.match(h,new RegExp(s));
 assert.doesNotMatch(h,/Authored tail|Additional authored faction notes/);
 assert.match(h,/Known members \(faction note\)/);assert.match(h,/Affiliations recorded on character notes/);
 assert.match(h,/class="entity-section character-card theme-yellow faction-lore"/);assert.doesNotMatch(h,/Private DM reference|HIDDEN_SECRET_SENTINEL|other.html|secret.html/);
});
test('unrecognized faction template and explicitly approved public Core export fail closed',async()=>{
 const fence=String.fromCharCode(96).repeat(3),body=fence+'meta-bind-embed\n[[Faction Body]]\n'+fence;
 const a={...files,[faction]:fm({type:'faction',template:'factiontemplate'},body),'templates/Faction Body.md':'Unknown template'};
 await assert.rejects(build(vault(a),{audience:'dm',notes:[faction]}),/TEMPLATE_CHANGED/);
 const b={...a,[faction]:fm({type:'faction',template:'factiontemplate',wiki:{visibility:'players',player:{title:'Guild',slug:'guild',fields:['summary'],body:true}}},body)};
 await assert.rejects(build(vault(b),{audience:'players',notes:[faction]}),/CORE_PLAYER_REVIEW_REQUIRED/);
});
