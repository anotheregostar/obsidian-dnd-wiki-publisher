import test from 'node:test';
import assert from 'node:assert/strict';
import {renderNativeInfobox,nativeInfoboxSettings,nativeInfoboxScript,nativeInfoboxCss} from '../src/ui/native-infobox.js';
import {siteDocument} from '../src/core/build.js';
import type {ProjectedNote,Metadata} from '../src/core/model.js';
const note=(type:string,data:Metadata={}):ProjectedNote=>({path:'1-Campaigns/Test/'+type+'.md',body:'',title:'Native title',slug:'native',assetApprovals:[],data:{type,...data}});
const ctx={value:async (v:unknown)=>Array.isArray(v)?v.join(', '):String(v??'')};
test('native settings select all four layouts and verified per-type accents; tabs are read-only and correctly labelled',async()=>{
 const expected={npc:'a',player:'c',quest:'a',item:'a',location:'b',event:'b',faction:'d'};
 for(const [type,layout] of Object.entries(expected)){
  const h=await renderNativeInfobox(note(type,{status:'Active',description_summary:'Exact description',related_quests:['Related Quest'],race:'Human',objective_summary:'Quest objective'}),ctx,'<img src="assets/picture.png">');
  assert.match(h,new RegExp('native-info-'+type+' native-layout-'+layout));assert.match(h,/Native title|Exact description/);assert.match(h,/data-ci-tab="details" aria-pressed="true"/);assert.match(h,/data-ci-tab="related" aria-pressed="false"/);assert.match(h,/data-ci-panel="related"[^>]*>.*Related Quest/);assert.doesNotMatch(h,/Edit mode|<form|<input|onclick=/);
 }
 assert.equal(nativeInfoboxSettings.npc.accent,'#82a9d1');assert.match(nativeInfoboxCss,/width:clamp\(270px,38%,350px\)/);assert.match(nativeInfoboxCss,/float:right/);
});
test('the card is progressively enhanced and only private native-card documents load the tab script',async()=>{
 const h=await renderNativeInfobox(note('npc',{race:'Elf',status:'Alive',titles:['Title A','Title B'],related_events:['Event A']}),ctx,'');
 assert.match(h,/Elf|Alive/);assert.match(h,/Title A/);assert.match(h,/Event A/);assert.doesNotMatch(h,/data-ci-panel="related"[^>]*hidden/);
 assert.match(siteDocument('Private',h),/src="infobox.js"/);assert.doesNotMatch(siteDocument('Player','<p>approved</p>'),/src="infobox.js"/);
 assert.match(nativeInfoboxScript,/aria-pressed/);assert.match(nativeInfoboxScript,/p.hidden=p.dataset.ciPanel!==key/);
});
test('empty fields and missing illustration preserve a usable card',async()=>{
 const h=await renderNativeInfobox(note('location',{primary_image:'[[unavailable.png]]'}),ctx,'');
 assert.match(h,/native-no-image/);assert.match(h,/Illustration unavailable/);assert.match(h,/No details recorded/);assert.match(h,/No stored related notes/);
});

test('Compendium places artwork and identity side by side, preserves both panels, and stacks on narrow cards',async()=>{
 const h=await renderNativeInfobox(note('faction',{faction_type:'Guild',influence_scope:'Regional',description_summary:'A guild',related_npcs:['Member']}),ctx,'<img src="assets/picture.png">');
 assert.match(h,/native-layout-d/);assert.match(h,/native-info-description/);assert.match(h,/data-ci-panel="details"[^>]*>[\s\S]*Faction type[\s\S]*Guild/);assert.match(h,/data-ci-panel="related"[^>]*>[\s\S]*Member/);
 assert.ok(nativeInfoboxCss.includes('.native-layout-d .native-info-header{grid-column:2;grid-row:1'));
 assert.ok(nativeInfoboxCss.includes('.native-layout-d .native-info-art{grid-column:1;grid-row:1'));
 assert.ok(nativeInfoboxCss.includes('.native-layout-d .native-info-facts{display:none}'));
 assert.ok(nativeInfoboxCss.includes('.native-layout-d .native-info-tabs,.native-layout-d .native-info-panel{grid-column:1/-1'));
 assert.ok(nativeInfoboxCss.includes('@container(max-width:340px)'));
 const missing=await renderNativeInfobox(note('faction',{description_summary:'A guild'}),ctx,'');
 assert.match(missing,/native-no-image/);
 assert.ok(nativeInfoboxCss.includes('.native-layout-d.native-no-image .native-info-header{grid-column:1/-1}'));
});
