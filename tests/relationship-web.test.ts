import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRelationshipDataset,embedRelationshipGraph,embedNpcRelationshipGraph,relationshipDataScript} from '../src/ui/relationship-data.js';
import {project} from '../src/core/visibility.js';
import {Resolver} from '../src/core/links.js';
import type {Note,ProjectedNote} from '../src/core/model.js';
const camp='Waterdeep';
const base='1-Campaigns/Waterdeep/';
const path=(name:string)=>base+'3 - NPC Summaries (Player Facing)/'+name+'.md';
const pc=(name:string)=>base+'2 - The Party/'+name+'.md';
const tracking=(d:string)=>base+'1 - Session Summaries/'+d+'/Waterdeep '+d+' Session Tracking.md';
const row=(id:string,from:string,to:string,status:string,extra={})=>({id,section:'relationship',entity:'[['+from+']]',target:'[['+to+']]',relationship_status:status,relationship_description:'Documented '+status,record_scope:'session_event',...extra});
const note=(p:string,data:Record<string,unknown>):Note=>({path:p,data:{campaign:camp,...data},body:''});
const a=note(path('A'),{type:'npc',name:'A'}),b=note(pc('B'),{type:'player',name:'B'}),x=note(path('Hidden'),{type:'npc',name:'Hidden',wiki:{visibility:'hidden'}}),party=note(pc('Party'),{icon_type:'party',name:'Party',related_pcs:['[[B]]']});
const owner1=note(tracking('2026-01-01'),{type:'sessiontracking',session_date:'2026-01-01',entity_details:[row('one','A','B','Friendly'),row('two','B','A','Neutral'),row('secret','A','Hidden','Hostile'),row('withheld','A','B','Hostile',{visibility:'private'}),row('snapshot','A','B','Hostile',{record_scope:'current_status_snapshot'})]});
const owner2=note(tracking('2026-02-01'),{type:'sessiontracking',session_date:'2026-02-01',entity_details:[row('three','A','B','Hostile')]});
const all=[a,b,x,party,owner1,owner2],visible=all.slice(0,4).map(n=>project(n,'dm',[])).filter((n):n is ProjectedNote=>!!n);
test('web graph preserves opposite-direction statuses, exact dates and visibility; memberships are not social bonds',()=>{
 const resolver=new Resolver(all,new Map(visible.map(n=>[n.path,n])),[]);
 const graph=buildRelationshipDataset(visible,[owner1,owner2],resolver)[camp];
 const id=(name:string)=>graph.nodes.find(n=>n.name===name)!.id;
 const current=graph.views.current.map(i=>graph.edges[i]),historical=graph.views['2026-01-01'].map(i=>graph.edges[i]);
 assert.ok(current.some(e=>e.source===id('A')&&e.target===id('B')&&e.type==='enemy'));
 assert.ok(current.some(e=>e.source===id('B')&&e.target===id('A')&&e.type==='neutral'));
 assert.ok(historical.some(e=>e.source===id('A')&&e.target===id('B')&&e.type==='friendly'));
 assert.ok(!historical.some(e=>e.type==='enemy'));
 assert.ok(current.some(e=>e.source===id('B')&&e.target===id('Party')&&e.type==='member'));
 assert.ok(!historical.some(e=>e.type==='member'));
 assert.ok(graph.views['2026-01-01+undated'].map(i=>graph.edges[i]).some(e=>e.type==='member'));
 assert.ok(!graph.nodes.some(n=>n.name==='Hidden'));
 const js=relationshipDataScript({[camp]:graph});assert.ok(!js.includes('"recordPath"')&&!js.includes('"editSource"')&&!js.includes('"transcriptRef"')&&!js.includes('Hidden'));
});
test('graph embed uses exact tab structure and safe markup, leaves other page types unchanged',()=>{
 const html='<div class="pc-tab-panel" role="tabpanel" id="pc-panel-relationships" aria-labelledby="pc-tab-relationships" tabindex="0" hidden><p>Relationship list</p></div><div class="pc-tab-panel" role="tabpanel" id="pc-panel-backstory"><p>Backstory</p></div>';
 const graph=embedRelationshipGraph(html,'Waterdeep','n-012345678901234567890123');
 assert.ok(graph.includes('wiki-relationship-graph')&&graph.includes('<div class="rel-web-list"><p>Relationship list</p></div></div><div class="pc-tab-panel" role="tabpanel" id="pc-panel-backstory"'));
 assert.equal(embedRelationshipGraph('<h2>ordinary page</h2>','Waterdeep','x'),'<h2>ordinary page</h2>');
});

test('graph accepts content-hashed WebP and PNG but rejects external or unapproved filenames',()=>{
 const resolver=new Resolver(all,new Map(visible.map(n=>[n.path,n])),[]);
 const webp='assets/'+'a'.repeat(64)+'.webp', png='assets/'+'b'.repeat(64)+'.png';
 const graph=buildRelationshipDataset(visible,[owner1],resolver,new Map([[a.path,webp],[b.path,png],[party.path,'https://example.invalid/portrait.webp']]))[camp];
 assert.equal(graph.nodes.find(n=>n.name==='A')!.imageUrl,webp);
 assert.equal(graph.nodes.find(n=>n.name==='B')!.imageUrl,png);
 assert.equal(graph.nodes.find(n=>n.name==='Party')!.imageUrl,undefined);
});

test('NPC graph uses exact native relationship marker, one hop and readable list fallback',()=>{
 const html='<section><h2>Relationships</h2><div class="npc-native-relationships"><p>Recorded relationship</p></div></section>';
 const out=embedNpcRelationshipGraph(html,'Waterdeep','n-012345678901234567890123');
 assert.match(out,/data-depth="1" data-height="600"/);assert.match(out,/<\/section><div class="npc-native-relationships rel-web-list"><p>Recorded relationship<\/p>/);
 assert.equal(embedNpcRelationshipGraph('<h2>Ordinary</h2>','Waterdeep','x'),'<h2>Ordinary</h2>');
});
