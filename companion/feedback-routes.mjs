// Typed, evidence-bound routes for relationship between a name, role and place.
// No hard-coded campaign facts, no data outside the approved campaign catalog.
export function parseReviewRoute(q){
 let m;
 m=/^(?:what is|what s|whats|tell me) (?:the )?(last name|surname|family name|full name) (?:of|for) (.+)$/.exec(q)
   || /^(?:what is|what s|whats) (.+?) s (last name|surname|family name|full name)$/.exec(q)?.map((v,i,a)=>i===1?a[2]:i===2?a[1]:v);
 if(m)return {intent:'recorded-name',name:m[2],facet:m[1]==='full name'?'full':'surname'};
 m=/^(?:which|what|list (?:the )?|show (?:me )?(?:the )?)\s*(?:npcs|non player characters|characters|people) (?:are |were )?(?:in|at|from|associated with|did we meet in) (.+)$/.exec(q);
 if(m)return {intent:'location-roster',name:m[1],facet:/\bnpcs\b|non player characters/.test(q)?'npc':'people'};
 m=/^(?:who is|who was|who are|what is the name of|what was the name of|name) (?:the|a|an) ([a-z][a-z -]{1,40}?) (?:in|at) (.+)$/.exec(q);
 if(m&&!/\b(?:last|latest|previous|session|person|guy|man|woman|npc)\b/.test(m[1]))return {intent:'occupation-place',name:m[2],filter:m[1]};
 m=/^(?:what|which) (?:is|was) (?:the )?(?:town|city|village|settlement|place) (?:with|containing|that has|that had) (?:the )?(.+?) (?:bar|tavern|pub|inn)$/.exec(q)
  || /^(?:what|which) (?:town|city|village|settlement|place) (?:has|had|contains) (?:the )?(.+?) (?:bar|tavern|pub|inn)$/.exec(q)
  || /^(?:what|which) (?:town|city|village|settlement|place) (?:is|was) (?:the )?(.+?) in$/.exec(q);
 if(m)return {intent:'venue-parent',name:m[1],filter:'tavern'};
 if(/\b(?:last|latest|most recent|previous) session\b/.test(q)&&/\b(?:outstanding threads|unresolved threads|unanswered questions|loose ends|open threads|unresolved mysteries|unfinished business)\b/.test(q))return {intent:'session',facet:'loose-ends',date:null};
 return null;
}
const norm=s=>String(s??'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const phrase=(s,n)=>(' '+norm(s)+' ').includes(' '+norm(n)+' ');
const ref=(d,s)=>({id:d.id,title:d.title,campaign:d.campaign,anchor:s?.anchor??null,heading:s?.heading??null});
const result=(text,refs=[],kind='lookup')=>({text,refs,kind});
const section=(d,pattern)=>d.sections.find(s=>pattern.test(s.heading));
const linksFor=(view)=>view.records.flatMap(r=>r.links||[]);
const visible=(engine,link,campaign,kinds)=>{const d=engine.docs.get(link?.id);return d?.campaign===campaign&&kinds.includes(d.kind)?d:null};
const variants=(engine,d)=>[d.title,...(d.aliases||[]),...(engine.curatedAliases.get(d.id)||[])].map(norm);
function roleMatches(d,role){const terms=[d.title,...(d.aliases||[]),...Object.entries(d.fields||{}).filter(([k])=>/^(class|titles?|role|occupation|profession)$/.test(norm(k))).map(([,v])=>v)];return terms.some(x=>phrase(x,role)||phrase(x,role.replace(/s$/,'')))}
const unique=arr=>[...new Map(arr.map(x=>[x.id,x])).values()];
function participants(engine,loc,campaign){
 const views=(loc.views||[]).filter(v=>/events & interactions|encounters & events/i.test(v.heading));
 const confirmed=[],mentioned=[];
 for(const v of views)for(const row of v.records||[]){
  const people=(row.fields||[]).flatMap(x=>{const val=String(x.value||'');if(/^participants?$/i.test(x.label))return val.split(/[,\n]/);const m=/(?:^|\n)Participants:\s*\n+([^\n]+(?:\n(?!\s*(?:Outcome|Details|Related event|Relationship changes|Other locations|Characters):?\s*$)[•\-].*)*)/i.exec(val);return m?m[1].split(/[,\n]/):[]}).map(s=>norm(s.replace(/^[•\-\s]+/,''))).filter(Boolean);
  for(const link of row.links||[]){const doc=visible(engine,link,campaign,['npc','player']);if(!doc)continue;
    if(people.some(p=>variants(engine,doc).includes(p)||norm(link.label)===p))confirmed.push(doc);else mentioned.push(doc);}
 }
 return {confirmed:unique(confirmed),mentioned:unique(mentioned).filter(d=>!confirmed.some(x=>x.id===d.id))};
}
function strongest(engine,name,campaign,kinds){
 const m=engine.naturalChoose(name,campaign,kinds);if(m.error)return m;
 // Partial titles must be unique; the engine's exact/fuzzy resolver already checks ambiguity.
 return m;
}
export async function executeReviewRoute(engine,route,campaign){
 if(route.intent==='recorded-name'){
  const m=strongest(engine,route.name,campaign,['npc','player']);if(m.error)return m.error;
  const raw=m.d.title;
  if(route.facet==='full')return result('Recorded character name: '+raw+'.',[ref(m.d)]);
  const parts=raw.trim().split(/\s+/),alias=norm(route.name);
  if(parts.length>1&&norm(parts[0])===alias&&variants(engine,m.d).includes(alias)&&m.d.kind==='player')return result(raw+' — last name: '+parts.slice(1).join(' ')+'.',[ref(m.d)]);
  return result('Recorded character name: '+raw+'. A separate surname is not explicitly recorded in this note.',[ref(m.d)]);
 }
 if(route.intent==='location-roster'||route.intent==='occupation-place'){
  const m=strongest(engine,route.name,campaign,['location']);if(m.error)return m.error;
  const loc=await engine.fullDocument(m.d),record=participants(engine,loc,campaign),activity=section(loc,/Events & Interactions|Encounters & Events/i);
  if(route.intent==='location-roster'){
   const kinds=route.facet==='npc'?['npc']:['npc','player'];
   const confirmed=record.confirmed.filter(d=>kinds.includes(d.kind)),mentioned=record.mentioned.filter(d=>kinds.includes(d.kind));
   if(!confirmed.length&&!mentioned.length)return result('No named '+(route.facet==='npc'?'NPCs':'people')+' are recorded in the published encounter records for '+loc.title+'.',[ref(loc,activity)],'not-found');
   return result(loc.title+' — recorded encounter participants (not a current resident list):\n'+(confirmed.length?confirmed.map(d=>'• '+d.title).join('\n'):'None explicitly named.')+(mentioned.length?'\n\nOther people mentioned in these records (presence not confirmed):\n'+mentioned.map(d=>'• '+d.title).join('\n'):''),[ref(loc,activity),...confirmed.slice(0,8).map(d=>ref(d)),...mentioned.slice(0,4).map(d=>ref(d))]);
  }
  const candidates=[...engine.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='npc'&&roleMatches(d,route.filter));
  if(candidates.length>10)return result('Several published NPCs match that role. Please give me a more specific name or place.',[ref(loc)],'ambiguous');
  const verified=[];
  for(const d of candidates){
   const full=await engine.fullDocument(d),relevant=(full.views||[]).filter(v=>/^(?:current overview|general overview|infobox|current status)$/i.test(v.heading));
   const direct=relevant.find(v=>linksFor(v).some(x=>x.id===loc.id));
   if(direct||record.confirmed.some(x=>x.id===d.id))verified.push({d,full,source:direct?section(full,new RegExp('^'+direct.heading+'$','i')):null});
  }
  if(verified.length===1){let {d,full,source}=verified[0];return result(d.title+' — recorded '+route.filter+' in '+loc.title+'.'+(d.summary?' '+d.summary:''),[ref(d,source),ref(loc,activity)]);}
  if(verified.length>1)return result('Several '+route.filter+' matches are recorded in '+loc.title+':\n'+verified.map(x=>'• '+x.d.title).join('\n')+'\nWhich one did you mean?',verified.map(x=>ref(x.d,x.source)),'ambiguous');
  return result('No published NPC with that recorded role could be confirmed in '+loc.title+'.',[ref(loc)],'not-found');
 }
 if(route.intent==='venue-parent'){
  const m=strongest(engine,route.name,campaign,['location']);if(m.error)return m.error;
  const venue=await engine.fullDocument(m.d),summary=venue.sections.filter(s=>/infobox|overview/i.test(s.heading)).map(s=>s.text).join(' ');
  if(!/\b(tavern|inn|bar|pub|public house)\b/i.test(summary))return result('I found '+venue.title+', but the published profile does not confirm it is a tavern or inn.',[ref(venue)],'not-found');
  return engine.whereAnswer(m.d.id,campaign);
 }
 return null;
}
