import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import {renderedText,makeNavigationIndex,archivePage} from '../src/ui/web-navigation.js';
import type {ProjectedNote} from '../src/core/model.js';
const slug=(x:string)=>'n-'+x.repeat(24);
test('search serializes visible rendered text safely without markup, attributes, or execution',()=>{
 const html='<h2>Spell &amp; magic</h2><p>Known <a href="private-path.html">words</a> &#39;quote&#39;</p><script>UNSAFE_SCRIPT</script><span title="NO_ATTRIBUTE">Alice</span>';
 assert.equal(renderedText(html),"Spell & magic Known words 'quote' Alice");
 const p={slug:slug('a'),title:'A <script>',campaign:'Test',kind:'npc',html};
 const index=makeNavigationIndex([p,{...p,slug:'unsafe"]',title:'BAD_ROUTE'}],['Test']);
 const context=vm.createContext({});
 vm.runInContext(index.routeJS,context);vm.runInContext(index.searchJS,context);
 assert.equal(context.__WIKI_NAV.routes.length,1);assert.equal(context.__WIKI_SEARCH[0].text,renderedText(html));
 assert.doesNotMatch(index.routeJS+index.searchJS,/BAD_ROUTE|UNSAFE_SCRIPT|NO_ATTRIBUTE|private-path|<script>/);
});
function note(c:string,type:string,title:string,s:string,date?:string,chapter?:string):ProjectedNote{
 const path=type==='chapter'?'1-Campaigns/'+c+'/0 - '+c+' Hub/1 - Chapters/'+title+'.md':'1-Campaigns/'+c+'/1 - Session Summaries/'+date+'/'+title+'.md';
 return {path,data:{campaign:c,type,session_date:date,chapter:chapter?[chapter]:[],session_title:title},body:'',title,slug:slug(s),assetApprovals:[]};
}
test('session archive preserves campaign/date identity and exact canonical chapter membership',()=>{
 const a=note('A','sessionsummary','Campaign A Recap','a','2026-01-02','[[Same Chapter]]'),b=note('B','sessionsummary','Campaign B Recap','b','2026-01-02','[[Same Chapter]]');
 const old=note('A','sessionsummary','Earlier Recap','c','2025-01-02','[[No such chapter]]');
 const ca=note('A','chapter','Same Chapter','d'),cb=note('B','chapter','Same Chapter','e');
 const la=note('A','longsummary','A long','f','2026-01-02'),lb=note('B','longsummary','B long','1','2026-01-02');
 const rows=[a,b,old,ca,cb,la,lb].map(n=>({note:n,kind:String(n.data.type)}));
 const html=archivePage(new Map(),rows);
 const cards=html.match(/<article class="web-session"[\s\S]*?<\/article>/g)!;
 assert.equal(cards.length,3);assert.match(cards[0],new RegExp('data-chapter="'+ca.slug+'"'));assert.match(cards[0],new RegExp(la.slug+'\\.html'));assert.doesNotMatch(cards[0],new RegExp(lb.slug));
 assert.match(cards[1],new RegExp('data-chapter="'+cb.slug+'"'));assert.match(cards[1],new RegExp(lb.slug+'\\.html'));
 assert.match(cards[2],/data-date="2025-01-02"/);assert.match(cards[2],/Chapter not linked/);
});
test('private preview search indexes only successful pages, never hidden or raw input; player output unchanged',async()=>{
 const c='Test',prefix='1-Campaigns/Test/',session=prefix+'1 - Session Summaries/2026-10-17/Test 2026-10-17 Session Summary.md',publicQuest=prefix+'4 - Quests/Approved.md',hidden=prefix+'4 - Quests/Hidden.md',blocked=prefix+'4 - Quests/Broken.md',tracking=prefix+'1 - Session Summaries/2026-10-17/Test 2026-10-17 Session Tracking.md';
 const fm=(data:Record<string,unknown>,body='')=>'---\n'+stringify({campaign:c,...data})+'---\n'+body;
 const files:Record<string,string>={
  [session]:fm({type:'sessionsummary',session_date:'2026-10-17',private_unused:'UNRENDERED_YAML_SENTINEL'},'## Recap\nSearchable prose spell globes.'),
  [publicQuest]:fm({type:'quest',wiki:{visibility:'players',player:{title:'Approved quest',slug:'approved-quest',fields:[],body:true}}},'Public recap.'),
  [hidden]:fm({type:'quest',wiki:{visibility:'hidden'}},'HIDDEN_SOURCE_SENTINEL'),
  [blocked]:fm({type:'quest'},'<% BLOCKED_SOURCE_SENTINEL'),
  [tracking]:fm({type:'sessiontracking',session_date:'2026-10-17',unrelated:'RAW_TRACKING_SENTINEL'})
 };
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>Buffer.from(files[p])};
 const dm=await build(vault,{audience:'dm',campaigns:[c],notes:[],campaignPreview:true});
 assert.equal(dm.preview?.blocked,1);const read=(name:string)=>Buffer.from(dm.files.get(name)!).toString();
 assert.match(read('search-index.js'),/Searchable prose spell globes/);
 assert.doesNotMatch(read('search-index.js')+read('navigation-index.js'),/HIDDEN_SOURCE_SENTINEL|BLOCKED_SOURCE_SENTINEL|RAW_TRACKING_SENTINEL|UNRENDERED_YAML_SENTINEL|Broken/);
 assert.match(read('search.html'),/search-index\.js/);assert.doesNotMatch(read('index.html'),/search-index\.js/);
 assert.match(read('sessions.html'),/data-date="2026-10-17"/);
 const publicResult=await build(vault,{audience:'players',campaigns:[c],notes:[]});
 assert.equal(publicResult.pages,1);
 for(const f of ['search.html','sessions.html','saved.html','navigation-index.js','search-index.js','web-navigation.js'])assert.ok(!publicResult.files.has(f),f);
 assert.match(Buffer.from(publicResult.files.get('approved-quest.html')!).toString(),/Public recap/);
 assert.doesNotMatch(Buffer.from(publicResult.files.get('approved-quest.html')!).toString(),/web-navigation|HIDDEN_SOURCE|RAW_TRACKING/);
});