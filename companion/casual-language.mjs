// A bounded, compositional grammar for player chat shorthand. Extract
// explicitly requested fields independently of the named subjects. No fact
// dictionaries, no campaign answers, and no inference from unknown words.
import {normalize,hasPhrase} from './engine.mjs';
import {sessionDate} from './natural-language.mjs';
import {restrictedQuestion} from './interpreter.mjs';
const people=['npc','player'],all=['npc','player','item','quest','location','event','faction','chapter'];
const field=(field,kinds)=>({intent:'field',field,kinds});
const defs=[
 [/\b(?:last name|surname|family name|full name|first name|given name)\b/,()=>({intent:'recorded-full-name',kinds:people})],
 [/\b(?:character sheet|character profile|sheet|profile|stats)\b/,()=>({intent:'describe',kinds:people})],
 [/\b(?:attunement status|attuned to|attuned|attunement|attune)\b/,()=>field('attunement status',['item'])],
 [/\b(?:current holder|stored holder|current owner|holder|owner|who (?:has|holds|owns|carries|is using|is holding)|whose)\b/,()=>({intent:'holder',kinds:['item']})],
 [/\b(?:discovery location|where found|where (?:was|were) (?:it |they )?found|where did we (?:find|discover|get)|discovered in|found in|where discovered)\b/,()=>field('discovered in',['item'])],
 [/\b(?:charge capacity|charge limit|maximum charges|charges)\b/,()=>({intent:'item-charges',kinds:['item']})],
 [/\b(?:rarity|how rare)\b/,()=>field('rarity',['item'])],
 [/\b(?:item type|type of item)\b/,()=>field('item type',['item'])],
 [/\b(?:abilities|powers|properties|what does it do)\b/,()=>({intent:'section',section:'abilities',kinds:['item']})],
 [/\b(?:quest giver|giver|who assigned)\b/,()=>field('quest giver',['quest'])],
 [/\b(?:remaining objectives|outstanding objectives|quest progress|whats left|what s left|what is left|still need to do|unfinished|next steps|progress)\b/,()=>({intent:'section',section:'objectives',kinds:['quest']})],
 [/\b(?:quest objectives|objectives?|goals?)\b/,()=>field('objective',['quest'])],
 [/\b(?:rewards? received|actual payment|received reward|payment received)\b/,()=>({intent:'section',section:'received',kinds:['quest']})],
 [/\b(?:rewards? promised|promised rewards?)\b/,()=>({intent:'section',section:'promised',kinds:['quest']})],
 [/\b(?:reward|payment)\b/,()=>field('reward',['quest'])],
 [/\b(?:ongoing or done|active or completed|completed or active|quest status|current status|recorded status|status)\b/,()=>({intent:'status',kinds:['quest','npc','player','item','faction','event','location']})],
 [/\b(?:faction type|organization type|organisational type|what kind of group|what kind of faction)\b/,()=>field('faction type',['faction'])],
 [/\b(?:sphere of influence|influence|scope)\b/,()=>field('influence',['faction'])],
 [/\b(?:known members|members|membership|who belongs to)\b/,()=>field('known members',['faction'])],
 [/\b(?:headquarters|hq|controlled locations|territory|territories)\b/,()=>field('controlled locations',['faction'])],
 [/\b(?:stored rivals|rivals)\b/,()=>field('stored rivals',['faction'])],
 [/\b(?:stored allies|allies)\b/,()=>field('stored allies',['faction'])],
 [/\b(?:affiliations|affiliation|allegiance)\b/,()=>field('affiliations',people)],
 [/\b(?:character level|levels?)\b/,()=>field('level',['player'])],
 [/\b(?:race|races|ancestry|species)\b/,()=>field('race',people)],
 [/\b(?:subclass|subclasses)\b/,()=>field('subclass',people)],
 [/\b(?:character class|classes|class)\b/,()=>field('class',people)],
 [/\b(?:moral alignment|alignment)\b/,()=>field('alignment',['npc','player','faction'])],
 [/\b(?:aliases|alias|titles|title|nicknames|nickname)\b/,()=>field('titles',people)],
 [/\b(?:how old|age group|age)\b/,()=>field('age',people)],
 [/\b(?:gender)\b/,()=>field('gender',people)],
 [/\b(?:occupation|profession|role)\b/,()=>field('role',people)],
 [/\b(?:party name|party)\b/,()=>field('party',['player'])],
 [/\b(?:terrain)\b/,()=>field('terrain',['location'])],
 [/\b(?:climate)\b/,()=>field('climate',['location'])],
 [/\b(?:contained in|parent location|which ward|whereabouts|where is|where are|located|location)\b/,()=>({intent:'where',kinds:['location','item','npc','player','event']})],
 [/\b(?:event date|date|when)\b/,()=>field('dates',['event'])],
];
const wrappers=new Set('what whats which who whose who is where when how is are was were do does did can could would will it its they them their have has had now currently current today these days again please show tell me us of for to in the a an about on at from by with and as well also any anyone anything n or done completed active ongoing still need just more quick info'.split(' '));
// Normalize only common chat grammar and field abbreviations. Never rewrite
// a proper name, numbers, date, negation, or the factual content of a query.
export function casualNormalize(raw){
 let q=String(raw||'').trim();
 q=q.replace(/\bwhos\b/gi,"who's").replace(/\bwhats\b/gi,"what's")
 .replace(/\b(?:who['’]s|who is)\s+(?:got|using|carrying|holding)\b/gi,'who has')

 .replace(/\b(?:lvl|lvls)\b/gi,'level').replace(/\bsubclas\b/gi,'subclass').replace(/\b(?:pls|plz)\b/gi,'please')
 .replace(/\bwhat kinda (?:group|faction)\b/gi,'what kind of group')
 .replace(/\bwhereabouts of\b/gi,'where is')
 .replace(/\btell me who (.+?) is[?.!]?$/i,'who is $1')
 .replace(/\btell me what (.+?) is[?.!]?$/i,'what is $1')
 ;
 // replace callback rather than replacement-string accidental interpolation
 q=q.replace(/\b(last|latest|previous) game\b/gi,'$1 session');
 q=q.replace(/^(what(?:['’]s| is) the status of .+?) job([?.!]?)$/i,'$1 quest$2');
 q=q.replace(/^who sells books (?:in|at) (.+)$/i,'who is the bookseller in $1');
 q=q.replace(/^there(?:['’]s|s| is) (?:a |the )?(.+?) who (?:has|holds|owns) it[?.!]?$/i,'who has $1');
 return q;
}
const blank=(s,i,n)=>s.slice(0,i)+' '.repeat(n)+s.slice(i+n);
function occurrences(e,c,q){
 const out=[];
 for(const d of e.docs.values()){
  if(d.campaign!==c||!all.includes(d.kind))continue;
  for(const raw of new Set([d.title,...d.aliases,...(e.curatedAliases.get(d.id)||[])])){
   const n=normalize(raw);
   if(n.length<3||/ s$/.test(n)||/^(?:the )?(?:quest|item|npc|character|party|stone|wand|ring|shield|sword|tower|manor|book|staff|tavern|camp|ward|location|player|group)$/.test(n))continue;
   const start=(' '+q+' ').indexOf(' '+n+' ');
   if(start>=0)out.push({d,start,end:start+n.length,n,canonical:n===normalize(d.title)});
  }
 }
 out.sort((a,b)=>(b.end-b.start)-(a.end-a.start)||Number(b.canonical)-Number(a.canonical)||a.start-b.start);
 const kept=[];
 for(const h of out){const p=kept.find(x=>x.start<h.end&&h.start<x.end);
  if(!p)kept.push({...h,possible:[h.d.id]});
  else if(p.start===h.start&&p.end===h.end&&!(p.canonical&&!h.canonical)&&!p.possible.includes(h.d.id))p.possible.push(h.d.id);
 }
 return kept.sort((a,b)=>a.start-b.start);
}
function sharedKinds(ops){return ops.reduce((a,b)=>a.filter(k=>b.kinds.includes(k)),[...all]);}
function sessionPlan(raw,q){
 // Session selectors require either an explicit date or a latest-session
 // cue, not an entity's unrelated date field. Invalid dates stay invalid.
 const latest=/\b(?:last|latest|previous|most recent) (?:game|session)\b/.test(q);
 const dm=/\b(?:\d{4} \d{1,2} \d{1,2}|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?) \d{1,2}(?:st|nd|rd|th)?(?: \d{4})?|\d{1,2}(?:st|nd|rd|th)? (?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?: \d{4})?)\b/.exec(q);
 if(!latest&&!dm)return null;
 // compact session requests only; the established journal, dates, event
 // history and explicit renderer routes retain precedence.
 const facet=/\b(?:unresolved threads|outstanding threads|loose ends|unanswered questions|open threads)\b/.test(q)?'unresolved-threads':/\bnpc interactions?\b/.test(q)?'npcs':/\b(?:key events|events)\b/.test(q)?'key-events':/\b(?:recap|summary)\b/.test(q)?'recap':/\bhighlights\b/.test(q)?'highlights':/\bquest updates\b/.test(q)?'quests':/\b(?:loot|items and loot)\b/.test(q)?'loot':/\btimeline\b/.test(q)?'timeline':null;
 if(!facet||/\b(?:journal|dm|gm|transcript|long summary|character|player summary)\b/.test(q))return null;
 const body=q.replace(dm?.[0]||'___',' ').replace(/\b(?:last|latest|previous|most recent) (?:game|session)\b/,' ').replace(/\b(?:unresolved threads|outstanding threads|loose ends|unanswered questions|open threads|npc interactions?|key events|events|recap|summary|highlights|quest updates|items and loot|loot|timeline)\b/g,' ');
 if(body.split(' ').some(x=>x&&!wrappers.has(x)&&!['session','game','recorded'].includes(x)))return null;
 if(dm&&!sessionDate(dm[0]))return {intent:'unavailable',reason:'That is not a valid session date. Please provide a real calendar date.'};
 return {intent:'session',facet,date:dm?.[0]||null};
}
const isSafeWrap=x=>wrappers.has(x)||x==='s'||x==='re';
export function compactPlan(e,c,raw,legacy){
 if(!c||restrictedQuestion(raw))return null;
 const q=normalize(casualNormalize(raw).replace(/[&/+]/g,' and ').replace(/\bn\b/gi,' and '));
 if(!q||q.length>180)return null;
 // For compact session queries reuse the existing typed renderer operation.
 const ses=sessionPlan(raw,q);if(ses&&(!legacy||['describe','field','event-clue','render-view','section'].includes(legacy.intent)||legacy.intent==='session'&&!/^(?:what|which|when|where|how|who)\b/.test(q)))return ses;
 const compactCue=/[&/+]|\b(?:lvl|lvls|pls|plz|subclas|surname|character sheet|whereabouts|hq|kinda)\b/i.test(raw)||! /^(?:what|which|who|where|when|why|how|is|are|was|were|did|do|does|has|have|can|could|would|show|tell|there)\b/.test(q)||/^(?:race|class|subclass|level|age|alignment|rarity|terrain|climate|holder|owner|titles|status)\b/.test(q)||/^who has [a-z ]{3,60}$/.test(q)&&/\b(?:whos|got)\b/i.test(raw);
 // Ordinary complete sentences stay on the established semantic paths.
 // A compact grammar is not a fallback for arbitrary long descriptions.
 if(!compactCue)return null;
 if(legacy&&['handoff','party-roster','party-name','quest-list','quest-cards','first-session','count','reverse-profile','location-roster','occupation-place','members','inventory','relationships','history-lookup','render-view','journal','profile-view'].includes(legacy.intent))return null;

 if(/^(?:which|what) (?:two|three|four|players?|characters?|adventurers?|party members?|group |faction )\b/.test(q)||/\b(?:why|because|happened|occurred|during|before|after|instead|rather than|more than|higher|lower|same level|not|never|without|player identity|real name)\b/.test(q))return null;
 const ms=occurrences(e,c,q);
 // Mask full exact record names before identifying requested fields, so
 // "Order of the Gauntlet" is not mistaken for a generic group command.
 let body=q;for(const m of [...ms].reverse())body=blank(body,m.start,m.end-m.start);
 const ops=[];
 for(const [re,make] of defs){
   const m=re.exec(body);if(!m)continue;
   body=blank(body,m.index,m[0].length);ops.push(make());
 }
 if(!ops.length)return null;
 const questCue=/\b(?:quest|mission|job|task|request)\b/.test(body);
 const factionCue=/\b(?:faction|group|organization)\b/.test(body);
 if(questCue)for(const o of ops)o.kinds=o.kinds.filter(k=>k==='quest');
 if(factionCue&&!questCue)for(const o of ops)o.kinds=o.kinds.filter(k=>k==='faction');
 const kinds=sharedKinds(ops);if(!kinds.length)return null;
 const tail=body.trim().split(/\s+/).filter(w=>w&&!isSafeWrap(w)&&!['quest','mission','job','task','request','faction','group','organization','item','character'].includes(w));
 // A subject-free query can be a follow-up elsewhere; never invent it.
 // Unknown descriptive words alongside an exact mention may indicate a
 // different record or a causal question, so do not discard the words.
 const found=ms.map(m=>({...m,possible:m.possible.filter(id=>kinds.includes(e.docs.get(id)?.kind))})).filter(m=>m.possible.length);
 let names=found.map(m=>m.possible.length===1?m.possible[0]:m.n);
 if(!names.length||tail.length){
  // Rebuild the subject without masked incompatible entity names. This
  // allows a faction/quest title containing a different entity's name.
  if(found.length&&tail.length)return null;
  const only=tail.join(' ');
  let name=only;
  if(!ms.length){
   const ts=body.trim().split(/\s+/);
   while(ts.length&&isSafeWrap(ts[0]))ts.shift();
   while(ts.length&&isSafeWrap(ts.at(-1)))ts.pop();
   const actual=ts.filter(x=>x&&!['quest','mission','job','task','request','faction','group','organization','item','character'].includes(x)).join(' ');
   if(actual)name=actual;
  }
  if(!name&&ms.length===1)name=ms[0].n;
  else if(ms.length===1&&tail.length)name=[ms[0].n,...tail].join(' ');
  if(!name||name.split(' ').length>8||/^(?:party|session|game|list|it|them|our group|next steps|which one|one)$/.test(name))return null;
  // A named quest may include a known location/item name as a substring;
  // match the complete reduced phrase against the requested note type.
  if(ms.length===1&&!found.length&&tail.length){const a=e.naturalChoose(name,c,kinds);if(a.error){const b=e.naturalChoose(tail.join(' ')+' '+ms[0].n,c,kinds);if(!b.error)name=tail.join(' ')+' '+ms[0].n;}}
  let a=e.naturalChoose(name,c,kinds);
  if(a.error&&name.length>=4&&name.length<=8&&!name.includes(' ')){
   const pref=[...e.docs.values()].filter(d=>d.campaign===c&&kinds.includes(d.kind)&&normalize(d.title).startsWith(name));
   if(pref.length===1)a={d:pref[0],match:'prefix'};
  }
  if(!a.error){
   // Direct exact/declared alias or safe spelling repair. A partial unique
   // short fragment is accepted only if it is a genuine name prefix.
   const prefix=name.length>=4&&[a.d.title,...a.d.aliases].some(x=>normalize(x).startsWith(name));
   if(['canonical','alias','fuzzy'].includes(a.match)||prefix){names=[a.d.id];}
   else names=[name];
  }else names=[name];
 }
 names=[...new Set(names)];
 if(!names.length||names.length>4||names.length*ops.length>4)return null;
 // Explicit conjunction is required for shared fields across two subjects.
 // A bare sentence mentioning a second record is not a multi-field request.
 if(names.length>1&&!/\band\b/.test(q)&&!/[&/+]/.test(raw))return null;
 const resolved=names.every(id=>e.docs.get(id)?.campaign===c);
 if(names.length>1&&!resolved)return null;
 // Keep existing precise operation when it is already well-formed. The
 // shorthand route is for incomplete/poor parses and explicit field lists.
 const strongLegacy=legacy&&legacy.name&&['field','status','holder','where','section','describe','journal','relationships'].includes(legacy.intent)&&(()=>{const a=e.naturalChoose(legacy.name,c,e.routeKinds(legacy,'name'));return !a.error&&['canonical','alias'].includes(a.match);})();
 if(strongLegacy&&ops.length===1&&names.length===1&&!/\b(?:last name|surname|family name|full name|first name|given name)\b/.test(q))return null;
 if(names.length===1){
 if(legacy&&['holder','where','field','status','section'].includes(legacy.intent)&&legacy.name&&/^(?:the )?(?:stone|wand|ring|sword|shield|book|staff|rod|tower|theatre)$/.test(normalize(legacy.name)))return null;
 return {intent:'query-plan',name:names[0],kinds,operations:ops.map(o=>({...o,kinds}))};}
 return {intent:'query-plan',kinds,operations:names.flatMap(name=>ops.map(o=>({...o,kinds,name})))};
}
