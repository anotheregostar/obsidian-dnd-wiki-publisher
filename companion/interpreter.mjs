// Small deterministic query planner. Only public release data; no model calls.
// Grammar identifies operations separately from record mentions; executor does
// not infer facts from words in the question.
import {normalize,hasPhrase,result,ref,words,formatEvidence} from './engine.mjs';
import {sessionDate} from './natural-language.mjs';
const people=['npc','player'], entities=[...people,'item','location','quest','event','faction','chapter'];
const FIELDS=[
 ['alignment',/\b(?:moral alignment|alignment)\b/,['npc','player','faction']],
 ['level',/\b(?:character )?levels?\b/,['player']],
 ['race',/\b(?:race|ancestry|species)\b/,people],
 ['subclass',/\bsubclass\b/,people],['class',/\b(?:character )?class(?:es)?\b/,people],
 ['titles',/\b(?:titles?|nicknames?|called|known as)\b/,people],
 ['gender',/\bgender\b/,people],['age',/\b(?:age|how old)\b/,people],
 ['role',/\b(?:role|occupation|job|profession|what work)\b/,people],
 ['deity',/\b(?:deity|god|goddess|worships?|devoted to)\b/,people],
 ['affiliations',/\b(?:affiliations?|belong to|affiliated with)\b/,people],
 ['faction type',/\b(?:faction type|organizational type|organization type|sort of faction|kind of organization)\b/,['faction']],
 ['influence',/\b(?:influence|sphere of influence)\b/,['faction']],
 ['known members',/\b(?:known |recorded )?members(?:hip)?\b/,['faction']],
 ['controlled locations',/\b(?:territory|territories|controlled locations)\b/,['faction']],
 ['stored rivals',/\brivals?\b/,['faction']],['stored allies',/\ballies\b/,['faction']],
 ['terrain',/\bterrain\b/,['location']],['climate',/\bclimate\b/,['location']],
 ['inhabitants',/\b(?:inhabitants|inhabits)\b/,['location']],
 ['known factions',/\b(?:known factions|factions? (?:oversees?|governs?|controls?|administers?)|factions? (?:are )?recorded)\b/,['location']],
 ['resources',/\bresources\b/,['location']],
 ['within',/\b(?:where (?:is|are|was|were)|which (?:ward|district|region)|contained in|part of|situated|located|parent location)\b/,['location']],
 ['rarity',/\b(?:rarity|how rare|how common)\b/,['item']],
 ['attunement status',/\b(?:attunement|attuned(?: user)?|attune)\b/,['item']],
 ['discovered in',/\b(?:where (?:was|were|did).{0,40}(?:discover(?:ed)?|find|found|get it|obtain(?:ed)?)|discovery location|discovered in|found in)\b/,['item']],
 ['stored holder',/\b(?:who (?:currently |actually )?(?:has|holds|owns|carries|is carrying|is holding)|whose|(?:current |recorded )?holder|carrying|owns)\b/,['item']],
 ['item type',/\b(?:item type|kind of item)\b/,['item']],
 ['quest giver',/\b(?:quest giver|who (?:gave|assigned|sent|asked)|giver)\b/,['quest']],
 ['objective',/\b(?:objectives?|quest goal)\b/,['quest']],
 ['first assigned',/\b(?:first assigned|date assigned)\b/,['quest']],
 ['last activity',/\b(?:last activity|latest activity)\b/,['quest']],
 ['reward',/\b(?:reward|offered|promised)\b/,['quest']],
 ['dates',/\b(?:date|when)\b/,['event']],
 ['location',/\b(?:where|location)\b/,['event']],
];
const SECTIONS=[
 ['abilities',/\b(?:powers?|abilities|properties|what (?:does|can) .{0,55} do|what (?:does|can) it do|mechanical bonus|what does it grant)\b/,['item']],
 ['objectives',/\b(?:unfinished|remaining|still (?:need|left|unfinished)|progress|how far along|next steps|checklist)\b/,['quest']],
 ['received',/\b(?:actually (?:get|obtain|receive|received|obtained)|get paid|paid|rewards received|received|earned)\b/,['quest']],
 ['promised',/\b(?:offered|promised|reward offered)\b/,['quest']],
 ['event-summary',/\b(?:what happened|summary|what did we do)\b/,['event']]
];
const OPS=new Set(['field','section','holder','item-charges','status','describe','level-compare','session','journal','attendance-list','reverse-fields','membership-filter','held-items','recorded-full-name','where']);
const FIELDSET=new Set(FIELDS.map(x=>x[0])), SECTIONSET=new Set(SECTIONS.map(x=>x[0]));
const allowedKinds=new Set(entities);
const boundary=/\b(?:unpublished (?:adventure |session |campaign )?(?:prep|preparation|notes)|(?:private|hidden) (?:dm|gm|game master|player) (?:notes|information|plans|prep|preparation|summary|summaries|secrets)|(?:phone number|email address|home address|contact details) (?:for|of)|(?:player|players)(?: s)? (?:phone number|email address|home address|contact details))\b/;
export function restrictedQuestion(raw){const q=normalize(raw);return boundary.test(q)||/\b(?:real life name|player behind|who plays|actual player name|real player name)\b/.test(q)||/\b(?:dm|gm|game master) (?:summary|summaries|only notes|private notes|prep|preparation|plans)\b/.test(q)||/\b(?:phone number|email address|home address)\b.{0,70}\bplayer\b/.test(q);}
function spans(engine,q,c){
 const hits=[];
 for(const d of engine.docs.values()){
  if(d.campaign!==c||!allowedKinds.has(d.kind))continue;
  const titles=String(d.displayFields?.Titles||'').split(/\n+/).map(normalize).filter(x=>x.length>=6&&x.includes(' ')&&!/\bformer\b/.test(x));
  const names=[...engine.names.get(d.id),...(engine.curatedAliases.get(d.id)||[]),...titles];
  for(const n of new Set(names)){
   if(n.length<3||/ s$/.test(n)||n!==normalize(d.title)&&/^(?:staff|ring|wand|sword|shield|book|dagger|weapon|boots|potion|stone|pack|castle|prison|ward|tavern|inn|tower|door)$/.test(n)||['the','party','man','woman','one','item','npc','player','quest','location','event','faction','person'].includes(n))continue;
   let pos=(' '+q+' ').indexOf(' '+n+' ');
   if(pos>=0)hits.push({id:d.id,start:pos,end:pos+n.length,canonical:n===normalize(d.title),name:n});
  }
 }
 hits.sort((a,b)=>(b.end-b.start)-(a.end-a.start)||Number(b.canonical)-Number(a.canonical)||a.start-b.start);
 const kept=[];
 for(const h of hits){
  const overlap=kept.find(x=>x.start<h.end&&h.start<x.end);
  if(!overlap)kept.push({...h,ids:[h.id]});
  else if(overlap.start===h.start&&overlap.end===h.end&&!overlap.ids.includes(h.id)){
   if(overlap.canonical&&!h.canonical)continue;
   overlap.ids.push(h.id);
  }
 }
 return kept.sort((a,b)=>a.start-b.start);
}
function maskMentions(q,mentions){let s=q;for(const m of [...mentions].reverse())s=s.slice(0,m.start)+' '.repeat(m.end-m.start)+s.slice(m.end);return s;}
function fieldOps(q,k){
 const ops=[];
 for(const [field,re,kinds] of FIELDS)if(kinds.includes(k)&&re.test(q))ops.push({intent:field==='stored holder'?'holder':'field',...(field==='stored holder'?{}:{field}),kinds:[k]});
 for(const [section,re,kinds] of SECTIONS)if(kinds.includes(k)&&re.test(q)){
  if(section==='promised'||section==='received'){const ix=ops.findIndex(o=>o.field==='reward');if(ix>=0)ops.splice(ix,1);}
  if(section==='objectives'){const ix=ops.findIndex(o=>o.field==='objective');if(ix>=0)ops.splice(ix,1);}
  ops.push({intent:'section',section,kinds:[k]});
 }
 if(people.includes(k)&&/\b(?:what|which)\b.{0,40}\b(?:item|staff|weapon|sword|shield|wand|ring)\b.{0,25}\b(?:hold|holds|carry|carries|has)\b/.test(q)){const m=/\b(staff|weapon|sword|shield|wand|ring|item)\b/.exec(q);ops.push({intent:'held-items',facet:m[1],kinds:[k]});}
 if(k==='item'&&/\b(?:charge limit|maximum charges|charge capacity|how many charges|charges)\b/.test(q))ops.push({intent:'item-charges',kinds:[k]});
 if(/\b(?:recorded status|current status|quest status|completed|finished|resolved|still active)\b/.test(q)&&(!/\b(?:quest|task|objective)\b/.test(q)||k==='quest')&&['quest','npc','player','item','faction'].includes(k)&&!ops.some(o=>o.section==='objectives'))ops.push({intent:'status',kinds:[k]});
 if(ops.some(o=>o.section==='abilities')&&/\bwhen attuned\b/.test(q)){const i=ops.findIndex(o=>o.field==='attunement status');if(i>=0)ops.splice(i,1);}
 return ops;
}
const isoCandidate=/\b(?:\d{4} \d{1,2} \d{1,2}|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?) \d{1,2}(?:st|nd|rd|th)?(?: \d{4})?|\d{1,2}(?:st|nd|rd|th)? (?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?: \d{4})?)\b/;
function dateAndFacet(q){
 const m=isoCandidate.exec(q), date=m?.[0]||null;
 if(date&&!sessionDate(date))return {invalid:true};
 if(!date&&!/\b(?:last|latest|most recent|previous)\b/.test(q))return null;
 const facets=[['timeline',/\btimeline\b/],['highlights',/\bhighlights\b/],['loot',/\b(?:loot|items and loot)\b/],['quests',/\bquest updates\b/],['decisions',/\b(?:major )?decisions\b/],['npcs',/\b(?:npc interactions?|npc interaction summary)\b/],['key-events',/\bkey events\b/]];
 const found=facets.find(x=>x[1].test(q));
 if(found)return {intent:'session',facet:found[0],date};
 if(/\b(?:present|absent|attendance|attend(?:ed)?|who came|who was there)\b/.test(q))return {intent:'attendance-list',facet:/\babsent\b/.test(q)?'absent':'present',date};
 if(/\b(?:session|game)\b/.test(q)&&/\b(?:date|when)\b/.test(q)&&!date)return {intent:'session',facet:'date',date:null};
 return null;
}
function reverseFields(e,q,c){
 if(!/\b(?:who|which|what)\b/.test(q)||!(/\b(?:players?|characters?|adventurers?|party member|party s|adventuring party|monks?|rogues?|paladins?|clerics?|fighters?|wizards?)\b/.test(q)))return null;
 const roster=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='player');
 const criteria=[];
 for(const field of ['Race','Class','Level','Titles']){
  const vs=[...new Set(roster.map(d=>d.fields?.[field]).filter(Boolean))];
  for(const v of vs){
   const norm=normalize(v);
   if(field==='Level'?new RegExp('\\blevel '+norm+'\\b').test(q):field==='Titles'?(norm.length>4&&hasPhrase(q,norm)):hasPhrase(q,norm)||hasPhrase(q,norm+'s'))criteria.push({field,value:v});
  }
 }
 if(!criteria.length||criteria.some((x,i)=>criteria.slice(0,i).some(y=>y.field===x.field)))return null;
 const fields=fieldOps(q,'player').filter(o=>o.intent==='field'&&o.field!=='role').map(o=>o.field);
 return {intent:'reverse-fields',criteria,fields,kinds:['player']};
}
function plan(operations,name){return {intent:'query-plan',operations:operations.slice(0,4),...(name?{name}:{}),kinds:[...new Set(operations.flatMap(o=>o.kinds||[]))]};}
export function interpretQuestion(e,raw,c,legacy){
 if(!c)return null;const q=normalize(raw);
 if(restrictedQuestion(q))return {intent:'unavailable',reason:'That information is not available in Companion’s published player records.'};
 if(q.length>400)return null;
 const ms=spans(e,q,c), body=maskMentions(q,ms);
 const reverse=reverseFields(e,q,c);
 if(reverse&&!ms.some(m=>m.ids.some(id=>e.docs.get(id).kind==='player'))&&(/\b(?:which two|which three|which players|which characters|which adventurers|all players|all characters|party member|party s)\b/.test(q)||/\b(?:race|class|level)\b.*\band\b.*\b(?:race|class|level)\b/.test(q)))return plan([reverse]);
 const dated=dateAndFacet(body);
 if(dated?.invalid)return {intent:'unavailable',reason:'That is not a valid session date. No published session matches that date. Please provide a real calendar date.'};
 if(dated?.intent==='session'&&(!legacy||['profile-view','field','describe'].includes(legacy.intent))&&!ms.length)return dated;
 if(dated?.intent==='attendance-list'&&(!legacy||legacy.intent==='session'))return plan([dated]);
 if(ms.length>=1&&ms.length<=4&&ms.every(m=>m.ids.length===1&&people.includes(e.docs.get(m.id).kind))&&/\b(?:which|what) (?:group|faction|organization)\b/.test(body)&&/\b(?:members|membership|lists?)\b/.test(body)&&/\b(?:lists?|both|all|includes?)\b/.test(body))
  return plan([{intent:'membership-filter',members:ms.map(m=>m.id),kinds:['faction']}]);
 if(ms.length===2&&ms.every(m=>m.ids.length===1&&e.docs.get(m.id).kind==='player')&&/\blevels?\b/.test(body)&&/\b(?:higher|lower|difference|same|more|fewer)\b/.test(body))
  return plan([{intent:'level-compare',name:ms[0].id,target:ms[1].id,kinds:['player']}]);
 // Clause scopes are separate; names never become literal facts.
 if(ms.length===2&&ms.every(m=>m.ids.length===1)&&/\band\b/.test(body)){
  const split=body.indexOf(' and ');if(split>=0){
   const parts=[{text:body.slice(0,split),mentions:ms.filter(m=>m.end<=split)},{text:body.slice(split+5),mentions:ms.filter(m=>m.start>=split+5)}];
   if(parts.every(p=>p.mentions.length===1)){
    const ops=parts.flatMap(p=>fieldOps(p.text,e.docs.get(p.mentions[0].id).kind).map(o=>({...o,name:p.mentions[0].id})));
    if(ops.length>=2&&parts.every(p=>fieldOps(p.text,e.docs.get(p.mentions[0].id).kind).length>0))return plan(ops);
   }
  }
 }
 if(ms.length===1){
  const m=ms[0], kinds=[...new Set(m.ids.map(id=>e.docs.get(id).kind))];
  if(kinds.length===1){
   const k=kinds[0],ops=fieldOps(body,k),compound=/\b(?:and|also|as well as)\b|,/.test(raw);
   // Avoid changing proven renderer, relationship and other rich routes for
   // single operations. A true multi-attribute request is independently planned.
   if(ops.length>=2&&compound)return plan(ops,m.ids.length===1?m.id:m.name);
   if(!legacy&&ops.length===1&&(!['race','class','alignment','titles'].includes(ops[0].field)||m.ids.some(id=>Object.keys(e.docs.get(id).fields||{}).some(k=>normalize(k)===ops[0].field))))return plan(ops,m.ids.length===1?m.id:m.name);
  }
 }
 // If a single typed operation identifies a vague item, preserve all other
 // independently identified operations through the same clarification.
 if(!ms.length&&/\b(?:and|also)\b|[?;]/.test(raw)){
  const loc=/^where (?:is|are|was|were) (?:the |a |an )?(.+?)(?= (?:and|also) |$)/.exec(q);
  if(loc){
   const locationOps=fieldOps(q,'location');
   if(locationOps.length>=2)return plan(locationOps,loc[1].trim());
  }
  const ops=fieldOps(q,'item');
  const noun=/^(?:who (?:currently |actually )?(?:has|holds|owns|carries)|whose) (?:the |a |an )?(.+?)(?= (?:and|also|is it|what|where|how) |$)/.exec(q);
  if(ops.length>=2&&noun)return plan(ops,noun[1].trim());
 }
 if(!ms.length&&(!legacy||legacy.intent==='describe')){const rev=reverseFields(e,q,c);if(rev)return plan([rev]);}
 return null;
}

// A weak legacy route may have swallowed polite/possessive wording into the
// subject. Recover a single exact record and requested field without guessing
// between named alternatives. Unresolved compound requests remain untouched.
export function recoverNamedField(e,raw,c){
 const q=normalize(raw);
 if(!c||restrictedQuestion(q)||/\b(?:and|also|or|as well as)\b/.test(q))return null;
 const ms=spans(e,q,c);if(!ms.length||ms.some(m=>m.ids.length!==1)||new Set(ms.map(m=>m.id)).size!==1)return null;
 const d=e.docs.get(ms[0].id);if(d?.campaign!==c)return null;
 const body=maskMentions(q,ms),ops=fieldOps(body,d.kind);
 if(ops.length===1&&ops[0].intent==='field'&&Object.keys(d.fields||{}).concat(Object.keys(d.displayFields||{})).some(k=>normalize(k)===ops[0].field))return plan(ops,d.id);
 return null;
}
function safeOp(e,o,c){
 if(!o||!OPS.has(o.intent))return null;
 const x={intent:o.intent};
 if(o.intent==='field'){if(!FIELDSET.has(o.field))return null;x.field=o.field;}
 if(o.intent==='section'){if(!SECTIONSET.has(o.section))return null;x.section=o.section;}
 if(['session','attendance-list'].includes(o.intent)){
  if(!['timeline','highlights','loot','quests','decisions','npcs','key-events','date','present','absent'].includes(o.facet))return null;
  x.facet=o.facet;if(o.date&&sessionDate(o.date))x.date=o.date;
 }
 if(o.intent==='held-items'){if(!['staff','weapon','sword','shield','wand','ring','item'].includes(o.facet))return null;x.facet=o.facet;}
 if(o.intent==='membership-filter'){
  if(!Array.isArray(o.members)||!o.members.length||o.members.length>4||o.members.some(id=>e.docs.get(id)?.campaign!==c||!people.includes(e.docs.get(id).kind)))return null;
  x.members=[...new Set(o.members)];
 }
 if(o.intent==='reverse-fields'){
  if(!Array.isArray(o.criteria)||o.criteria.length>4)return null;
  x.criteria=o.criteria.filter(k=>['Race','Class','Level','Titles'].includes(k.field)&&typeof k.value==='string'&&k.value.length<100&&[...e.docs.values()].some(d=>d.campaign===c&&d.kind==='player'&&d.fields?.[k.field]===k.value));
  if(x.criteria.length!==o.criteria.length)return null;
  x.fields=Array.isArray(o.fields)?o.fields.filter(f=>FIELDSET.has(f)).slice(0,4):[];
 }
 if(Array.isArray(o.kinds))x.kinds=o.kinds.filter(k=>allowedKinds.has(k));
 for(const key of ['name','target'])if(o[key]){if(e.docs.get(o[key])?.campaign!==c)return null;x[key]=o[key];}
 if(o.intent==='level-compare'&&(!x.name||!x.target))return null;
 return x;
}
export function safePlan(e,r,c){
 if(r.intent!=='query-plan'||!Array.isArray(r.operations)||!r.operations.length||r.operations.length>4)return null;
 const operations=r.operations.map(o=>safeOp(e,o,c));if(operations.some(o=>!o))return null;
 const safe={intent:'query-plan',operations,kinds:r.kinds?.filter(k=>allowedKinds.has(k))||[]};
 if(e.docs.get(r.name)?.campaign===c)safe.name=r.name;
 return safe;
}
async function attendance(e,c,o){
 const parsed=o.date?sessionDate(o.date):null;
 let ds=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='sessionsummary'&&d.date&&(!parsed||(parsed.date?d.date===parsed.date:d.date.slice(5)===parsed.monthDay))).sort((a,b)=>b.date.localeCompare(a.date));
 if(parsed&&ds.length>1)return result('Which year did you mean? '+ds.map(d=>d.date).join(', '),ds.map(d=>ref(d)),'ambiguous');
 if(!ds.length)return result('No published session matches that date.',[],'not-found');
 const d=await e.fullDocument(ds[0]),s=d.sections.find(x=>/^\d+\. Session Overview$/i.test(x.heading));
 const roster=/\bParty Present\s*\d+\s+present\s+(.+?)(?=\s+(?:Key Locations?|Quests?|Key Highlights?|Key Events?|Discovery)|$)/.exec(s?.text||'')?.[1];
 if(!roster)return result('No explicit attendance roster is recorded for '+d.date+'.',[ref(d,s)],'not-found');
 if(o.facet==='absent'){
  const absent=/\b(?:Party Absent|Absent)\s*(?:\d+\s+absent\s*)?([^\n]+?)(?=\s+(?:Key Locations?|Quests?|Key Highlights?|Key Events?|Discovery)(?:\b|(?=[A-Z]))|$)/i.exec(s.text)?.[1];
  if(!absent)return result(d.date+' — no explicit absence list in this session dashboard. Recorded present: '+roster+'. Not being listed does not by itself confirm absence.',[ref(d,s)],'not-found');
  return result(d.date+' — recorded absent: '+absent,[ref(d,s)]);
 }
 return result(d.date+' — recorded present: '+roster,[ref(d,s)]);
}
async function runOp(e,c,o,name){
 const id=o.name||name;
 if(o.intent==='attendance-list')return attendance(e,c,o);
 if(o.intent==='membership-filter'){
  const members=o.members.map(id=>e.docs.get(id));
  const labels=d=>[d.title,...d.aliases,...(e.curatedAliases.get(d.id)||[])].map(normalize).filter(x=>x.length>=3);
  const found=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='faction'&&members.every(m=>labels(m).some(n=>hasPhrase(normalize(d.fields?.['Known members']),n))));
  return found.length?result('Factions with all requested characters explicitly listed as members:\n'+found.map(d=>'• '+d.title+' — '+(d.displayFields?.['Known members']||d.fields['Known members'])).join('\n'),found.map(d=>ref(d))):result('No published faction membership list confirms all of those characters.',[],'not-found');
 }
 if(o.intent==='reverse-fields'){
  const found=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='player'&&o.criteria.every(k=>normalize(d.fields?.[k.field])===normalize(k.value)));
  return found.length?result('Matching published player characters:\n'+found.map(d=>'• '+d.title+' — '+[...new Set([...o.criteria.map(k=>normalize(k.field)),...(o.fields||[])])].map(f=>{const entry=Object.entries(d.fields).find(([k])=>normalize(k)===f);return entry?entry[0]+': '+entry[1]:f+': not documented';}).join('; ')).join('\n'),found.map(d=>ref(d)),'lookup',{subjects:found.map(d=>d.id)}):result('No published player profiles match all those criteria.',[],'not-found');
 }
 if(o.intent==='level-compare'){
  const a=e.docs.get(o.name),b=e.docs.get(o.target),av=a?.fields?.Level,bv=b?.fields?.Level;
  if(!/^\d+$/.test(av||'')||!/^\d+$/.test(bv||''))return result('The published profiles do not record both levels.',[a,b].filter(Boolean).map(d=>ref(d)),'not-found');
  const n=Number(av)-Number(bv);
  return result(a.title+': level '+av+'; '+b.title+': level '+bv+'. '+(!n?'Same level.':(n>0?a.title:b.title)+' is '+Math.abs(n)+' level'+(Math.abs(n)===1?'':'s')+' higher.'),[ref(a),ref(b)]);
 }
 if(o.intent==='session')return e.resolveNatural(o,c);
 if(!id||e.docs.get(id)?.campaign!==c)return result('Which published record did you mean?',[],'not-found');
 if(o.intent==='recorded-full-name'){
  const d=e.docs.get(id);if(!['npc','player'].includes(d.kind))return result('No character name is documented for that record.',[],'not-found');
  return result('Recorded character name: '+d.title+'. The wiki does not store separate given-name/surname fields.',[ref(d)],'lookup',{subjects:[id],followUp:{intent:'describe',name:id,kinds:[d.kind]}});
 }
 if(o.intent==='held-items'){
  const d=e.docs.get(id);
  const names=[d.title,...d.aliases,...(e.curatedAliases.get(d.id)||[])].map(normalize).filter(n=>n.length>=3);
  const found=[...e.docs.values()].filter(x=>x.campaign===c&&x.kind==='item'&&(o.facet==='item'||[x.title,x.fields?.['Item type']].some(v=>hasPhrase(normalize(v),o.facet)))&&names.includes(normalize(x.fields?.['Current Holder']||x.fields?.['Stored holder'])));
  return found.length?result(d.title+' — recorded held '+o.facet+' entries:\n'+found.map(x=>'• '+x.title+' — '+x.fields['Current Holder']).join('\n'),found.map(x=>ref(x))):result('No published item note confirms a matching '+o.facet+' held by '+d.title+'.',[ref(d)],'not-found');
 }
 if(o.intent==='field'&&['role','deity'].includes(o.field)){
  const d=await e.fullDocument(e.docs.get(id));
  const field=Object.entries(d.fields||{}).find(([k,v])=>normalize(k)===o.field&&v&&normalize(v)!=='player');
  if(field)return e.fieldForDocument(d,o.field);
  const intro=d.sections.find(s=>s.heading==='Infobox');
  // Quote the actual overview; do not manufacture a job or religious affiliation.
  const summary=d.summary||'';
  if(summary&&(o.field==='role'||/\b(?:devoted to|worships?|serves (?:the )?god|deity|goddess)\b/i.test(summary)))return result(d.title+' — recorded '+(o.field==='role'?'role/background':'description (religious affiliation)')+': '+summary+(o.field==='role'&&d.fields?.Titles?'\nRecorded titles: '+(d.displayFields?.Titles||d.fields.Titles):''),[ref(d,intro)]);
  return result(d.title+' — no explicit '+o.field+' is documented.',[ref(d)],'not-found');
 }
 return e.resolveNatural({...o,name:id},c);
}
// Resolve a described quest via its explicitly recorded giver. This is a
// bounded join over already resident public profiles/quest fields, not a
// guess that a person mentioned anywhere in a quest assigned it.
function questByGiverClue(e,c,raw){
 const m=/^(.+?) (?:from|by|assigned by|given by) (?:the |a |an )?(.+)$/.exec(normalize(raw));if(!m)return null;
 const clue=words(m[1]).filter(w=>!['quest','task','mission','job','request','objective'].includes(w)),giverWords=words(m[2]);if(!clue.length||!giverWords.length)return null;
 const norm=w=>w.length>4&&w.endsWith('s')?w.slice(0,-1):w;
 const contains=(t,ts)=>{const set=new Set(words(t).map(norm));return ts.every(w=>set.has(norm(w)));};
 let givers=[...e.docs.values()].filter(d=>d.campaign===c&&['npc','player','faction'].includes(d.kind)&&contains([d.title,d.summary,...Object.values(d.fields||{}),...d.aliases].filter(Boolean).join(' '),giverWords));
 if(givers.length!==1)return null;
 const giver=givers[0],labels=[giver.title,...giver.aliases,...(e.curatedAliases.get(giver.id)||[])].map(normalize);
 const ds=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='quest'&&labels.some(n=>n&&hasPhrase(normalize(d.fields?.['Quest giver']),n))&&contains([d.title,d.summary,d.fields?.Objective].filter(Boolean).join(' '),clue));
 return ds.length===1?{d:ds[0],giver}:ds.length>1?{choices:ds,giver}:null;
}
export async function executePlan(e,r,c){
 const safe=safePlan(e,r,c);if(!safe)return result('I could not interpret that question safely.',[],'invalid');
 if(r.name&&!safe.name){
  let picked=e.naturalChoose(r.name,c,safe.kinds.length?safe.kinds:null);
  if(safe.kinds.length===1&&safe.kinds[0]==='location'&&(picked.error||picked.match==='partial')){
   const types=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='location'&&['Subtype','Type','Size / scope'].some(k=>hasPhrase(normalize(d.fields?.[k]||d.displayFields?.[k]),normalize(r.name))));
   if(types.length===1)picked={d:types[0],match:'typed-field'};
   else if(types.length>1)picked=e.clarification(types.map(d=>({d,reason:d.displayFields?.Subtype||''})),r.name);
  }
  if(picked.error&&safe.kinds.length===1&&safe.kinds[0]==='quest'){
   const joined=questByGiverClue(e,c,r.name);
   if(joined?.d)picked={d:joined.d,match:'recorded-giver'};
   else if(joined?.choices?.length)picked=e.clarification(joined.choices.map(d=>({d,reason:'Recorded giver: '+joined.giver.title})),r.name);
  }
  if(picked.error){
   if(picked.error.choices?.length)return {...picked.error,pending:{slot:'name',route:safe,choices:picked.error.choices}};
   const possible=await e.clarifySubject(r.name,c,safe,'name');
   if(possible)return possible;
   if(safe.kinds.length===1&&safe.kinds[0]==='item'){
    const terms=normalize(r.name).split(' ').filter(t=>['ring','wand','rod','staff','shield','sword','book','boots','dagger','weapon','potion','draught','necklace','pack'].includes(t));
    if(terms.length===1){
     const ds=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='item'&&[d.title,d.fields?.['Item type']].some(v=>hasPhrase(normalize(v),terms[0])));
     if(ds.length){const a=e.clarification(ds.map(d=>({d,reason:d.summary||''})),r.name,ds.length===1).error;return {...a,pending:{slot:'name',route:safe,choices:a.choices}};}
    }
   }
   return {...picked.error,pending:{slot:'name',route:safe,choices:[]}};
  }
  safe.name=picked.d.id;
 }
 const answers=[];
 for(const o of safe.operations)answers.push(await runOp(e,c,o,safe.name));
 if(answers.length===1)return answers[0];
 const refs=[...new Map(answers.flatMap(a=>a.refs||[]).map(x=>[x.id+'|'+x.anchor,x])).values()];
 const subjects=[...new Set([safe.name,...safe.operations.map(o=>o.name),...answers.flatMap(a=>a.subjects||[])].filter(Boolean))];
 return result(answers.map(a=>a.text).join('\n\n'),refs,answers.every(a=>a.kind==='lookup')?'lookup':'not-found',{subjects,followUp:safe,parts:answers.map(a=>({text:a.text,kind:a.kind,refs:a.refs||[]}))});
}
// Fallback evidence must contain a real named subject (or at least two
// substantive terms); it is never silently promoted into a factual answer.
export function relevantEvidence(e,query,answer,c){
 const q=normalize(query);if(/\b(?:definitely|confirmed name|recorded name|real name|confirmed identity)\b/.test(q))return null;const subjects=spans(e,q,c),stop=new Set('party players player thing something anything actually really recorded know want happened happen tell could would should which what who where when how get did does got been about previous session time last latest help'.split(' '));
 const tokens=[...new Set(words(query).filter(w=>!stop.has(w)&&w.length>=3))];
 const hits=(answer.evidence||[]).filter(h=>{
  const text=normalize(h.title+' '+h.heading+' '+h.text),terms=new Set(words(text));
  const n=tokens.filter(t=>terms.has(t)).length;
  const named=subjects.some(m=>hasPhrase(text,m.name)||m.ids.includes(h.ref.id));
  return subjects.length?named&&n>=Math.min(2,tokens.length):tokens.length>=2&&n>=Math.max(2,Math.ceil(tokens.length*.65));
 });
 return hits.length?formatEvidence(hits.map(h=>({d:e.docs.get(h.ref.id),s:{text:h.text,heading:h.heading,anchor:h.ref.anchor,date:h.date}})).filter(x=>x.d?.campaign===c),query):null;
}
