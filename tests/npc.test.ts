import test from 'node:test';
import assert from 'node:assert/strict';
import { npcTimeline } from '../src/core/timeline.js';
import { project } from '../src/core/visibility.js';
import { renderNpc } from '../src/renderers/npc.js';
import { renderCarousel, carouselScript } from '../src/ui/carousel.js';
import { type Metadata, type ProjectedNote } from '../src/core/model.js';
const note=(name:string,data:Metadata={}):ProjectedNote=>({
 path:'1-Campaigns/Test/'+name+'.md',data:{campaign:'Candlekeep',...data},body:'',
 title:name,slug:name.toLowerCase().replaceAll(' ','-'),assetApprovals:[],
});
const npc=note('Scholar',{type:'npc'});
const event=note('Event',{type:'event',related_npcs:['[[Scholar]]'],session_date:['2026-01-02'],npc_activity:{'2026-01-02':{'[[Scholar]]':'Approved action'}}});
test('timeline formats UTC dates and links the allowed long summary and chapter',async()=>{
 const session=note('Session',{type:'sessionsummary',session_date:'2026-01-02',chapter:['[[Chapter]]']});
 const summary=note('Long Summary',{type:'longsummary',session_date:'2026-01-02'});
 const rows=npcTimeline(npc,[event,session,summary]);assert.equal(rows.length,1);
 assert.equal(rows[0].formattedDate,'January 2, 2026');assert.equal(rows[0].dateTarget,summary);assert.equal(rows[0].chapter,'[[Chapter]]');
 const html=await renderNpc(npc,{notes:[event,session,summary],value:async v=>String(v??''),image:async()=>'',diagnostic:()=>{},dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>'});
 assert.match(html,/href="long-summary.html">January 2, 2026/);
});
test('timeline fallback is audience-specific; no private target or secret action leaks',()=>{
 const running=note('Running Candlekeep Summaries');
 assert.equal(npcTimeline(npc,[event,running])[0].dateTarget,running);
 assert.equal(npcTimeline(npc,[event])[0].dateTarget,undefined);
 const raw={...event,data:{...event.data,npc_activity:{'2026-01-02':{'[[Scholar]]':'SECRET_SENTINEL'}},wiki:{visibility:'players',hidden_fields:['npc_activity'],player:{title:'Approved',slug:'approved',fields:['campaign','related_npcs','session_date','npc_activity'],assets:[],body:false}}}};
 const filtered=project(raw,'players',[])!;
 assert.equal(npcTimeline(npc,[filtered]).length,0);
});
test('timeline rejects other campaigns, partial NPC names and unapproved campaign context',()=>{
 const other=note('Other',{...event.data,campaign:'Waterdeep'});
 const partial=note('Partial',{...event.data,related_npcs:['[[Scholarship]]']});
 assert.deepEqual(npcTimeline(npc,[other,partial]),[]);
 assert.deepEqual(npcTimeline({...npc,data:{type:'npc'}},[event]),[]);
});
test('timeline validates dates, sorts deterministically and supports flat activity',()=>{
 const a=note('A',{...event.data,session_date:['2026-02-30','2025-12-31'],npc_activity:{'[[Scholar]]':'Flat action'}});
 const rows=npcTimeline(npc,[event,a]);assert.deepEqual(rows.map(r=>r.date),['2025-12-31','2026-01-02']);
 assert.deepEqual(rows,npcTimeline(npc,[a,event]));
});
test('carousel excludes rejected assets before reading captions or generating thumbnails',async()=>{
 const n=note('Safe',{primary_image:'primary',alternate_images:[{image:'denied',label:'SECRET_CAPTION',description:'SECRET_DESCRIPTION'},{image:'second',label:'Approved alternate',description:'Approved description'}]});
 const html=await renderCarousel(n,{image:async v=>v==='denied'?'':'<img src="assets/'+v+'.png" alt="Portrait">',value:async v=>{assert.doesNotMatch(String(v),/SECRET/);return String(v??'');}});
 assert.doesNotMatch(html+carouselScript,/SECRET|denied/);
 assert.match(html,/1 \/ 2/);assert.equal((html.match(/class="carousel-slide"/g)??[]).length,2);
 assert.match(html,/Approved alternate/);assert.match(html,/Approved description/);
});
test('carousel supports one-object alternates and empty approved asset sets',async()=>{
 const n=note('Safe',{alternate_images:{image:'one',label:'Single'}});
 const html=await renderCarousel(n,{image:async v=>v?'<img src="assets/one.png">':'',value:async v=>String(v??'')});
 assert.match(html,/1 \/ 1/);
 assert.equal(await renderCarousel(n,{image:async()=>'',value:async()=>{throw new Error('caption must not be read');}}),'');
});

test('timeline refuses ambiguous NPC basenames',()=>{
 const duplicate={...npc,path:'1-Campaigns/Test/Other/Scholar.md'};
 assert.throws(()=>npcTimeline(npc,[npc,duplicate,event]),/AMBIGUOUS_TIMELINE_NPC/);
});
