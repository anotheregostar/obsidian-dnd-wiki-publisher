import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import {sourceCards,chapterRelatedLinks} from '../src/ui/dashboards.js';
import {Resolver} from '../src/core/links.js';
import type {ProjectedNote} from '../src/core/model.js';
const c='Test',prefix='1-Campaigns/Test/',hub=prefix+'0 - Test Hub/0 - Test Hub.md',party=prefix+'2 - The Party/The Group.md',hero=prefix+'2 - The Party/Hero.md',privatePC=prefix+'2 - The Party/Hidden.md',session=prefix+'1 - Session Summaries/2026-10-17/Test 2026-10-17 Session Summary.md';
const fm=(data:Record<string,unknown>,body='')=>'---\n'+stringify({campaign:c,...data})+'---\n'+body;
const card=(p:string,img='portrait.webp')=>'> <a class="clean-link" href="obsidian://open?vault=test&file='+encodeURIComponent(p.replace(/\.md$/,''))+'">\n> <img src="'+img+'" alt="test"><br>\n> </a>';
const dashboard=(kind:string,title:string,body:string)=>fm({cssclasses:['party-dashboard'],icon_type:kind,title:'[['+title+']]',related_pcs:['[[Hero]]','[[Hidden]]']},body+'\n```dataviewjs\nthrow new Error("DO_NOT_EXECUTE")\n```');
test('only exact local Obsidian source card targets and plain images are accepted',()=>{
 assert.deepEqual(sourceCards(card(hero)),[{path:hero,image:'portrait.webp'}]);
 assert.deepEqual(sourceCards(card(hero,'../evil.png')),[]);
 assert.deepEqual(sourceCards(card('1-Campaigns/Test/../bad.md')),[]);
 assert.deepEqual(sourceCards(card(hero).replace('obsidian://open','https://example.com')),[]);
});
test('private dashboards derive roster, canonical session and navigation only from visible projected records',async()=>{
 const files:Record<string,string>={
  '0-Vault Hub/0-Vault Hub.md':fm({cssclasses:['party-dashboard'],icon_type:'hub'},card(hub,'hub.png')+'\n'+card(party,'party.png')),
  [hub]:dashboard('hub','0 - Test Hub',card(hero)+'\n'+card(privatePC)),
  [party]:dashboard('party','The Group',card(hero)+'\n'+card(privatePC)),
  [hero]:fm({type:'player',icon_type:'player',class:'Fighter',level:3,race:'Human'}),
  [privatePC]:fm({type:'player',icon_type:'player',wiki:{visibility:'hidden'},name:'HIDDEN_PC_SENTINEL'}),
  [session]:fm({type:'sessionsummary',icon_type:'summary',session_date:'2026-10-17',pcs_present:['[[Hero]]'],session_title:'Newest session'},'## Recap\nExact narrative'),
 };
 const reads:string[]=[];
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>{reads.push(p);return Buffer.from(files[p]);}};
 const result=await build(vault,{notes:[],campaigns:[c],audience:'dm',campaignPreview:true});
 assert.equal(result.preview?.rendered,4);
 assert.equal(result.pages,4);
 const home=Buffer.from(result.files.get('index.html')!).toString();
 const group=result.renderedPages.find(p=>p.title==='The Group')!;
 const campaign=result.renderedPages.find(p=>p.title==='Test Campaign Hub')!;
 assert.match(home,/Vault Hub/);assert.match(home,new RegExp(group.slug+'\\.html'));assert.match(home,new RegExp(campaign.slug+'\\.html'));
 assert.match(group.html,/Fighter/);assert.match(group.html,/Newest session/);assert.match(group.html,/Recent Quests/);
 assert.doesNotMatch(group.html,/HIDDEN_PC_SENTINEL|DO_NOT_EXECUTE|obsidian:\/\//);
 assert.doesNotMatch(home,/HIDDEN_PC_SENTINEL|DO_NOT_EXECUTE/);
 assert.match(campaign.html,/Campaign journal/);assert.match(campaign.html,/Chapters/);
 const html=Buffer.from(result.files.get(campaign.slug+'.html')!).toString();
 assert.match(html,/Latest session/);assert.match(html,/navigation\.js/);
 assert.ok(result.files.has('navigation.js'));
 reads.length=0;
 const publicResult=await build(vault,{notes:[],campaigns:[c],audience:'players'});
 assert.equal(publicResult.pages,0);assert.ok(!publicResult.files.has('navigation.js'));assert.ok(!reads.includes('0-Vault Hub/0-Vault Hub.md'));
 assert.doesNotMatch(Buffer.from(publicResult.files.get('index.html')!).toString(),/The Group|Vault Hub/);
});

test('Schema 2 dashboard attendance uses the exact Tracking roster and withholds an unverified owner',async()=>{
 const owner=session.replace(' Session Summary.md',' Session Tracking.md');
 const files:Record<string,string>={
  '0-Vault Hub/0-Vault Hub.md':fm({cssclasses:['party-dashboard'],icon_type:'hub'},card(hub,'hub.png')+'\n'+card(party,'party.png')),
  [hub]:dashboard('hub','0 - Test Hub',card(hero)),
  [party]:dashboard('party','The Group',card(hero)),
  [hero]:fm({type:'player',icon_type:'player',class:'Fighter',level:3,race:'Human'}),
  [session]:fm({type:'sessionsummary',icon_type:'summary',session_date:'2026-10-17',note_schema_version:2,session_tracking_note:'[['+owner.replace(/\.md$/,'')+']]',session_title:'Modern session'},'## Recap\nExact narrative'),
  [owner]:fm({type:'sessiontracking',session_date:'2026-10-17',pcs_present:['[[Hero]]'],pcs_absent:[]}),
 };
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>Buffer.from(files[p])};
 const run=()=>build(vault,{notes:[],campaigns:[c],audience:'dm',campaignPreview:true});
 const result=await run();
 for(const title of ['Test Campaign Hub','The Group']){
  const h=result.renderedPages.find(p=>p.title===title)?.html??'';
  assert.match(h,/Modern session/);assert.match(h,/Characters present<\/span>[\s\S]*?>Hero<\/a>/);
 }
 assert.match(Buffer.from(result.files.get('index.html')!).toString(),/Characters present<\/span>[\s\S]*?>Hero<\/a>/);
 files[owner]=fm({type:'sessiontracking',session_date:'2026-10-17',pcs_present:['[[Hero]]'],pcs_absent:[],wiki:{visibility:'hidden'}});
 const invalid=await run();
 assert.doesNotMatch(invalid.renderedPages.find(p=>p.title==='Test Campaign Hub')?.html??'',/Characters present<\/span>/);
});
test('Chapter dashboard related records hide missing and private references and deduplicate only exact links',()=>{
 const chapter:ProjectedNote={path:prefix+'0 - Test Hub/1 - Chapters/Chapter One.md',data:{campaign:c,type:'chapter'},title:'Chapter One',slug:'chapter-one',body:'',assetApprovals:[]};
 const npc:ProjectedNote={path:prefix+'3 - NPC Summaries (Player Facing)/Sage.md',data:{campaign:c,type:'npc'},title:'Sage',slug:'sage',body:'',assetApprovals:[]};
 const hidden:ProjectedNote={...npc,path:prefix+'3 - NPC Summaries (Player Facing)/Hidden Sage.md',title:'PRIVATE_SENTINEL',slug:'hidden'};
 const unrendered:ProjectedNote={...npc,path:prefix+'3 - NPC Summaries (Player Facing)/Blocked Sage.md',title:'Blocked Sage',slug:'blocked'};
 const resolver=new Resolver([chapter,npc,hidden,unrendered],new Map([[chapter.path,chapter],[npc.path,npc],[unrendered.path,unrendered]]),[]);
 const result=chapterRelatedLinks(chapter,['[[Sage]]','[[Sage]]','[[Sage|Alternate identity]]','[[Hidden Sage]]','[[Missing Person]]','[[Blocked Sage]]'],[{note:npc,kind:'npc'}],resolver);
 assert.equal((result.html.match(/>Sage<\/a>/g)||[]).length,1);
 assert.match(result.html,/>Alternate identity<\/a>/);assert.equal(result.omitted,3);
 assert.doesNotMatch(result.html,/PRIVATE_SENTINEL|Hidden Sage|Missing Person|Blocked Sage|Unavailable/);
});
