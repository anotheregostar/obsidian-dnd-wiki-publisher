import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {classify,inventoryCounts,loadInventory} from '../src/core/inventory.js';
import {build} from '../src/core/build.js';
import {stageQuartz} from '../src/adapters/quartz-stage.js';
import {project} from '../src/core/visibility.js';
import type {Metadata,Note} from '../src/core/model.js';
const base='1-Campaigns/Test/';
const date='2026-01-02';
const summaryPath=base+'1 - Session Summaries/'+date+'/Test '+date+' Session Summary.md';
const trackingPath=base+'1 - Session Summaries/'+date+'/Test '+date+' Session Tracking.md';
const dmPath=base+'1 - Session Summaries/'+date+'/DM Summary Notes/DM Summary.md';
const actor=base+'2 - The Party/Hero.md';
const npc=base+'3 - NPC Summaries (Player Facing)/Enemies/Scholar.md';
const transcript=base+'1 - Session Summaries/'+date+'/Transcript/HIDDEN_TRANSCRIPT.md';
const policy=(title:string,slug:string)=>({visibility:'players',player:{title,slug,fields:['campaign','session_date'],body:true}});
const note=(p:string,data:Metadata={}):Note=>({path:p,data:{campaign:'Test',...data},body:''});
const md=(data:Metadata,body='')=>'---\n'+stringify({campaign:'Test',...data})+'---\n'+body;
function mem(entries:Record<string,string>){const reads:string[]=[];return {reads,vault:{list:async()=>Object.keys(entries),read:async(p:string)=>{reads.push(p);return Buffer.from(entries[p]);}}};}
test('inventory recognizes actual canonical note layouts and sorts known support versus review',()=>{
 assert.equal(classify(note(actor,{type:'player'})).disposition,'page');
 assert.equal(classify(note(npc,{type:'npc'})).disposition,'page');
 assert.equal(classify(note(summaryPath,{type:'sessionsummary',session_date:date})).disposition,'page');
 assert.equal(classify(note(dmPath,{type:'dmsummary',session_date:date})).dmOnly,true);
 assert.equal(classify(note(trackingPath,{type:'sessiontracking'})).disposition,'support');
 assert.equal(classify(note(base+'2 - The Party/Character Embeds/Hero Embed.md',{type:'playerembed'})).disposition,'support');
 assert.equal(classify(note(base+'2 - The Party/Traveller/NPC Copy.md',{type:'npc'})).disposition,'review');
 assert.equal(classify(note(base+'0 - Test Hub/1 - Chapters/Chapter.md',{type:'chapter'})).disposition,'page');
 assert.equal(classify(note(base+'5 - Locations/Zone/Place.md',{type:'location'})).disposition,'page');
 assert.equal(classify(note(base+'2 - The Party/Party.md')).disposition,'review');
 assert.equal(classify(note(npc,{type:'npc',campaign:'Other'})).reason,'CAMPAIGN_IDENTITY_MISMATCH');
});
test('canonical journal filename and actor identity exclude backup variants and ambiguous duplicates',async()=>{
 const flat=base+'1 - Session Summaries/'+date+'/Player Summaries/Hero Summary - Test '+date+'.md';
 const nested=base+'1 - Session Summaries/'+date+'/Player Summaries/Hero/Hero Summary - Test '+date+'.md';
 const copy=base+'1 - Session Summaries/'+date+'/Player Summaries/Hero/Hero Summary - Test '+date+' 1.md';
 const data={type:'playersummary',session_date:date,character:'[[Hero]]'};
 const {vault}=mem({[flat]:md(data),[nested]:md(data),[copy]:md(data)});
 const r=await loadInventory(vault,await vault.list(),['Test']);
 assert.equal(r.entries.filter(e=>e.reason==='DUPLICATE_SESSION_IDENTITY').length,2);
 assert.equal(r.entries.find(e=>e.path===copy)?.reason,'NONCANONICAL_PLAYER_JOURNAL');
 assert.equal(r.entries.filter(e=>e.disposition==='page').length,0);
});
test('bulk inventory reads no transcripts, and player inventory skips known private sources',async()=>{
 const {vault,reads}=mem({[summaryPath]:md({type:'sessionsummary',session_date:date}),[trackingPath]:md({type:'sessiontracking'}),[dmPath]:md({type:'dmsummary'}),[transcript]:'DO NOT READ',[actor]:md({type:'player'}),['1-Campaigns/Other/2 - The Party/Other.md']:md({type:'player',campaign:'Other'})});
 const r=await loadInventory(vault,await vault.list(),['Test'],'players');
 assert.equal(inventoryCounts(r.entries).Test.page,2);
 assert.equal(inventoryCounts(r.entries).Test.support,3);
 assert.ok(!reads.includes(trackingPath)&&!reads.includes(dmPath)&&!reads.includes(transcript));
 assert.ok(!reads.some(p=>p.startsWith('1-Campaigns/Other/')));
});
test('explicit player approval cannot publish Tracking, DM summaries, embeds, backups, or raw transcripts',()=>{
 for(const n of [
  note(trackingPath,{type:'sessiontracking'}),note(trackingPath,{type:'npc'}),note(dmPath,{type:'dmsummary'}),note(dmPath,{type:'npc'}),note(transcript,{type:'npc'}),
  note(base+'2 - The Party/Character Embeds/Embed.md',{type:'playerembed'}),note(base+'2 - The Party/Backstories/Hero Copy.md',{type:'playerbu'})
 ]){
  n.data.wiki=policy('PUBLIC_SENTINEL','public-test');
  assert.equal(project(n,'players',[]),null);
 }
});
test('campaign preview is opt-in DM HTML, includes only real canonical pages, and uses honest placeholders',async()=>{
 const {vault}=mem({[summaryPath]:md({type:'sessionsummary',session_date:date},'[[Hero]] [[HIDDEN_TRANSCRIPT]] [[Test '+date+' Session Tracking]]'),[base+'0 - Test Hub/1 - Chapters/Chapter.md']:md({type:'chapter'},'UNSUPPORTED_ACTOR_RAW'),[dmPath]:md({type:'dmsummary',session_date:date},'DM_PENDING_RAW'),[npc]:md({type:'npc',template:'npctemplate'},'Unsupported body'),[trackingPath]:md({type:'sessiontracking',session_date:date},'PRIVATE_TRACKING_RAW'),[transcript]:'TRANSCRIPT_SENTINEL',[base+'2 - The Party/Character Embeds/Hero Embed.md']:md({type:'playerembed'},'EMBED_SENTINEL')});
 const opts={audience:'dm' as const,notes:[],campaigns:['Test'],campaignPreview:true};
 const r=await build(vault,opts);
 assert.deepEqual(r.preview,{rendered:1,blocked:3,unsupported:0});
 assert.equal(r.pages,4);
 const nav=Buffer.from(r.files.get('index.html')!).toString();
 assert.match(nav,/Choose a campaign/);assert.match(nav,/Chapters/);assert.match(nav,/Session Summaries/);assert.match(nav,/Renderer pending/);
 const all=[...r.files].map(([p,b])=>p+Buffer.from(b).toString()).join('');
 assert.doesNotMatch(all,/PRIVATE_TRACKING_RAW|TRANSCRIPT_SENTINEL|EMBED_SENTINEL|UNSUPPORTED_ACTOR_RAW|DM_PENDING_RAW|HIDDEN_TRANSCRIPT/);
 assert.match(all,/UNSUPPORTED_DM_SUMMARY_BODY/);assert.match(all,/UNSUPPORTED_NPC_BODY/);
 await assert.rejects(build(vault,{...opts,audience:'players'}),/DM_CAMPAIGN_PREVIEW_ONLY/);
 await assert.rejects(stageQuartz(vault,opts),/PRIVATE_PREVIEW_HTML_ONLY/);
 await assert.rejects(build(vault,{audience:'dm',notes:[summaryPath],campaigns:['Test']}),/MIXED_EXPORT_SCOPE/);
 await assert.rejects(build(vault,{audience:'dm',notes:[],campaigns:['Missing']}),/CAMPAIGN_NOT_FOUND/);
});
test('player campaign scope still requires explicit approval and never includes private support in links, navigation or output',async()=>{
 const {vault,reads}=mem({[summaryPath]:md({type:'sessionsummary',session_date:date,wiki:policy('Reviewed summary','reviewed-summary')},'[[HIDDEN_TRANSCRIPT|SECRET_LABEL]] [[Test '+date+' Session Tracking|SECRET_LABEL]]'),[trackingPath]:md({type:'sessiontracking',wiki:policy('SECRET_TRACKING','secret-tracking')},'SECRET_TRACKING'),[dmPath]:md({type:'dmsummary',wiki:policy('SECRET_DM','secret-dm')},'SECRET_DM'),[transcript]:'SECRET_TRANSCRIPT',[actor]:md({type:'player'},'SECRET_ACTOR')});
 const r=await build(vault,{audience:'players',notes:[],campaigns:['Test']});
 assert.equal(r.pages,1);
 for(const [p,b] of r.files)assert.doesNotMatch(p+Buffer.from(b).toString(),/SECRET_|HIDDEN_TRANSCRIPT|secret-tracking|secret-dm/);
 assert.match(r.renderedPages[0].html,/Unavailable/);
 assert.ok(!reads.includes(trackingPath)&&!reads.includes(dmPath)&&!reads.includes(transcript));
});
