import {investigationIntent,safeInvestigationRoute} from './investigations.mjs';
// Deterministic presentation only: source text, structured records and approved
// assets stay unchanged in the answer model. No generated facts or raw user
// question text are retained in the paging context.
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
export function splitReadable(value,cap=760){
 const src=String(value??'').trim(),out=[];let rest=src;
 while(rest.length>cap){
  let at=rest.lastIndexOf('\n\n',cap);if(at<cap*.25)at=rest.lastIndexOf('\n',cap);
  if(at<cap*.25&&segmenter){const sentences=[...segmenter.segment(rest.slice(0,cap+80))];let end=0;for(const s of sentences){const n=s.index+s.segment.length;if(n<=cap&&/[.!?][”"')\]]?\s*$/.test(s.segment))end=n;}if(end>=cap*.25)at=end;}
  if(at<cap*.25)at=rest.lastIndexOf(' ',cap);if(at<1)at=cap;
  out.push(rest.slice(0,at).trim());rest=rest.slice(at).trim();
 }
 if(rest)out.push(rest);return out;
}
const canonical=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function cleanValue(value,title){
 let text=String(value??'').replace(/\r\n?/g,'\n');
 // The scene identifier is a machine field prefix, not narrative. Keep the
 // scene title and its source text, dropping only an identical heading.
 text=text.replace(/(^|\n)Scene [a-z0-9_-]+:\s*([^\n:]+):\s*(?=\n)/gi,(all,pre,heading)=>canonical(heading)===canonical(title)?pre:pre+heading+':');
 const prefix=String(title||'').trim();
 if(prefix&&text.startsWith(prefix+'. '))text=text.slice(prefix.length+2);
 if(prefix&&text.startsWith(prefix+':'))text=text.slice(prefix.length+1).trimStart();
 return text.trim();
}
export function displayField(row,field){
 let label=String(field.label||'Details').trim();const scene=/^Scene [a-z0-9_-]+:\s*(.+)$/i.exec(label);if(scene){const human=scene[1],baseTitle=String(row.title||'').replace(/ · part \d+\/\d+$/,'');label=canonical(human.replace(/ \(continued\)$/,''))===canonical(baseTitle)?'Scene details'+(human.endsWith('(continued)')?' (continued)':''):human;}if(/^Scene [a-z0-9_-]+(?: \(continued\))?$/i.test(label))label='Scene details'+(label.endsWith('(continued)')?' (continued)':'');let value=cleanValue(field.value,row.title);
 if(canonical(label)===canonical(row.title))return value;
 return (value?'**'+label.replace(/[*_]/g,'')+':**'+(value.includes('\n')?'\n':' ')+value:'');
}
// Count Markdown escaping before allocating text. Link insertion has a separate
// allowance and is optional when the page is crowded.
export const escapedLength=s=>String(s||'').replace(/[\\\[\]`]/g,'\\$&').length;
const PAGE_BUDGET=1900;
export function recordText(row,{prose=false}={}){
 const fields=row.fields||[];
 return fields.map(f=>prose&&fields.length===1&&/^Journal(?: \(continued\))?$/i.test(f.label)?cleanValue(f.value,row.title):displayField(row,f)).filter(Boolean).join(prose?'\n\n':'\n');
}
const rowCost=r=>escapedLength(r.title)+escapedLength(recordText(r,{prose:true}))+24;
export function cardUnits(records,max=PAGE_BUDGET){
 const out=[];
 for(const [ordinal,r] of (records||[]).entries()){
  const chunks=[];let current=[];
  const unit=fields=>({...r,ordinal:ordinal+1,fields});
  const flush=()=>{if(current.length){chunks.push(current);current=[];}};
  for(const f of r.fields||[]){
   const value=cleanValue(f.value,r.title),label=String(f.label||'Details').trim().slice(0,180);
   if(!value)continue;
   // Preserve a whole field whenever it fits a page. Split only at genuine
   // page boundaries, not at the old 480-character Discord field threshold.
   let parts=[value];if(rowCost(unit([{label,value}]))>max){
    let cap=Math.max(100,max-escapedLength(r.title)-escapedLength(label)-100);
    do {parts=splitReadable(value,cap);if(parts.every(v=>rowCost(unit([{label,value:v}]))<=max))break;cap=Math.floor(cap*.75);}while(cap>=20);
   }
   for(const [i,v] of parts.entries()){
    const part={label,value:v,continued:i>0};
    if(current.length&&rowCost(unit([...current,part]))>max)flush();
    current.push(part);
   }
  }
  flush();if(!chunks.length)chunks.push([]);
  chunks.forEach((fields,i)=>out.push({...r,ordinal:ordinal+1,continued:i>0,fields,links:r.links||[]}));
 }
 return out;
}
export function cardPages(records,max=PAGE_BUDGET,maxRows=5){
 const out=[];let group=[],cost=0;
 for(const r of cardUnits(records,max)){
  const n=rowCost(r);
  if(group.length&&(cost+n>max||group.length>=maxRows||group.at(-1).ordinal===r.ordinal)){out.push(group);group=[];cost=0;}
  group.push(r);cost+=n;
 }
 if(group.length)out.push(group);return out;
}
export function presentationPlan(answer){
 if(answer.restricted||answer.kind!=='lookup'||answer.page)return null;
 if(answer.layout?.body?.length<=2200&&!answer.cards&&!answer.images?.length)return null;
 if(answer.images?.length)return {kind:'gallery',pages:answer.images.filter(x=>/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(x.asset)).map(i=>[i])};
 if(answer.cards?.records?.length)return {kind:'cards',pages:cardPages(answer.cards.records),rows:answer.cards.records.length};
 const source=typeof answer.presentationProse==='string'?answer.presentationProse:answer.text;
 if(!answer.profile&&source?.length>1100&&answer.followUp?.intent!=='query-plan')return {kind:'prose',pages:splitReadable(source,1050)};
 return null;
}
const id=/^n-[a-f0-9]{24}$/;
const allowed=new Set(['images','session','profile-view','journal','quest-cards','briefing','handoff','reward-review','item-holders','acquired','catchup','compare-sessions','last-contact','visit','graph','map','field','section','describe','status','holder','where','inventory','members','relationships','identity-aliases','location-people']);
export function safePresentationRoute(engine,campaign,route){
 if(investigationIntent(route?.intent))return safeInvestigationRoute(engine,campaign,route);
 if(!route||!allowed.has(route.intent))return null;
 const safe=engine.contextRoute(route);
 if(!safe||safe.intent!==route.intent)return null;
 for(const slot of ['name','target']){
  if(route[slot]&&(!id.test(safe[slot]||'')||engine.docs.get(safe[slot])?.campaign!==campaign))return null;
 }
 if(['images','profile-view','journal','last-contact','visit','graph','map','field','section','describe','status','holder','where','inventory','members','relationships','identity-aliases','location-people'].includes(safe.intent)&&!safe.name)return null;
 return safe;
}
export function presentationRoute(engine,campaign,answer,command,opts){
 if(answer.images?.length){const doc=answer.images[0].ref?.id;return safePresentationRoute(engine,campaign,{intent:'images',name:doc})}
 if(command==='recap'&&answer.refs?.[0]){const d=engine.docs.get(answer.refs[0].id);if(d?.campaign===campaign&&d.kind==='sessionsummary')return safePresentationRoute(engine,campaign,{intent:'session',facet:'recap',date:d.date})}
 if(answer.followUp){const safe=safePresentationRoute(engine,campaign,answer.followUp);if(safe)return safe}
 let route=engine.naturalRoute(String(opts.question||opts.name||''),campaign).route;
 if(route){route={...route};for(const key of ['name','target'])if(route[key]&&!id.test(route[key])){const a=engine.naturalChoose(route[key],campaign,engine.routeKinds(route,key));if(a.error)return null;route[key]=a.d.id;}return safePresentationRoute(engine,campaign,route)}
 return null;
}
export const validPresentationContext=p=>!!p&&/^[a-f0-9]{32}$/.test(p.nonce||'')&&Number.isInteger(p.index)&&p.index>=0&&Number.isInteger(p.total)&&p.total>=2&&p.total<=1000&&p.index<p.total&&['gallery','cards','prose'].includes(p.kind)&&!!p.route;
export function pageInfo(answer,context,campaign){answer.presentationPage={kind:context.kind,index:context.index,total:context.total,nonce:context.nonce,campaign};return answer}
