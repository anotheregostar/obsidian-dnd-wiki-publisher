import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import sharp from 'sharp';
import {extractLegacyBody} from '../src/core/legacy-body.js';
import {renderCharacter,renderLocation,type EntityPageContext} from '../src/renderers/entity-pages.js';
import {build} from '../src/core/build.js';
import type {Metadata,ProjectedNote} from '../src/core/model.js';
const base='1-Campaigns/Test/',date='2026-01-02',pc=base+'2 - The Party/Hero.md',location=base+'5 - Locations/Place.md',journal=base+'1 - Session Summaries/'+date+'/Player Summaries/Hero Summary - Test '+date+'.md',tracking=base+'1 - Session Summaries/'+date+'/Test '+date+' Session Tracking.md';
const fm=(data:Metadata,body='')=>'---\n'+stringify({campaign:'Test',...data})+'---\n'+body;
const legacy='> [!plain-tight-neutral-gray]\n>>> ![[Hero.png]]\n>>> <span class="fake-header-ultratight">Background Summary</span>\n>>> - Authored background.\n>>> [!quote]+ **Hero**\n>>> *Authored quote.*\n>>> ```dataviewjs\n>>> SCRIPT_SENTINEL\n>>> ```\n>>> `INPUT[select(option(Test)):foo]`\n>>> Is the person linked to any groups or quests?\n>>> <span class="fake-header-tight">Later details</span>\n>>> Authored later prose.';
test('legacy PC extractor preserves static authored prose and portrait, never dynamic/config text',()=>{
 const x=extractLegacyBody(legacy);
 assert.deepEqual(x.images,['Hero.png']);assert.match(x.markdown,/### Background Summary/);assert.match(x.markdown,/Authored background/);assert.match(x.markdown,/Authored quote/);assert.match(x.markdown,/Authored later prose/);
 assert.doesNotMatch(x.markdown,/SCRIPT_SENTINEL|INPUT\[|Is the person linked|fake-header/);
 assert.equal(x.omittedBlocks,1);
});
test('unterminated code or executable HTML is never shown as authored prose',()=>{
 const x=extractLegacyBody('Before\n<script>\nRAW_JS_SENTINEL\n</script>\nAfter\n```dataviewjs\nRAW_FENCE_SENTINEL');
 assert.match(x.markdown,/Before/);assert.match(x.markdown,/After/);assert.doesNotMatch(x.markdown,/RAW_JS_SENTINEL|RAW_FENCE_SENTINEL/);
 assert.equal(x.unterminated,true);
});
test('character profile includes portrait, canonical fields, authored notes, matching journal and explicit history',async()=>{
 const image=await sharp({create:{width:2,height:2,channels:3,background:'#123456'}}).png().toBuffer();
 const files:Record<string,string|Uint8Array>={
 [pc]:fm({type:'player',race:'Elf',class:'Rogue',level:5,related_locations:['[[Place]]']},legacy),
 [location]:fm({type:'location',template:'locationtemplate'},'Unsupported synthetic body'),
 [journal]:fm({type:'playersummary',character:'[[Hero]]',session_date:date,summary:'Exact journal account.'}),
 [tracking]:fm({type:'sessiontracking',session_date:date,character_arcs:[{id:'a',character:'[[Hero]]',development:'Recorded development'},{id:'b',character:'[[Hero]]',development:'HIDDEN_ROW_SENTINEL',dm_only:true}],timeline_beats:[{id:'scene',title:'Actual scene',participants:['[[Hero]]'],location:'[[Place]]',summary:'Exact recorded narrative'}]}),
 ['z-Assets/Hero.png']:image,
 };
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>typeof files[p]==='string'?Buffer.from(files[p] as string):files[p] as Uint8Array};
 const r=await build(vault,{audience:'dm',notes:[],campaigns:['Test'],campaignPreview:true,assetRoots:['z-Assets']});
 const hero=r.renderedPages.find(p=>p.title==='Hero')!;
 assert.match(hero.html,/<img/);assert.match(hero.html,/Elf/);assert.match(hero.html,/Rogue/);assert.match(hero.html,/Authored background/);assert.match(hero.html,/Authored later prose/);
 assert.match(hero.html,/Exact journal account/);assert.match(hero.html,/Recorded development/);assert.match(hero.html,/Exact recorded narrative/);
 assert.doesNotMatch(hero.html,/SCRIPT_SENTINEL|HIDDEN_ROW_SENTINEL|INPUT\[/);
 assert.equal(r.preview?.rendered,2);
});
test('location renderer preserves description, lore, stored encounters/discoveries and omits supplementary legacy tail',async()=>{
 const n:ProjectedNote={path:location,data:{type:'location',name:'Place',status:'Active',description:'Canonical overview',summary:'Canonical overview',physical_description:{sensory_details:'Exact description'},history_lore:{known_history:'Known lore'},encounters_events:{'Past event':'Encounter narrative'},player_discoveries:['Discovery recorded'],eai_encounters:{'Legacy event':'Legacy encounter'},related_npcs:['[[Hero]]']},body:'',title:'Place',slug:'place',assetApprovals:[]};
 const c:EntityPageContext={value:async v=>JSON.stringify(v??''),image:async()=>'',markdown:async v=>v,notes:[],resolve:()=>undefined,dateLink:()=>'',diagnostic:()=>{}};
 const html=await renderLocation(n,'> <span class="fake-header-tight">Extra notes</span>\n> Exact authored tail.\n> ```dataviewjs\n> SCRIPT_SENTINEL\n> ```',c);
 assert.equal((html.match(/Canonical overview/g)||[]).length,1);
 for(const s of ['Exact description','Known lore','Encounter narrative','Discovery recorded','Legacy encounter'])assert.match(html,new RegExp(s));
 assert.doesNotMatch(html,/SCRIPT_SENTINEL|Exact authored tail|Additional authored location notes/);
});
test('unknown Location Body and player Core profile use fail-closed behavior',async()=>{
 const data:Record<string,string>={[location]:fm({type:'location',template:'locationtemplate'},'```meta-bind-embed\n[[Location Body]]\n```'),'templates/Location Body.md':'unknown template'};
 const vault={list:async()=>Object.keys(data),read:async(p:string)=>Buffer.from(data[p])};
 await assert.rejects(build(vault,{audience:'dm',notes:[location]}),/TEMPLATE_CHANGED/);
 const p= fm({type:'player',wiki:{visibility:'players',player:{title:'Hero',slug:'hero',fields:['race'],body:true}},race:'Elf'},legacy);
 await assert.rejects(build({list:async()=>[pc],read:async()=>Buffer.from(p)},{audience:'players',notes:[pc]}),/CORE_PLAYER_REVIEW_REQUIRED/);
});

test('character preview withholds a genuinely ambiguous link but preserves surrounding authored prose',async()=>{
 const files:Record<string,string>={
 [pc]:fm({type:'player'},'> Before [[Nickname]] after.'),
 [base+'3 - NPC Summaries (Player Facing)/One.md']:fm({type:'npc',aliases:['Nickname']},'Unsupported body'),
 [base+'3 - NPC Summaries (Player Facing)/Two.md']:fm({type:'npc',aliases:['Nickname']},'Unsupported body'),
 };
 const r=await build({list:async()=>Object.keys(files),read:async p=>Buffer.from(files[p])},{audience:'dm',notes:[],campaigns:['Test'],campaignPreview:true});
 const hero=r.renderedPages.find(p=>p.title==='Hero')!;
 assert.match(hero.html,/Before.*Ambiguous link - review.*after/s);
 assert.ok(r.diagnostics.some(d=>d.code==='PROFILE_AMBIGUOUS_LINK_WITHHELD'));
});
test('campaign-scoped duplicate exact names use only an explicitly consistent unique local identity',async()=>{
 const {Resolver}=await import('../src/core/links.js');
 const {project}=await import('../src/core/visibility.js');
 const src={path:'1-Campaigns/One/2 - The Party/Hero.md',data:{campaign:'One'},body:''};
 const local={path:'1-Campaigns/One/5 - Locations/Coast.md',data:{campaign:'One'},body:''};
 const distant={path:'1-Campaigns/Two/5 - Locations/Coast.md',data:{campaign:'Two'},body:''};
 const duplicate={path:'1-Campaigns/One/5 - Locations/Other/Coast.md',data:{campaign:'One'},body:''};
 const diagnostics:import('../src/core/model.js').Diagnostic[]=[];
 const notes=[src,local,distant];const visible=new Map(notes.map(n=>[n.path,project(n,'dm',[])!]));
 const r=new Resolver(notes,visible,diagnostics);
 assert.equal(r.find('Coast',src.path)?.path,local.path);
 assert.equal(r.find(distant.path,src.path)?.path,distant.path);
 assert.throws(()=>new Resolver([...notes,duplicate],visible,diagnostics).find('Coast',src.path),/AMBIGUOUS_LINK/);
 const hidden=new Map(visible);hidden.delete(local.path);
 assert.equal(new Resolver(notes,hidden,diagnostics).find('Coast',src.path),undefined);
});
test('oversized map is bounded to a DM location preview without changing the original or player limit',async()=>{
 const {Assets,hash}=await import('../src/core/assets.js');
 const image=await sharp({create:{width:6000,height:5500,channels:3,background:'#445566'}}).webp().toBuffer();
 const sha=hash(image),asset='z-Assets/Large.webp';
 const vault={list:async()=>[asset],read:async()=>image};const d:import('../src/core/model.js').Diagnostic[]=[];
 const n:ProjectedNote={path:location,data:{type:'location'},body:'',title:'Place',slug:'place',assetApprovals:[{path:asset,sha256:sha}]};
 const a=new Assets(vault,[asset],'dm',d),out=await a.image('Large.webp',n);
 assert.ok(out);const m=await sharp(a.files.get(out!)!).metadata();assert.ok(m.width!<=3200&&m.height!<=3200);assert.ok(d.some(x=>x.code==='MAP_PREVIEW_RESIZED'));assert.equal(hash(image),sha);
 await assert.rejects(new Assets(vault,[asset],'players',[]).image('Large.webp',n),/IMAGE_DECODE_FAILED/);
 await assert.rejects(new Assets(vault,[asset],'dm',[]).image('Large.webp',{...n,data:{type:'player'}}),/IMAGE_DECODE_FAILED/);
});

test('new schema PC portrait carousel keeps the primary and approved alternates in explicit order',async()=>{
 const data={type:'player',campaign:'Test',primary_image:'primary.webp',alternate_images:[{label:'Tiefling portrait',image:'tiefling.webp'},{label:'Human illusion',image:'human.webp'},{label:'SECRET',image:'denied.webp'}]};
 const hero:ProjectedNote={path:pc,data,title:'Hero',slug:'hero',body:'',assetApprovals:[]};
 const c:EntityPageContext={nativeInfobox:true,value:async v=>String(v??''),image:async v=>v==='denied.webp'?'':'<img src="'+String(v)+'">',markdown:async v=>v,notes:[],resolve:()=>undefined,dateLink:()=>'',diagnostic:()=>{}};
 const html=await renderCharacter(hero,c);assert.match(html,/wiki-carousel/);
 assert.ok(html.indexOf('primary.webp')<html.indexOf('tiefling.webp')&&html.indexOf('tiefling.webp')<html.indexOf('human.webp'));
 assert.doesNotMatch(html,/SECRET|denied\.webp/);
});
