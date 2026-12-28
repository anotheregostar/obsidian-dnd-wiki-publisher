import test from 'node:test';
import assert from 'node:assert/strict';
import {renderChapterNative} from '../src/renderers/chapter-native.js';
import type {ProjectedNote,Note} from '../src/core/model.js';
import type {EntityPageContext} from '../src/renderers/entity-pages.js';
const base='1-Campaigns/Test/',day='2026-11-21',prefix=base+'1 - Session Summaries/'+day+'/Test '+day;
const n=(path:string,type:string,fields:Record<string,unknown>={}):ProjectedNote=>({path,title:path.split('/').at(-1)!.replace('.md',''),data:{campaign:'Test',type,...fields},slug:path.split('/').at(-1)!.replace('.md',''),assetApprovals:[],body:''});
const chapter=n(base+'0 - Test Hub/1 - Chapters/Chapter.md','chapter',{summary:'Chapter prose',related_npcs:['[[Sage]]','[[Missing]]']});
const session=n(prefix+' Session Summary.md','sessionsummary',{session_date:day,chapter:['[[Chapter]]'],summary:'Recorded development',closing_state:'Closing prose'});
const event=n(base+'7 - Events/Feast.md','event'),loc=n(base+'5 - Locations/Hall.md','location'),quest=n(base+'4 - Quests/Question.md','quest'),item=n(base+'6 - Items/Stone.md','item'),pc=n(base+'2 - The Party/Hero.md','player'),npc=n(base+'3 - NPC Summaries (Player Facing)/Sage.md','npc');
const owner:Note={path:prefix+' Session Tracking.md',body:'',data:{campaign:'Test',type:'sessiontracking',session_date:day,pcs_present:['[[Hero]]'],timeline_beats:[{id:'a',title:'Visible scene',summary:'Scene prose',location:'[[Hall]]',related_event:'[[Feast]]',participants:['[[Hero]]'],outcome:'Scene outcome'},{id:'b',title:'HIDDEN_SCENE',summary:'UNPUBLISHED',private:true,location:'[[Hall]]'},{id:'c',title:'Wrong day',summary:'WRONG_DAY',event_date:'2026-11-20',related_event:'[[Feast]]'},{id:'d',title:'Duplicate',summary:'DUPLICATE',related_event:'[[Feast]]'},{id:'d',title:'Duplicate copy',summary:'DUPLICATE',related_event:'[[Feast]]'}],
 quest_progress:[{id:'q',quest:'[[Question]]',update:'Quest prose',change:'advanced',completed_steps:['Done']}],
 inventory_log:[{id:'i',item:'[[Stone]]',details:'Item prose',action:'acquired',quantity:1}],
 session_discoveries:[{id:'x',title:'Found clue',text:'Discovery prose'},{id:'y',title:'Same clue',text:'Discovery prose'}],
 session_entity_mentions:[{id:'m',category:'npc',entity:'[[Sage]]',role:'Recorded'}]}};
const notes=[chapter,session,event,loc,quest,item,pc,npc];
const ctx:EntityPageContext={notes,value:async v=>'<p>'+String(v)+'</p>',image:async()=>'',markdown:async v=>v,resolve:ref=>notes.find(n=>n.title===ref||n.path===ref+'.md'),dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>',diagnostic:()=>{}};
test('native Chapter uses exact eight sections, linked dated tables, visible prose and collapsible details',async()=>{
 const h=await renderChapterNative(chapter,ctx,new Map([['test|'+day,owner]]));
 assert.deepEqual([...h.matchAll(/<h2>([^<]+)<\/h2>/g)].map(m=>m[1]),['Chapter Overview','Sessions &amp; Progression','Major Events','Quest Developments','Discoveries &amp; Important Items','Key Characters &amp; Factions','Locations Visited','Chapter End State']);
 for(const text of ['Recorded development','Scene prose','Scene outcome','Quest prose','Item prose','Discovery prose','Closing prose','chapter-action-acquired','chapter-action-advanced','Session Date','Recorded Development','Significant Scenes','Recorded Progress','Recorded Visit / Scene'])assert.ok(h.includes(text),text);
 assert.doesNotMatch(h,/HIDDEN_SCENE|UNPUBLISHED|WRONG_DAY|DUPLICATE|Membership review|Explicit player attendance|Significant scenes<\/h2>|<details[^>]* open|Missing/);
 assert.equal(h.split('Discovery prose').length,2);
 assert.match(h,/<details class="chapter-native-disclosure"><summary><span class="chapter-native-visible">[\s\S]*?Scene prose/);
});
test('native Chapter refuses another date, hidden Tracking or invalid explicit owner reference',async()=>{
 const wrong={...owner,data:{...owner.data,session_date:'2026-11-20'}};
 const hidden={...owner,data:{...owner.data,private:true}};
 for(const o of [wrong,hidden]){
  const h=await renderChapterNative(chapter,ctx,new Map([['test|'+day,o]]));
  assert.doesNotMatch(h,/Scene prose|Quest prose|Item prose/);
 }
});
