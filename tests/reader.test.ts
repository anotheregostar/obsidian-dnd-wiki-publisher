import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import {readerOutline} from '../src/ui/reader.js';
const date='2026-01-02',prefix='1-Campaigns/Test/1 - Session Summaries/'+date+'/';
const session=prefix+'Test '+date+' Session Summary.md',tracking=prefix+'Test '+date+' Session Tracking.md',hero='1-Campaigns/Test/2 - The Party/Hero.md',quest='1-Campaigns/Test/4 - Quests/Goal.md',place='1-Campaigns/Test/5 - Locations/Place.md';
const fm=(d:Record<string,unknown>,body='')=>'---\n'+stringify({campaign:'Test',...d})+'---\n'+body;
const body='# Session overview\n\n```session-dashboard\nlayout: grid\ntheme: auto\ncards: party, location, quests, discovery\n```\n\n## Chronology\n\n> [!plain-dark-blue]\n>\n> ```session-embed\n> view: timeline\n> ```\n\n## Report\n\n```session-report\nsection: mentions\n```';
function fixture(){
 const files:Record<string,string>={
 [session]:fm({type:'sessionsummary',session_date:date},body),
 [tracking]:fm({type:'sessiontracking',session_date:date,pcs_present:['[[Hero]]'],dashboard_location:'[[Place]]',quests:['[[Goal]]'],dashboard_discovery:'Recorded discovery.',timeline_beats:[{id:'one',title:'First scene',summary:'First recorded narrative',participants:['[[Hero]]'],location:'[[Place]]',record_scope:'session_event'},{id:'two',title:'Second scene',summary:'Second exact narrative',participants:['[[Hero]]'],record_scope:'session_event'},{id:'private',title:'HIDDEN_SENTINEL',summary:'PRIVATE_ROW_SENTINEL',dm_only:true}],session_entity_mentions:[{id:'mention',entity:'[[Hero]]',role:'Recorded role'}]}),
 [hero]:fm({type:'player'}),[quest]:fm({type:'quest'},'Legacy quest narrative'),[place]:fm({type:'location'})
 };
 return {list:async()=>Object.keys(files),read:async(p:string)=>Buffer.from(files[p])};
}
test('dashboard has exactly four cards and existing values stay linked and intact',async()=>{
 const r=await build(fixture(),{audience:'dm',notes:[],campaigns:['Test'],campaignPreview:true});
 const n=r.renderedPages.find(p=>p.title.includes('Session Summary'))!;
 assert.equal((n.html.match(/class="session-card session-card-/g)||[]).length,4);
 assert.match(n.html,/Recorded discovery\./);assert.match(n.html,/>Hero<\/a>/);assert.match(n.html,/>Goal<\/a>/);assert.match(n.html,/>Place<\/a>/);
});
test('timeline and report disclosures preserve recorded titles, facts, ordering and hidden row filtering',async()=>{
 const r=await build(fixture(),{audience:'dm',notes:[],campaigns:['Test'],campaignPreview:true});
 const n=r.renderedPages.find(p=>p.title.includes('Session Summary'))!;
 assert.equal((n.html.match(/<details class="session-entry"/g)||[]).length,3);
 assert.match(n.html,/<details class="session-entry" open(?:="")?>/);
 assert.match(n.html,/First recorded narrative/);assert.match(n.html,/Second exact narrative/);assert.match(n.html,/Recorded role/);
 assert.ok(n.html.indexOf('First scene')<n.html.indexOf('Second scene'));
 assert.doesNotMatch(n.html,/HIDDEN_SENTINEL|PRIVATE_ROW_SENTINEL|\[!plain-dark-blue\]/);
 assert.match(n.html,/data-callout="plain-dark-blue"/);
});
test('private reader shell has persistent campaign links, active page and outline with matching anchors',async()=>{
 const r=await build(fixture(),{audience:'dm',notes:[],campaigns:['Test'],campaignPreview:true});
 const n=r.renderedPages.find(p=>p.title.includes('Session Summary'))!;
 const html=Buffer.from(r.files.get(n.slug+'.html')!).toString(),home=Buffer.from(r.files.get('index.html')!).toString();
 assert.match(html,/class="reader-topbar"/);assert.match(html,/aria-current="page"/);assert.match(html,/class="reader-mobile"/);
 assert.match(html,/On this page/);assert.match(html,/href="#read-section-1"/);assert.match(html,/id="read-section-1"/);
 assert.match(home,/Choose a campaign/);assert.match(home,/Campaign Wiki/);
 assert.doesNotMatch(html,/PRIVATE_ROW_SENTINEL/);
});
test('outline uses neutral deterministic anchor identifiers and sanitizes heading labels',()=>{
 const r=readerOutline('<h2>Heading &amp; <a href="a.html">Link</a></h2><h3>Another</h3>');
 assert.deepEqual(r.links.map(x=>x.id),['read-section-1','read-section-2']);
 assert.equal(r.links[0].label,'Heading &amp; Link');
 assert.match(r.body,/<h2 id="read-section-1">/);
});
