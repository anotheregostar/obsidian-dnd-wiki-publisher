import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {chapterSessions,renderChapter} from '../src/renderers/chapter.js';
import {build} from '../src/core/build.js';
import {project} from '../src/core/visibility.js';
import type {Metadata,ProjectedNote,Note} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
const base='1-Campaigns/Test/',chapterPath=base+'0 - Test Hub/1 - Chapters/Chapter One.md',date='2026-01-02',otherDate='2026-01-03';
const sessionPath=(d:string)=>base+'1 - Session Summaries/'+d+'/Test '+d+' Session Summary.md';
const trackingPath=(d:string)=>base+'1 - Session Summaries/'+d+'/Test '+d+' Session Tracking.md';
const note=(path:string,data:Metadata,body=''):ProjectedNote=>({path,data:{campaign:'Test',...data},body,slug:path.split('/').at(-1)!.replace(/\.md$/,''),title:path.split('/').at(-1)!,assetApprovals:[]});
const chapter=note(chapterPath,{type:'chapter',template:'chapter_summary',title:'[[Chapter One|First chapter]]',session_dates:[otherDate],related_sessions:['[[Test '+otherDate+' Session Summary]]'],related_events:['[[Stored Event]]'],related_locations:['[[Stored Location]]']});
const canonical=note(sessionPath(date),{type:'sessionsummary',session_date:date,chapter:['[[Chapter One|First chapter]]'],summary:'Canonical progression',closing_state:'Canonical closing',pcs_present:['[[Hero]]','[[Companion]]']});
const unrelated=note(sessionPath(otherDate),{type:'sessionsummary',session_date:otherDate,chapter:'[[Other chapter]]',summary:'OUTSIDE_CHAPTER'});
const tracking:Note=note(trackingPath(date),{type:'sessiontracking',session_date:date,pcs_present:['[[Hero]]'],players_present:['Player A'],timeline_beats:[
{id:'scene1',title:'Independent scene',summary:'Required no event scene',participants:['[[Companion]]'],location:'[[Visit]]',record_scope:'session_event'},
{id:'scene2',title:'Event scene',summary:'Exact named event scene',related_event:'[[Event]]',related_events:['[[Event]]'],location:'[[Visit]]'},
{id:'scene3',title:'Unplaced scene',summary:'Required unplaced scene'},
{id:'snap',title:'SNAPSHOT_SENTINEL',record_scope:'current_status_snapshot'},{id:'hidden',title:'HIDDEN_SENTINEL',private:true},{id:'wrong',title:'WRONG_DATE',session_date:otherDate},{id:'dup',title:'DUPLICATE_A'},{id:'dup',title:'DUPLICATE_B'}],
inventory_log:[{id:'gold',item:'40 platinum',action:'acquired',details:'Exact plain-text inventory',session_summary:'Exact plain-text inventory',certainty:'confirmed'},{id:'manual',item:'Manually added rope',action:'acquired',notes:'Manual canon'}],
quest_progress:[{id:'q',quest:'[[Quest]]',update:'Exact quest progress'}],session_discoveries:[{id:'d',text:'Exact discovery'}]});
const notes=[chapter,canonical,unrelated],owners=new Map([['test|'+date,tracking]]),warnings:string[]=[];
const c:EntityPageContext={notes,value:async v=>Array.isArray(v)?v.join(', '):String(v??''),image:async()=>'',markdown:async v=>v,resolve:()=>undefined,dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>',diagnostic:code=>warnings.push(code)};
test('chapter membership uses only canonical Session Summary chapter links, not stored dates or unrelated references',()=>{
 assert.deepEqual(chapterSessions(chapter,notes,owners).map(x=>x.date),[date]);
 const impostor={...canonical,path:base+'Other/'+canonical.title};
 assert.equal(chapterSessions(chapter,[chapter,impostor,unrelated],owners).length,0);
 assert.equal(project(chapter,'dm',[])?.title,'First chapter');
});
test('chapter preserves independent and unplaced scenes, separates rosters, plain-text inventory, and references',async()=>{
 const h=await renderChapter(chapter,c,owners);
 for(const x of ['Canonical progression','Canonical closing','Required no event scene','Required unplaced scene','Exact named event scene','Exact plain-text inventory','40 platinum','Manual canon','Exact quest progress','Exact discovery','Explicit scene participants','Session Summary character roster','Explicit player attendance','Player A','Stored event references','Stored location references','Membership review'])assert.ok(h.includes(x),x);
 assert.equal(h.split('Exact plain-text inventory').length,2);
 assert.doesNotMatch(h,/OUTSIDE_CHAPTER|SNAPSHOT_SENTINEL|HIDDEN_SENTINEL|WRONG_DATE|DUPLICATE_A|DUPLICATE_B/);
 assert.ok(warnings.includes('CORE_CHAPTER_DUPLICATE_RECORD'));assert.ok(warnings.includes('CORE_CHAPTER_MEMBERSHIP_REVIEW'));
});
test('private chapter preview fails closed on unknown body or explicit player approval',async()=>{
 const fence=String.fromCharCode(96).repeat(3),body=fence+'meta-bind-embed\n[[Chapter Body]]\n'+fence;
 const fm=(d:Metadata)=>'---\n'+stringify(d)+'---\n'+body;
 const files:Record<string,string>={[chapterPath]:fm(chapter.data),'templates/Chapter Body.md':'unknown template'};
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>Buffer.from(files[p])};
 await assert.rejects(build(vault,{audience:'dm',notes:[chapterPath]}),/TEMPLATE_CHANGED/);
 files[chapterPath]=fm({...chapter.data,wiki:{visibility:'players',player:{title:'Chapter',slug:'chapter',fields:['summary'],body:true}}});
 await assert.rejects(build(vault,{audience:'players',notes:[chapterPath]}),/CORE_PLAYER_REVIEW_REQUIRED/);
});

test('chapter cover uses the projected image resolver and omits absent or denied art',async()=>{
 const calls:unknown[]=[];
 const ref='[[trollskull_mystery.webp]]';
 const illustrated={...chapter,data:{...chapter.data,primary_image:ref}};
 const context={...c,image:async(v:unknown)=>{calls.push(v);return '<img src="assets/approved.png" alt="Campaign illustration">'}};
 const html=await renderChapter(illustrated,context,owners);
 assert.deepEqual(calls,[ref]);assert.match(html,/class="entity-portrait chapter-cover"/);assert.match(html,/assets\/approved\.png/);
 const denied=await renderChapter(illustrated,{...c,image:async()=>''},owners);assert.doesNotMatch(denied,/chapter-cover|approved\.png/);
 assert.doesNotMatch(await renderChapter(chapter,context,owners),/chapter-cover/);assert.deepEqual(calls,[ref]);
});
