import {normalize,ref,result,hasPhrase} from './engine.mjs';
import {shortName} from './reply-layouts.mjs';
const people=['npc','player','faction'], namedPeople=['npc','player'];
const clean=s=>s.replace(/^(?:the|our|a|an) /,'').replace(/ (?:again|so far)$/,'').trim();
const fields=(r,key)=>r.fields?.find(f=>normalize(f.label)===normalize(key))?.value||'';
const active=d=>normalize(d.status)==='active';
const views=(d,re)=>d.views?.filter(v=>re.test(v.heading))||[];
const trim=(s,n=720)=>String(s||'').length>n?String(s).slice(0,n-1)+'…':String(s||'');
const unique=(xs,key)=>[...new Map(xs.map(x=>[key(x),x])).values()];
const dateOf=(e,r)=>r.links?.map(l=>e.docs.get(l.id)).find(d=>d?.kind==='sessionsummary')?.date||/^\d{4}-\d{2}-\d{2}/.exec(fields(r,'Session date / chapter'))?.[0]||null;
export function investigationRoute(q){
 let m;
 if(/^(?:which|what|who|list|show(?: me)?) (?:npcs? |people |contacts? |characters? )?(?:could |can |might |would |will )?help (?:us|the party) (?:with|on) (?:our |the )?(?:current|active|open|ongoing) quests?$/.test(q)||/^(?:who (?:can|could|might) we (?:ask|contact|talk to)|who should we (?:ask|contact|talk to)) (?:about|for|to help with) (?:our |the )?(?:active|current|open) quests?$/.test(q)||/^(?:list|show(?: me)?|who are) (?:the )?(?:contacts|quest contacts|npcs|people) (?:for|involved in|connected to) (?:our |the )?(?:active|current|open) quests?$/.test(q))return {intent:'quest-connections',facet:'active'};
 if((m=/^(?:who (?:can|could|might) (?:help us with|help with)|who should we (?:ask|contact|talk to) (?:about|for)|(?:which|what) (?:npcs|people|characters) (?:are )?(?:involved in|connected to|could help with)|(?:show|list)(?: me)? (?:the )?(?:contacts|npcs|people) (?:for|on)) (.+)$/.exec(q)))return {intent:'quest-connections',facet:'quest',name:clean(m[1]),kinds:['quest']};
 if((m=/^(?:what|which) (?:active |open |current )?quests? (?:is|are|was|were) (.+?) (?:involved in|connected to|helping with|working on)$/.exec(q))||(m=/^(?:what|which) (?:active |open |current )?quests? (?:has|have|did) (.+?) (?:helped with|help with|been involved in|given us|assigned us)$/.exec(q)))return {intent:'quest-connections',facet:/\b(?:active|open|current) quests?\b/.test(q)?'person active':'person',name:clean(m[1]),kinds:namedPeople};
 if((m=/^how (?:has|have|did) (?:our|the party s) (?:relationship|relations|standing|attitude) (?:with|toward|towards) (.+?) (?:changed|change|evolved|evolve|developed|develop)(?: over time)?$/.exec(q))||(m=/^(?:show(?: me)?|what (?:is|was)) (?:the )?(?:relationship history|history of our relationship|changes in our relationship) (?:with|for) (.+)$/.exec(q)))return {intent:'relationship-history',name:clean(m[1]),kinds:people};
 if(/^how (?:has|did) (?:the|that|this) quest (?:progressed|progress|changed|change|developed|develop)(?: over time)?$/.test(q))return {intent:'quest-history',name:'it',kinds:['quest']};
 if((m=/^how (?:has|did) (.+?) (?:progressed|progress|changed|change|developed|develop)(?: over time)?$/.exec(q))&&/\bquest\b/.test(q)|| (m=/^(?:show(?: me)?|what is) (?:the )?(?:quest history|quest progress history|progress history) (?:of|for) (.+)$/.exec(q)))return {intent:'quest-history',name:clean(m[1].replace(/ quest$/,'')),kinds:['quest']};
 // Narrow pronoun grammar prevents the ordinary affiliation parser swallowing "part of".
 if((m=/^(?:what|which) (?:factions|groups|organizations) (?:is|are|was|were) (he|she|they|it) (?:part of|in|affiliated with|a member of)$/.exec(q)))return {intent:'field',field:'affiliations',kinds:namedPeople,name:m[1]};
 if((m=/^(?:what (?:is|s)|what are) (?:his|her|their|its) (?:affiliations|factions|groups|organizations)$/.exec(q)))return {intent:'field',field:'affiliations',kinds:namedPeople,name:q.includes('his')?'him':q.includes('her')?'her':q.includes('their')?'them':'it'};
 if((m=/^(?:what(?: about| are| is)|show(?: me)?) (his|her|their) relationships$/.exec(q)))return {intent:'relationships',name:m[1]};
 if((m=/^what (?:is|was) (his|her|their|its) (?:last known |current )?location$/.exec(q)))return {intent:'where',name:m[1]};
 if((m=/^what did (he|she|they) (?:tell us|say to us)(?: last time)?$/.exec(q)))return {intent:'interaction-history',name:m[1],kinds:namedPeople};
 if((m=/^what (?:did|does) (he|she|they|it) (?:look like|look like again)$/.exec(q)))return {intent:'section',section:'physical-description',kinds:namedPeople,name:m[1]};
 return null;
}
export const investigationIntent=i=>['quest-connections','relationship-history','quest-history','interaction-history'].includes(i);
export function safeInvestigationRoute(e,c,r){
 if(!r||!investigationIntent(r.intent)||!c)return null;
 if(r.intent==='quest-connections'&&r.facet==='active'&&!r.name)return {intent:r.intent,facet:'active'};
 const kinds=r.intent==='relationship-history'?people:r.intent==='quest-history'||r.facet==='quest'?['quest']:namedPeople;
 if(r.intent==='quest-connections'&&!['quest','person','person active'].includes(r.facet))return null;
 if(!/^n-[a-f0-9]{24}$/.test(r.name||'')||e.docs.get(r.name)?.campaign!==c||!kinds.includes(e.docs.get(r.name).kind))return null;
 return {intent:r.intent,...(r.intent==='quest-connections'?{facet:r.facet}:{}),name:r.name,kinds};
}
function cardRecord(title,label,value,source,links=[]){return {title,fields:[{label,value:String(value||'')}],source,links};}
function cardAnswer(title,description,records,refs,extra={}){return result(description,unique(refs,r=>r.id+'|'+r.anchor),'lookup',{cards:{title,ref:refs[0],records,detailStyle:'player-review',intro:description},...extra});}
const tag=(d,k)=>d.fields?.[k]||'';
async function questConnections(e,r,c,d){
 let qs=[...e.docs.values()].filter(q=>q.campaign===c&&q.kind==='quest'&&(r.facet==='quest'?q.id===d.id:r.facet==='person'?true:active(q))).sort((a,b)=>a.title.localeCompare(b.title));
 const total=qs.length;qs=qs.slice(0,12);const records=[],refs=[],matched=new Set();
 // Join each structured involvement row to its exact named actor. Mere mentions
 // and unrelated links must never be interpreted as involvement or support.
 for(const q0 of qs){
  const q=await e.fullDocument(q0);const vv=views(q,/^NPC\s*\/\s*PC Involvement$/i);
  const rows=[];
  for(const v of vv)for(const entry of v.records||[]){
   const name=fields(entry,'NPC / PC'),role=fields(entry,'Role / Action for this Quest');
   if(!name||!role)continue;
   const match=e.naturalChoose(name,c,namedPeople);if(match.error||!['canonical','alias'].includes(match.match)||match.d.kind!=='npc'&&r.facet!=='person'&&r.facet!=='person active')continue;
   if(d&&r.facet.startsWith('person')&&match.d.id!==d.id)continue;
   const source=ref(q,v),actor=match.d;
   rows.push({actor,role:role.split(/\n\s*Details\s*\n/i)[0],source,date:dateOf(e,entry),links:[{id:actor.id,label:actor.title},...(entry.links||[]).filter(l=>e.docs.get(l.id)?.campaign===c)]});
  }
  // The giver is also explicit evidence; never call them a confirmed ally.
  const giver=tag(q,'Quest giver'),g=e.naturalChoose(giver,c,namedPeople);
  if(giver&&!g.error&&['canonical','alias'].includes(g.match)&&(!d||!r.facet.startsWith('person')||g.d.id===d.id)&&!rows.some(x=>x.actor.id===g.d.id)){
   rows.push({actor:g.d,role:'Recorded quest giver.',source:ref(q),date:tag(q,'First assigned'),links:[{id:g.d.id,label:g.d.title}]});
  }
  for(const x of unique(rows,x=>x.actor.id+'|'+x.role)){matched.add(x.actor.id);refs.push(x.source,ref(x.actor));const lead=/\b(?:offer(?:ed|s)|suppl(?:ied|ies)|provid(?:ed|es)|explain(?:ed|s)|describ(?:ed|es)|shar(?:ed|es)|identif(?:ied|ies)|authoriz(?:ed|es)|gave|gives|brought|help(?:ed|s)|assist(?:ed|s)|guid(?:ed|es)|told|revealed|buys time)\b/i.test(x.role);
   records.push(cardRecord(q.title+' — '+shortName(x.actor),(x.date?x.date+' · ':'')+(normalize(tag(q,'Quest giver'))===normalize(x.actor.title)?'Quest giver':lead?'Recorded information or action':'Other recorded involvement'),x.role,x.source,x.links));}
 }
 const extra={...(d?{subjects:[d.id]}:{}),followUp:r};
 const coverage=total>qs.length?' Reviewed the first '+qs.length+' of '+total+' matching quest notes; narrow the question for the rest.':'';
 if(!records.length)return result('No explicit matching quest involvement or quest-giver record was found.'+coverage,d?[ref(d)]:[],'not-found',extra);
 return cardAnswer(d?r.facet==='quest'?'Recorded contacts for '+d.title:'Quest connections for '+d.title:'Recorded contacts for active quests', 'Found '+records.length+' recorded quest involvement entries. These are recorded connections, including quest givers, information sources and other involved people. They are not necessarily allies or willing to help.'+coverage,records,refs,extra);
}
async function relationshipHistory(e,c,d,r){
 const q=await e.fullDocument(d),party=[...e.docs.values()].filter(x=>x.campaign===c&&x.kind==='player'),partyIds=new Set(party.map(x=>x.id)),records=[],refs=[ref(q)];
 const add=(s,date,body,title)=>{if(!body||!date)return;const source=ref(q,s);records.push({date,...cardRecord(date+' — '+title,'Recorded evidence',body,source)});refs.push(source);};
 // Only explicitly authored relationship-change statements, not sentiment inference.
 for(const v of views(q,/^Events and interactions$/i))for(const row of v.records||[]){
  const body=fields(row,'Summary of interaction');
  const match=/\bRelationship changes:\s*([\s\S]*?)(?=\n\s*(?:Other locations|Characters|Related event|Notes|Outcome|Details):|\s*$)/i.exec(body);
  const text=match?.[1]?.trim();
  if(text&&(/\bparty\b/i.test(text)||party.some(p=>new RegExp('\\b'+normalize(p.title).split(' ')[0]+'\\b','i').test(normalize(text)))))add(v,dateOf(e,row),text,row.title);
 }
 // Directional stored party/person edges, never treat a status as reciprocal.
 const edges=(e.index.relationships||[]).filter(x=>x.campaign===c&&x.status&&((x.from===d.id&&partyIds.has(x.to))||(x.to===d.id&&partyIds.has(x.from))));
 const statuses=unique(edges,x=>x.from+'|'+x.to+'|'+x.status+'|'+(x.date||'')).map(x=>{
  const from=e.docs.get(x.from),to=e.docs.get(x.to),source=e.docs.get(x.source);
  if(!from||!to||source?.campaign!==c)return null;
  const sr=ref(source);refs.push(sr);
  return cardRecord(shortName(from)+' → '+shortName(to),x.date||'Recorded status',x.status+(x.description?' — '+x.description:''),sr,[{id:from.id,label:from.title},{id:to.id,label:to.title}]);
 }).filter(Boolean);
 // Faction activity is contextual rather than a verified relationship transition.
 if(!records.length&&q.kind==='faction'){
  for(const v of views(q,/^Significant Faction Activity$/i))for(const row of v.records||[]){
   const body=fields(row,'Development / Outcome');
   if(/\bparty\b/i.test(body)||party.some(p=>normalize(body).includes(normalize(p.title))))add(v,dateOf(e,row),body,'Faction activity (context only)');
  }
 }
 records.sort((a,b)=>a.date.localeCompare(b.date));
 const out=[...statuses,...records],extra={subjects:[d.id],followUp:r};
 if(!out.length)return result('No dated relationship change with '+d.title+' is explicitly documented in the published player records. A lack of evidence does not mean the relationship stayed the same.',refs,'not-found',extra);
 return cardAnswer('Relationship history — '+d.title,'Recorded directional statuses and dated accounts. These do not establish an undocumented change, reciprocal feeling, or a complete status history.',out,refs,extra);
}
async function questHistory(e,d,r){
 const q=await e.fullDocument(d),records=[],refs=[ref(q)];
 for(const v of views(q,/^Significant Quest Activity$/i))for(const row of v.records||[]){
  const outcome=fields(row,'Development / Outcome'),date=dateOf(e,row),activity=fields(row,'Quest Activity');
  if(!date||!outcome)continue;
  const source=ref(q,v);refs.push(source);records.push({date,...cardRecord(date+' — '+(activity||'Recorded update'),'Development / outcome',outcome,source,row.links||[])});
 }
 records.sort((a,b)=>a.date.localeCompare(b.date));
 const extra={subjects:[d.id],followUp:r};
 if(!records.length)return result(d.title+' — current recorded status: '+(d.status||'Not recorded')+'. No dated quest updates were found.',refs,'not-found',extra);
 return cardAnswer('Quest progress history — '+d.title,'Current recorded status: '+(d.status||'Not recorded')+'. '+records.length+' dated updates, in chronological order. Only recorded progress is shown.',records,refs,extra);
}
async function interactionHistory(e,d,r){
 const q=await e.fullDocument(d),rows=[];
 for(const v of views(q,/^Events and interactions$/i))for(const row of v.records||[]){
  const body=fields(row,'Summary of interaction'),date=dateOf(e,row);
  if(body&&date)rows.push({date,body,title:row.title,source:ref(q,v),links:row.links||[]});
 }
 rows.sort((a,b)=>b.date.localeCompare(a.date));
 const extra={subjects:[d.id],followUp:r};
 if(!rows.length)return result('There is no dated interaction account for '+d.title+' in the published note.',[ref(d)],'not-found',extra);
 const latest=rows.filter(x=>x.date===rows[0].date);
 return cardAnswer('Latest recorded interactions — '+d.title,'The wiki records these interactions on '+rows[0].date+'. These are summaries, not verbatim dialogue or proof of everything said.',latest.map(x=>cardRecord(x.title,x.date,x.body,x.source,x.links)),latest.map(x=>x.source),extra);
}
export async function executeInvestigation(e,r,c){
 if(!c)return result('Which campaign did you mean?',[],'ambiguous');
 if(r.intent==='quest-connections'&&r.facet==='active')return questConnections(e,r,c,null);
 const kinds=r.kinds||(r.intent==='relationship-history'?people:r.intent==='quest-history'||r.facet==='quest'?['quest']:namedPeople);
 const a=e.naturalChoose(r.name,c,kinds);
 if(a.error){
  if(a.error.choices?.length)return {...a.error,pending:{slot:'name',route:{intent:r.intent,facet:r.facet,kinds},choices:a.error.choices}};
  if(r.intent==='relationship-history'&&r.name&&normalize(r.name).length>=5&&!/^(?:that|this|the|our) /.test(normalize(r.name))){
   const hit=await e.evidence(r.name,c,null,{maxTerms:4,maxNotes:4});
   const exact=(hit.evidence||[]).filter(x=>x.ref?.campaign===c&&hasPhrase(normalize(x.text),normalize(r.name)));
   if(exact.length)return result('There is no separate published relationship note matching that name. These related mentions are evidence only; they do not establish a change in the party’s relationship.\n\n'+exact.map(x=>x.title+' — '+x.heading+':\n'+trim(x.text.split(/\n+/).filter(line=>hasPhrase(normalize(line),normalize(r.name))).join('\n'),650)).join('\n\n'),exact.map(x=>x.ref),'evidence');
  }
  return result('I could not find a matching published '+kinds.join(' or ')+' note for that subject. Try its exact name or another clue.',[],'not-found');
 }
 const safe=safeInvestigationRoute(e,c,{...r,name:a.d.id});if(!safe)return result('That record is not available in this campaign.',[],'not-found');
 if(r.intent==='quest-connections')return questConnections(e,safe,c,a.d);
 if(r.intent==='relationship-history')return relationshipHistory(e,c,a.d,safe);
 if(r.intent==='interaction-history')return interactionHistory(e,a.d,safe);
 return questHistory(e,a.d,safe);
}
