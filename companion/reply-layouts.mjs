/* Presentation-only transforms and narrow, reusable language routes.
   Every name is resolved later by the existing campaign-scoped engine. */
const norm=s=>String(s||'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function improvedRoute(q){
 q=norm(q);
 let m=/^(?:what are|what is) (.+?) s (?:current |recorded )?relationships$/.exec(q);
 if(m)return {intent:'relationships',name:m[1]};
 m=/^(?:show(?: me)?|list|display|who are) (?:the )?(?:all |known )?members of (.+)$/.exec(q);
 if(m)return {intent:'members',name:m[1]};
 m=/^(?:show(?: me)?|display|list|pull up) (?:the )?(?:player|character|pc) timeline (?:for|of) (.+)$/.exec(q);
 if(m)return {intent:'profile-view',name:m[1],facet:'timeline'};
 if(/^(?:what are (?:the )?names of (?:the )?factions|what are (?:the )?factions|list (?:all |the )?factions)$/.test(q))return {intent:'kind-list',kind:'faction'};
 return null;
}
export function shortName(doc){
 if(doc?.kind!=='player')return doc?.title||'';
 return (doc.aliases||[]).find(a=>/^[\p{L}][\p{L}'’-]{2,22}$/u.test(a)&&norm(doc.title).startsWith(norm(a)+' '))||doc.title;
}
export function withoutAlias(text){
 return String(text||'').replace(/^(?:Interpreting [“"][^”"\n]+[”"] as [^\n]+ \(recorded or campaign alias\)\.\r?\n)+/,'');
}
const clean=s=>String(s||'').trim();
const regexEscape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const kindLabels={npc:'NPC',player:'Player',location:'Location',event:'Event',quest:'Quest',item:'Item',faction:'Faction',chapter:'Chapter',sessionsummary:'Session'};
export const kindLabel=d=>kindLabels[d?.kind]||'Wiki note';
export function clarificationDetail(d){
 const summary=clean(d?.summary).replace(/\s+/g,' ');
 return summary?summary.slice(0,180)+(summary.length>180?'…':''):d?.status?'Recorded status: '+d.status:'Published '+kindLabel(d).toLowerCase();
}
const stripHeading=(s,pat)=>s.replace(pat,'').trim();
export function directLayout(a,e,c){
 if(!a||a.restricted||a.cards||a.profile||a.images?.length||a.page||!e||!c)return null;
 const text=withoutAlias(a.text),route=a.followUp||{},docs=(a.refs||[]).map(r=>e.docs.get(r.id)).filter(d=>d?.campaign===c);
 const d=e.docs.get(route.name)||docs[0],name=shortName(d);
 if(a.layout&&a.layout.body){return a.layout;}
 if(route.intent==='relationships'&&route.target&&a.kind==='not-found'){
  const b=e.docs.get(route.target);if(!d||!b)return null;
  return {title:name+' → '+shortName(b),body:'**Relationship status: Not recorded**\n\n'+text,kind:d.kind,compact:false};
 }
 if(a.kind==='search-results'&&a.evidence?.length){
   const rows=a.evidence.filter(h=>e.docs.get(h.ref?.id)?.campaign===c).slice(0,5);
   if(rows.length){const body=rows.map(h=>{const x=e.docs.get(h.ref.id),t=clean(h.text).replace(/\s+/g,' ');return '**'+shortName(x)+'** · '+kindLabel(x)+'\n'+t.slice(0,180)+(t.length>180?'…':'');}).join('\n\n');return {title:'Search results · '+c,body:body+'\n\nMatching published excerpts; not a confirmed answer.',noPrimary:true,kind:'campaignhub'};}
 }
 if(a.kind!=='lookup')return null;
 if(route.intent==='section'&&route.section==='objectives'&&d?.kind==='quest'){
  const lines=text.split('\n'),todo=[],done=[],other=[];
  for(const line of lines.slice(1)){const m=/^\s*([☐☑☒✅]|\[[ xX]\])\s*(.*)$/.exec(line);if(m)(['☐','[ ]'].includes(m[1])?todo:done).push(line);else if(line.trim()&&!/^Recorded status:/.test(line))other.push(line);}
  if(todo.length||done.length){
   const body=[(d.status||'Status not recorded')+' · '+todo.length+' remaining'+(done.length?' · '+done.length+' completed':''),todo.length?'**Remaining objectives**\n'+todo.join('\n'):'',done.length?'**Completed objectives**\n'+done.join('\n'):'Completed: none recorded on this checklist.',other.length?'**Recorded progress**\n'+other.join('\n'):''].filter(Boolean).join('\n\n');
   return {title:d.title,body,kind:'quest'};
  }
 }
 if(route.intent==='section'&&route.section==='abilities'&&d?.kind==='item'){
  const t=text.split('\n').slice(1).join('\n').replace(/\n\nProperties\n/,'\n\n**Properties**\n');
  return {title:d.title,body:[d.fields?.['Item type'],d.status].filter(Boolean).join(' · ')+'\n\n**Abilities**\n'+t+(d.fields?.['Stored holder']?'\n\n**Recorded holder:** '+d.fields['Stored holder']:''),kind:'item'};
 }
 if(route.intent==='where'&&d?.kind==='location'){
  return {title:d.title,body:stripHeading(text,new RegExp('^'+regexEscape(d.title)+'\\s*')).replace(/^Recorded location:/,'**Location:**'),kind:'location',compact:true};
 }
 if(/^\d{4}-\d{2}-\d{2}\s*[—-]\s*recorded present:/i.test(text)){
  const m=/^(\d{4}-\d{2}-\d{2})\s*[—-]\s*recorded present:\s*(.+)$/i.exec(text);
  if(m)return {title:c+' · '+m[1],body:'**Recorded present ('+m[2].split(/,\s*/).length+')**\n'+m[2].replace(/,\s*/g,' · '),kind:'sessionsummary',compact:true};
 }
 if(/^.+?\s+[—-]\s+recorded encounter participants \(not a current resident list\):/i.test(text)){
  const t=text.replace(/^.*?\n/,'').replace(/Other people mentioned in these records \(presence not confirmed\):/,'**Mentioned, not confirmed present**');
  return {title:(d?.title||text.split(' — ')[0])+' · Recorded encounters',body:c+'\n\n**Recorded participants**\n'+t+'\n\nThese are encounter records, not a current resident list.',kind:'location'};
 }
 // Compact only strictly structured factual rows. Never compress paragraphs or
 // discard unknown/fuzzy-match text from a multi-part answer.
 const rows=text.split(/\n+/).filter(Boolean).map(l=>/^(.+?)\s+[—-]\s+([^:]{1,35}):\s*(.{1,110})$/.exec(l));
 if(rows.length>=2&&rows.length<=8&&rows.every(Boolean)&&!text.startsWith('Interpreting')){
  const groups=new Map();
  for(const m of rows){const doc=docs.find(x=>norm(x.title)===norm(m[1]));if(!doc)return null;const label=shortName(doc);if(!groups.has(label))groups.set(label,[]);groups.get(label).push([m[2],m[3]]);}
  const body=[...groups].map(([label,fields])=>label+' · '+fields.map(([k,v])=>k+': '+v).join(' · ')).join('\n');
  return {title:groups.size===1?[...groups.keys()][0]:'Character details',body:groups.size===1?[...groups.values()][0].map(([k,v])=>k+': '+v).join(' · '):body,kind:docs[0]?.kind,compact:true};
 }
 return null;
}
