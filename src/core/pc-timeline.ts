
import {array,record,type Metadata,type Note,type ProjectedNote} from './model.js';
import {basename,dateKey,linkTarget} from './chronology.js';
import type {EntityPageContext} from '../renderers/entity-pages.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
import sanitizeHtml from 'sanitize-html';

// Scene-first parity with Campaign Core 0.1.135 pcSceneReferences/pcRecord and
// Campaign PC Records 0.2.26 pcActivityLayout/pcVerifiedTimeline.
// Only exact typed references in selected campaign sources authorize a scene.
const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(unknown|none)\]?$/i.test(v.trim());
const id=(v:unknown):string|undefined=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?String(v):clean(v)&&v===v.trim()?v:undefined;
const records=(v:unknown)=>Array.isArray(v)?v.filter(record):[];
const norm=(v:unknown)=>String(v??'').replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,a,b)=>'[['+a.trim()+'|'+(b||a.split('/').pop()).trim()+']]').replace(/\*\*|__|\x60/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const counts=(rows:Metadata[])=>{const m=new Map<string,number>();for(const r of rows){const k=id(r.id);if(k)m.set(k,(m.get(k)??0)+1);}return m;};
const explicit=(r:Metadata)=>{
 const a=r.beat_id,b=r.beat_ids,one=id(a);if(a!=null&&a!==''&&!one||b!=null&&(!Array.isArray(b)||b.some(x=>!id(x))))return [];
 const many=Array.isArray(b)?b.map(x=>id(x)!):[];return one&&many.length&&!many.includes(one)?[]:[...new Set([...(one?[one]:[]),...many])];
};
const refs:Record<string,string[]>={participants:['pc','player','npc'],related_pcs:['pc','player'],related_npcs:['npc'],location:['location'],related_locations:['location'],related_event:['event'],related_events:['event'],related_quest:['quest'],related_quests:['quest']};
const permitted=(r:Metadata,date:string,historical:boolean)=>policy.isSessionRecord(r,date)&&(!r.event_date||r.event_date===date)&&(!historical||(r.record_scope==='session_event'&&clean(r.source_basis)&&(clean(r.source_locator)||clean(r.transcript_reference))));
type Scene={id:string;raw:Metadata;index:number;metadata:{label:string;values:unknown[]}[];additional:{label:string;values:unknown[]}[]};
export type PCSession={date:string;historical:boolean;receiver?:ProjectedNote;scenes:Scene[]};
export function projectPCScenes(note:ProjectedNote,owners:Iterable<Note>,historicalOwners:Iterable<Note>,visible:ProjectedNote[]):PCSession[]{
 const campaign=String(note.data.campaign);
 const known=visible.filter(n=>n.data.campaign===campaign&&n.path.startsWith('1-Campaigns/'+campaign+'/')&&!policy.isHidden(n.data));
 const resolve=(v:unknown,types?:string[])=>{
  if(typeof v!=='string'||!/^\[\[[^\[\]|#\r\n]+(?:\|[^\[\]\r\n]+)?\]\]$/.test(v))return undefined;
  const t=linkTarget(v).replace(/\.md$/i,'').toLowerCase();
  if(!t||t.includes('\\')||t.split('/').includes('..'))return undefined;
  const hits=known.filter(n=>(t.includes('/')?n.path.replace(/\.md$/i,''):basename(n.path)).toLowerCase()===t);
  if(hits.length!==1||types&&!types.includes(String(hits[0].data.type).toLowerCase()))return undefined;
  return hits[0];
 };
 const mine=(v:unknown)=>resolve(v,['pc','player'])?.path===note.path;
 const sessions:PCSession[]=[];
 const canonical=[...owners].filter(n=>n.data.campaign===campaign),history=[...historicalOwners].filter(n=>n.data.campaign===campaign);
 for(const owner of [...canonical,...history]){
  const f=owner.data,date=dateKey(f.session_date);if(!date||f.session_date!==date)continue;
  const historical=history.includes(owner);
  if(historical&&canonical.some(n=>dateKey(n.data.session_date)===date))continue;
  const receivers=known.filter(n=>n.data.type==='sessionsummary'&&dateKey(n.data.session_date)===date);
  const expected='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Summary.md';
  if(!historical&&(receivers.length!==1||receivers[0].path!==expected||![undefined,1,2].includes(receivers[0].data.note_schema_version as number|undefined)))continue;
  if(historical&&receivers.length)continue;
  const receiver=receivers[0];
  const beats=records(f.timeline_beats),beatCounts=counts(beats),activities=records(f.entity_activity),activityCounts=counts(activities);
  const linked=new Map<string,Metadata[]>();
  // Only explicit PC activity/interaction/scene detail attached to a unique
  // beat, never a related_pcs mention or incidental string match.
  for(const r of activities){
   const k=id(r.id);
   if(!k||typeof r.id!=='string'||activityCounts.get(k)!==1||!permitted(r,date,historical)||!mine(r.entity)||!/^pc (activity|interaction|scene detail)$/i.test(String(r.activity_kind??'').trim())||!clean(r.summary))continue;
   if(r.beat_id!=null&&r.beat_id!==''&&typeof r.beat_id!=='string'||Array.isArray(r.beat_ids)&&r.beat_ids.some(v=>typeof v!=='string'))continue;
   for(const ref of explicit(r)){const bucket=linked.get(ref)??[];bucket.push(r);linked.set(ref,bucket);}
  }
  const scenes:Scene[]=[];
  for(const [index,r] of beats.entries()){
   const k=id(r.id);if(!k||beatCounts.get(k)!==1||!permitted(r,date,historical)||!clean(r.title)&&!clean(r.summary)&&!clean(r.description))continue;
   if(!array(r.participants).some(mine)&&!linked.has(k))continue;
   const scene:Scene={id:k,raw:r,index,metadata:[],additional:[]};
   for(const [label,keys,exclude] of [['Location',['location','related_locations'],false],['Other characters',['participants','related_npcs','related_pcs'],true],['Related events',['related_event','related_events'],false],['Related quests',['related_quest','related_quests'],false]] as const){
    const seen=new Set<string>(),values:unknown[]=[];
    for(const key of keys)for(const v of array(r[key])){const p=resolve(v,refs[key]);if(!p||exclude&&p.path===note.path||seen.has(p.path))continue;seen.add(p.path);values.push(v);}
    if(label==='Related quests'&&!historical){
     const progress=records(f.quest_progress),pc=counts(progress);
     for(const q of progress){const target=resolve(q.quest,['quest']);if(!target||seen.has(target.path)||!id(q.id)||pc.get(id(q.id)!)!==1||!permitted(q,date,false)||!explicit(q).includes(k))continue;seen.add(target.path);values.push(q.quest);}
    }
    if(values.length)scene.metadata.push({label,values});
   }
   const narrative=norm(r.summary||r.description),seen=new Set([narrative]);
   for(const a of linked.get(k)??[]){const v=norm(a.summary);if(v&&!seen.has(v)){seen.add(v);scene.metadata.push({label:'Character Involvement',values:[a.summary]});}}
   // In the normal Obsidian view only explicitly scene-linked distinct
   // highlights survive as additional activity. Historical owners are scene-only.
   if(!historical){
    const highlights=records(f.highlights),hc=counts(highlights);
    for(const h of highlights){
     if(!permitted(h,date,false)||id(h.id)&&hc.get(id(h.id)!)!==1||!array(h.participants).some(mine))continue;
     const matching=explicit(h).filter(x=>beatCounts.get(x)===1&&beats.some(b=>id(b.id)===x&&(array(b.participants).some(mine)||linked.has(x))));
     if(matching[0]!==k)continue;
     const values:unknown[]=[];
     for(const field of ['summary','quote','quote_speaker'])if(clean(h[field])){if(field==='summary'){const n=norm(h[field]);if(seen.has(n))continue;seen.add(n);}values.push(h[field]);}
     if(values.length)scene.additional.push({label:'Highlight',values});
    }
   }
   scenes.push(scene);
  }
  // The native view sorts sessions newest first and places each scene by
  // its own valid same-session transcript line, then recorded order/index.
  const line=(r:Metadata)=>{
   if(historical||typeof r.transcript_reference!=='string')return Number.MAX_SAFE_INTEGER;
   const m=/^(.+?)(?:\.md)?[:#]L(\d+)(?:-L?\d+)?(?:\s*;\s*L\d+(?:-L?\d+)?)*$/i.exec(r.transcript_reference.trim().replace(/^\[\[|\]\]$/g,''));
   const name=campaign+' '+date+' Final Transcript',full='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/Transcript/'+name;
   if(!m||![name,full].includes(m[1]))return Number.MAX_SAFE_INTEGER;return Number(m[2]);
  };
  const order=(r:Metadata)=>typeof r.order==='number'&&Number.isFinite(r.order)?r.order:0;
  scenes.sort((a,b)=>line(a.raw)-line(b.raw)||order(a.raw)-order(b.raw)||a.index-b.index);
  if(scenes.length)sessions.push({date,historical,receiver,scenes});
 }
 return sessions.sort((a,b)=>b.date.localeCompare(a.date));
}
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const plain=(s:string)=>sanitizeHtml(s,{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
export async function renderPCSceneTimeline(sessions:PCSession[],c:EntityPageContext){
 if(!sessions.length)return '';
 let html='<section class="entity-section"><h2>Timeline Summary</h2><div class="character-timeline" data-character-timeline><div class="session-entry-list">';
 for(const [i,s] of sessions.entries()){
  const chapter=(await Promise.all(array(s.receiver?.data.chapter).filter(clean).map(async v=>(await c.value(v)).replace(/^<p>|<\/p>\s*$/g,'')))).join(', ');
  html+='<details class="pc-session-group"'+(i===0?' open':'')+'><summary>'+(s.receiver?c.dateLink(s.receiver,s.date):esc(s.date))+(s.historical?' · Historical record':'')+(chapter?' <span class="pc-timeline-chapter"> · '+chapter+'</span>':'')+' <span class="chapter-count">'+s.scenes.length+' scenes</span></summary><div class="timeline-toolbar"><div class="timeline-actions"><button type="button" data-timeline-expand>Expand all</button><button type="button" data-timeline-collapse>Collapse all</button></div></div><div class="session-entry-list">';
  for(const scene of s.scenes){
   const r=scene.raw,title=plain(await c.value(r.title??'Recorded scene')),type=clean(r.scene_type)?r.scene_type:clean(r.type)?r.type:'';
   html+='<details class="session-entry pc-timeline-scene character-scene scene-'+esc(type.toLowerCase().replace(/[^a-z]/g,''))+'"><summary><span class="scene-heading"><span class="session-entry-title">'+title+'</span>'+(type?'<small>'+esc(type)+'</small>':'')+'</span>'+'</summary><div class="session-entry-inner">'+await c.value(r.summary??r.description);
   if(scene.metadata.length||scene.additional.length){
    html+='<details class="pc-scene-details"><summary>Details</summary>';
    for(const m of scene.metadata)html+='<div><strong>'+esc(m.label)+':</strong> '+await c.value(m.values.length===1?m.values[0]:m.values)+'</div>';
    if(scene.additional.length){html+='<div><strong>Additional Character Activity</strong>';for(const a of scene.additional){html+='<div>'+await c.value(a.values)+'</div>';}html+='</div>';}
    html+='</details>';
   }
   html+='</div></details>';
  }
  html+='</div></details>';
 }
 return html+'</div></div></section>';
}
