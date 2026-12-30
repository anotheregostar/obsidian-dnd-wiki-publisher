import {extractEvidence,plan as factPlan} from './fact-extraction.mjs';
// Descriptive retrieval over published, checksum-scoped records only.
// Entity type, requested operation and semantic clues are separate. Lexical
// equivalence helps retrieve records; it never creates new facts. Direct
// results quote the matched record, and uncertainty/near ties are explicit.
import {normalize,words,ref,result,hasPhrase} from './engine.mjs';
import {restrictedQuestion} from './interpreter.mjs';
const kinds=['npc','player','item','quest','location','event','faction'];
const people=['npc','player'];
const STOP=new Set(('a an the of for from to and or is are was were be been being has have had do does did we us our they them it its their who what when where why which how with at in on by some any about as s that this there here before after then again now current currently actual actually recorded explicitly known find name called one ones player players party character characters adventurer adventurers people person someone someone else something thing things really just out up down off over upon did going gone got get gave taken taking took made making see seen look looking please show tell give pull up information detail details kind type sort number many much long each both all any which four three two first last latest session campaign waterdeep candlekeep').split(' '));
// General language vocabulary only. No campaign-specific titles or answers.
const GROUPS=[
 'attack attacks attacked ambush ambushed assault raid raided','investigate investigation investigated investigating inquiry','adviser advisor counsel consultant advice advise consulted consult spiritual','interview interviewing interviewed question questioning questioned interrogate interrogation',
 'former previously retired ex used','lead leads leadership leader directed directs directing run runs running operated operates governs owner owns','guard guardian guards guarded','wound wounded wounds injured injury hurt','rescue rescued free freeing freed save saved saving',
 'hidden hide hides hidden concealed conceal conceals secret','house home residence apartment dwelling','entrance entry doorway opening','vault treasury hoard','boat boats vessel vessels ship ships craft watercraft','unseen concealed stealth hidden covert',
 'road roads route routes trail track way trade','village town settlement hamlet','woods forest woodland','coast coastal shoreline','foot foothill foothills trailhead','store stored storage keeps keep kept','original originals','book books tome tomes volumes volume',
 'magic magical enchanted enchantment spell spells','warning warns alert alerts alarm','protect protection protective resistance resist resists safeguard guarding defense defensive','fire flame flames burning burn alight ignite ignites ignited','fly flying flight airborne aerial','boots footwear shoes','ring rings','shield shields','sword swords longsword rapier','wand wands','staff staves','potion potions draught draughts vials vial','pack bag backpack','ladder ladders','boat rowboat','patch patches','pyramid pyramidal','store stores storing save saves saving reserve reserved','mark marking markings marked emblem symbols symbol inscription','serpent snake','charge charges capacity',
 'work works working operated operates','soldier military','miner mines mining mine','seller bookseller vendor merchant sells selling','shipping shipment shipments','schedule schedules','coerce coercion coerced pressured forced','leak leaked leaking','drink drinks beverages','serve serves serving orders','paperwork clerk procedures procedural','valuation valuations appraisal','support assistant','fae fey','ghost ghostly haunted spirit','deceased dead died death killed slain','destroy destroyed destroys kill killed slain',
 'reunion reunites reunite reunited','give gives given gift handed gifted','gold gp','impostor imposter impersonator impersonated disguise disguised','cross crossing crossed pass passed through entered enter','barrier seal boundary','steal stole stolen theft','return returning returned back','rest resting rested recover recovery','pull pulled retrieve retrieved retrieval','discover discovered discovery found uncover uncovered','take took obtain obtained collected collect','suspected possible','stopped stop stops prevented prevent','function functioning work working','receive received earn earned rewarded reward payment paid','promise promised offer offered','ready safe clearance clear','rescue rescuing freed','task quest objective','assign assigned assignment commission commissioned asked requesting request',
 'unfinished outstanding incomplete remaining pending','finished completed resolved complete','flowers flower plant plants seeds bulbs','curse cursed dangerous','motive motivation reason purpose','resurrection resurrect resurrected revive restore restored','scholarly scholar academic sage','town village settlement hamlet','critical critically serious gravely','sleep sleeper sleepers sleeping dream dreams','ship shipping shipment','gather gathered gathering collect collected collecting','travel travelling traveling journey route','coast coastal shoreline','shape shaped faced','mountain alpine highland','plant plants flora flowers flower seeds bulbs','produce produces produced producing create creates created generating generate generates','moss mossy moss-covered','leave leaving left departed depart','look looked looking watch watched watching observe observed','handle handles handled handling manage managed managing','paperwork document documents procedure procedures','rest rested resting recovery recover','afterwards later','organize organized organizer organising','help helped aid aided assist assisted','coastal coast coastline','member members membership','organization organisation group faction consortium order','spiritual religious','captain captaincy','worship devote devoted',
];
const expansions=new Map();
for(const g of GROUPS){const ws=g.split(' ');for(const w of ws){const s=expansions.get(w)||new Set([w]);for(const v of ws)s.add(v);expansions.set(w,s);}}
function stem(w){if(w.length>4&&w.endsWith('ies'))return w.slice(0,-3)+'y';if(w.length>4&&w.endsWith('s')&&!w.endsWith('ss'))return w.slice(0,-1);return w;}
const concepts=q=>[...new Set(normalize(q).split(' ').filter(w=>w.length>=3&&!STOP.has(w)))].map(w=>({word:w,variants:[...new Set([w,stem(w),...(expansions.get(w)||[])])]}));
// Count each concept once even when several synonyms match; score exact
// matches more than synonyms, and do not reward generic prose length.
const terms=s=>new Set(normalize(s).split(' ').filter(Boolean).flatMap(w=>[w,stem(w)]));
function matches(groups,text){
 const s=terms(text);let score=0,hits=0,exact=0;
 for(const g of groups){if(s.has(g.word)||s.has(stem(g.word))){score+=1;hits++;exact++;}else if(g.variants.some(v=>s.has(v)||s.has(stem(v)))){score+=.72;hits++;}}
 return {score,hits,exact,ratio:score/Math.max(1,groups.length)};
}
const isPrivate=q=>restrictedQuestion(q)||/\b(?:private|hidden|secret) (?:dm|gm|game master) (?:notes|prep|plans|secrets)\b/.test(normalize(q));
const itemType=/\b(?:item|object|equipment|weapon|sword|dagger|shield|ring|wand|rod|staff|boots|footwear|potion|draught|pack|bag|necklace|robe|pyramid|arrows?|book|tome)\b/;
const locationType=/\b(?:location|place|city|town|village|settlement|road|bridge|ship|woods|forest|house|headquarters|tavern|inn|district|ward|building|prison|cave)\b/;
const personType=/\b(?:investigator|adventurer|character|adventurers|member|person|woman|man|merchant|miner|sage|adviser|advisor|sergeant|soldier|captain|painter|florist|alchemist|bookseller|seller|clerk|baker|researcher|owner|retired|dwarf|elf|halfling|enforcer|former)\b/;
const eventPattern=/\b(?:happened|learned|learn|did|wounded|destroyed|killed|stole|passed through|pulled|confirmed|told us|attacked|ambushed|opened|gave|refuse|refused|take a long rest|took a long rest|take place)\b/;
const questionPattern=/^(?:who|what|which|where|when|why|how|is|was|were|did|does|has|have|can|could|show|tell)\b/;
export function descriptivePlan(raw){
 const q=normalize(raw);
 if(!q||q.length>400||!questionPattern.test(q)||isPrivate(q)||/\b(?:unpublished|raw transcript|dm summary|personal information)\b/.test(q))return null;
 // Do not turn questions about unknown identity or certainty into a name guess.
 const identityUnknown=/\b(?:real name|true identity|confirmed identity|confirmed name|identity of|definitely|certainly)\b/.test(q);
 let kind=null,operation='identify';
 const quest=/\b(?:quest|task|objective|reward|assigned|commissioned|unfinished|gathered any|sent us to|expected to do)\b/.test(q)||/\b(?:offer|offered|promised|promises|rewarded)\b/.test(q)&&/\b(?:investigat|gather|deliver|flower|books?)/.test(q);
 const faction=/\b(?:faction|organization|organisation|group|consortium|order)\b/.test(q)&&/^(?:which|what|who)\b/.test(q);
 if(identityUnknown)return null;
 if(quest){
  kind='quest';
  if(/\b(?:who (?:sent|assigned|asked|gave|commissioned)|quest giver)\b/.test(q))operation='quest-giver';
  else if(/\b(?:received|obtain|actually|paid|earned|payment|full reward)\b/.test(q))operation='reward-received';
  else if(/\b(?:unfinished|remaining|progress|resolved|finished|completed|still|gathered|expected)\b/.test(q))operation='quest-progress';
  else if(/\b(?:offer|offered|promised|reward)\b/.test(q))operation='reward-promised';
 }else if(faction){kind='faction';if(/\b(?:recorded members|members|membership)\b/.test(q))operation='members';}
 else if(/^(?:when|on what date)\b/.test(q)||/^(?:what happened|why did|what did we do)\b/.test(q)||/^where did (?:we|the party)\b/.test(q)||eventPattern.test(q)&&(!personType.test(q)||/\b(?:during|in the|what happened|what did|who told us|who pulled|which enemy|which creature)\b/.test(q))&&!/\b(?:former|retired|who used to|which merchant survived)\b/.test(q)){
  kind='event';operation=/^(?:when|on what date)\b/.test(q)?'event-date':/^where\b/.test(q)?'event-location':'event-account';
 }else if(itemType.test(q)||/\b(?:makes you fly|produces a ladder|magic bonus)\b/.test(q)){
  kind='item';
  if(/\b(?:who (?:has|holds|owns|carries|is actually recorded as carrying)|current holder|recorded holder|who has them)\b/.test(q))operation='holder';
  else if(/\b(?:abilities|powers|mechanical bonus|what does|how long|charge|spells|markings)\b/.test(q))operation='item-account';
  else if(/\b(?:where did we get|where was it found|where did we find)\b/.test(q))operation='discovered-in';
 }else if(personType.test(q)||/^who\b/.test(q)||/\b(?:name of the (?:person|man|woman))\b/.test(q)){kind='person';}
 else if(locationType.test(q)||/^where\b/.test(q)){kind='location';}
 else if(/\bname of\b/.test(q)){kind='entity';}
 else return null;
 // "Which bridge concealed a cave" asks for the bridge, not the event
 // or item. The requested noun constrains the result kind.
 if(/^(?:which|what)(?: s)? (?:the )?(?:town|village|settlement|road|bridge|ship|woods|forest|location|place|district|ward)\b/.test(q)){kind='location';operation='identify';}
 if(/^(?:which|what)(?: s)? (?:the )?(?:item|object|weapon|shield|sword|wand|ring|rod|staff|potion|book)\b/.test(q)){kind='item';operation=/\b(?:abilities|powers|mechanical bonus|what does|how long|charge|spells|markings)\b/.test(q)?'item-account':'identify';}
 if(/\b(?:name of the|called)\b/.test(q)&&locationType.test(q)&&!personType.test(q)&&!itemType.test(q)){kind='location';operation='identify';}
 // A profile identification question can reference an organization/location
 // in its clue without changing the target into that organization/location.
 if(/^(?:who(?: s| is| was)?|which (?:adventurer|player|character|investigator|merchant|member))\b/.test(q)&&personType.test(q)&&!eventPattern.test(q)&&!quest&&!/\b(?:who (?:has|holds|owns|carries)|carrying)\b/.test(q)){kind='person';operation='identify';}
 const target=kind==='person'?people:kind==='entity'?kinds:[kind];
 const noun=/^(?:what|which)(?: s)? (?:the (?:name of the )?)?(town|village|settlement|road|bridge|ship|woods|forest|district|ward|shield|sword|wand|ring|rod|staff|potion|book)\b/.exec(q)?.[1];
 const requestedType=noun&&((kind==='location'&&locationType.test(noun))||(kind==='item'&&itemType.test(noun)))?noun:null;
 const extraOps=[];
 if(kind==='item'){
   if(operation!=='holder'&&/\bwho (?:has|holds|owns|carries) (?:it|them)\b/.test(q))extraOps.push('holder');
   if(operation!=='discovered-in'&&/\bwhere (?:did we get|did we find|was it found|did we discover)\b/.test(q))extraOps.push('discovered-in');
   if(operation!=='item-account'&&/\b(?:how many|how long|what does it do|its abilities|its powers)\b/.test(q))extraOps.push('item-account');
 }
 // If a second independent question has no supported shared-record operation,
 // do not claim it was answered. In particular don't guess a quest giver's
 // current location from the quest alone.
 const incomplete=/\b(?:and|also) (?:what|where|who|when|how|why)\b/.test(q)&&!extraOps.length&&kind!=='item';
 const positive=q.split(/\brather than\b|\binstead of\b/)[0];
 const negative=positive===q?[]:concepts(q.slice(positive.length)).filter(g=>!['rather','than','instead'].includes(g.word));

 // Stop words plus operation vocabulary are removed from clue matching,
 // but names/descriptive predicates remain, including unknown proper nouns.
 const groups=concepts(positive.replace(/\blook(?:ed|ing|s)? after\b/g,'handled')).filter(g=>{
  if(operation==='quest-giver'&&['assigned','sent','asked','commissioned','giver','quest'].includes(g.word))return false;
  if(operation==='quest-progress'&&['unfinished','remaining','progress','resolved','finished','completed','still','yet','task','quest'].includes(g.word))return false;
  if(operation.startsWith('reward-')&&['reward','offer','offered','promised','received','paid','payment','full','earn','earned','obtain','obtained','gp'].includes(g.word))return false;
  if(operation==='holder'&&['holder','holds','hold','owns','own','carrying','carries','carry','them','recorded','possession'].includes(g.word))return false;
  if(operation==='discovered-in'&&['found','get','obtain','discovered','discover'].includes(g.word))return false;
  if(kind==='item'&&['item','object','equipment'].includes(g.word))return false;
  if(kind==='quest'&&['quest','task','objective','concerns','requires'].includes(g.word))return false;
  if(kind==='person'&&['member','person','merchant','adventurer','character'].includes(g.word))return false;
  return !['happened','happen','occurred','occur','provides','provide','provided','about','into','onto','under','underneath','rather','even','yet','only','some','other','others','alongside','during','near','across','along','able','could','would','should','able','can','must','use','used','shall','currently','called','called','named'].includes(g.word);
 });
 if(groups.length<2||groups.length>18)return null;
 return {target,operation,groups,q,requestedType,extraOps,incomplete,negative};
}
const text=s=>String(s?.display||s?.text||'').trim();
const SOFT=new Set('former retired currently actual really magical magic critical critically serious gravely unusual strange abandoned suspected possible confirmed name identity original known recorded former scholarly ancient notorious local nearby deeply very primary secondary full labeled labelled labeled other another same able kind way method how much many long duration quantity capacity limit provides grants grant granting grant bonus mechanical effect effects support useful precise powerful large small quiet old new returning return journey takes take taking made make creating create supplies supply ready gathering gathered yet before alongside prior subsequent first during'.split(' '));
const evidenceHeading=/^(?:Infobox|Event Summary|Consequences and Significance|NPC\/PC Involvement|Quest Rewards|Objectives & Progress|Key Information & Discoveries|Summary|Overview|Current State|History & Lore|.*(?:Current Overview|General Overview|Physical Features|Item Abilities|Known Lore))/i;
function compact(d){return [d.title,d.summary,...Object.values(d.fields||{}),...Object.values(d.displayFields||{}),...(d.factPreview||[])].filter(Boolean).join(' ');}
function cut(s,n=820){if(s.length<=n)return s;const p=s.lastIndexOf(' ',n);return s.slice(0,p>n*.7?p:n)+'…';}
function windows(s){
 const t=text(s);if(!t)return [];
 const a=t.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
 if(a.length===1)return [cut(t,1200)];
 const out=[];for(let i=0;i<a.length;i++){for(let n=1;n<=3&&i+n<=a.length;n++){const x=a.slice(i,i+n).join(' ');if(x.length<=1200)out.push(x);}}
 return out.length?out:[cut(t,1200)];
}
const TYPES={town:['town','village','settlement','hamlet'],village:['town','village','settlement','hamlet'],settlement:['town','village','settlement','hamlet'],road:['road','route','way','roadway','trade road'],bridge:['bridge'],ship:['ship','vessel','submersible','boat','craft'],woods:['woods','wood','forest'],forest:['forest','woods','wood'],district:['district','ward'],ward:['ward','district'],shield:['shield'],sword:['sword','longsword','shortsword','rapier','blade'],wand:['wand'],ring:['ring'],rod:['rod'],staff:['staff','quarterstaff'],potion:['potion','draught','elixir'],book:['book','tome']};
function typeMatches(d,p){
 if(!p.requestedType)return true;
 const desc=normalize([d.title,...Object.entries(d.fields||{}).filter(([k])=>/^(item type|subtype|size \/ scope|terrain)$/i.test(k)).map(([,v])=>v)].join(' '));
 return (TYPES[p.requestedType]||[p.requestedType]).some(t=>hasPhrase(desc,t));
}
function ranking(d,p){
 if(!typeMatches(d,p))return null;

 const base=matches(p.groups,compact(d));
 const corpus=[compact(d),...(d.sections||[]).filter(s=>evidenceHeading.test(s.heading)&&!/Rumors|Hooks/.test(s.heading)).map(text)].join(' ');
 if(p.groups.some(g=>!SOFT.has(g.word)&&!expansions.has(g.word)&&!matches([g],corpus).hits))return null;

 const title=matches(p.groups,d.title);
 const parts=[];
 if(d.summary)parts.push({s:d.sections?.find(s=>s.heading==='Infobox'),text:d.summary,priority:1.5});
 for(const s of d.sections||[]){
  if(!evidenceHeading.test(s.heading)||/Rumors|Hooks|Player Discoveries|Stored.*references/i.test(s.heading))continue;
  for(const t of windows(s))parts.push({s,text:t,priority:/^Infobox$|^Event Summary$|^Summary$|Current Overview|Item Abilities/.test(s.heading)?1:0});
 }
 const passages=parts.map(x=>({...x,...matches(p.groups,x.text)})).sort((a,b)=>b.score+b.priority*.65-(a.score+a.priority*.65)||b.exact-a.exact||a.text.length-b.text.length);
 // Explicit comparative exclusion is applied to the candidate's own
 // description and properties, not to incidental historical mentions.
 if(p.negative?.length&&p.negative.some(g=>matches([g],d.summary+' '+(d.sections||[]).filter(s=>/Item Abilities|Physical Features/.test(s.heading)).map(text).join(' ')).hits>0))return null;

 const best=passages[0];
 if(!best)return null;
 // Require independent clues from a single coherent passage (not a union
 // of unrelated timeline mentions). A title can help but cannot certify.
 const combined=matches(p.groups,d.title+' '+best.text),n=p.groups.length;
 if(best.hits<2||combined.hits<Math.max(2,Math.ceil(n*.5)))return null;
 const self=matches(p.groups,d.summary||'');
 const selfBonus=self.hits>=2?self.score*.55:0;
 return {d,best,base,combined,self,rank:combined.score+best.score*.65+title.score*.35+best.priority*.4+selfBonus};
}
const compactCandidates=(e,c,p)=>[...e.docs.values()].filter(d=>d.campaign===c&&p.target.includes(d.kind)).map(d=>({d,m:matches(p.groups,compact(d))})).filter(x=>x.m.hits>=2).sort((a,b)=>b.m.score-a.m.score||b.m.exact-a.m.exact||a.d.title.localeCompare(b.d.title));
function field(d,label){const k=Object.keys(d.fields||{}).find(k=>normalize(k)===normalize(label));const v=k&&(d.displayFields?.[k]||d.fields[k]);return v&&!/^\[?(?:unknown|unavailable|not recorded|not specified)\]?$/i.test(String(v).trim())?String(v):null;}
async function answerSelected(e,c,d,p,best){
 const refined=await extractEvidence(e,c,p.raw||p.q,null,d);
 if(refined&&['event','quest','faction'].includes(d.kind))return refined;
 // A descriptive match alone cannot certify the date of a particular action.
 if(p.operation==='event-date'&&factPlan(p.raw||p.q)?.v)return null;
 let source=ref(d,best.s),account=cut(best.text,800);
 if(d.kind==='event'&&p.operation==='event-account'){
  const s=d.sections.find(x=>x.heading==='Event Summary');
  if(s&&matches(p.groups,text(s)).hits>=Math.max(1,best.hits-1)){source=ref(d,s);account=cut(text(s),900);}
 }

 const extra={subjects:[d.id],followUp:{intent:'describe',name:d.id,kinds:[d.kind]}};
 // Render explicitly stored values and preserve qualification about custody,
 // offers, progress and capacity. Never infer precise identity from a mention.
 if(p.operation==='holder'){const a=await e.itemHolder(d.id,c);return {...a,text:a.text+'\nMatched description: '+cut(account,260),subjects:[d.id],followUp:{intent:'holder',name:d.id,kinds:['item']}};}
 if(p.operation==='discovered-in'){const v=field(d,'Discovered in');if(!v)return null;return result(d.title+' — recorded discovery location: '+v+'\n'+account,[ref(d),source],'lookup',extra);}
 if(p.operation==='quest-giver'){const v=field(d,'Quest giver');if(!v)return null;return result(d.title+' — recorded quest giver: '+v+'\n'+cut(account,360),[ref(d),source],'lookup',extra);}
 if(p.operation==='members'){const v=field(d,'Known members');if(!v)return null;return result(d.title+' — recorded members:\n'+v,[ref(d),source],'lookup',extra);}
 if(p.operation==='event-date'){const v=field(d,'Dates');if(!v)return null;return result(d.title+' — recorded event date: '+v+'\n'+account,[ref(d),source],'lookup',extra);}
 if(p.operation==='event-location'){const v=field(d,'Location');if(!v)return null;return result(d.title+' — recorded location: '+v+'\n'+account,[ref(d),source],'lookup',extra);}
 if(p.operation==='quest-progress'||p.operation.startsWith('reward-')){
  const re=p.operation==='quest-progress'?/^(?:Objectives & Progress|Key Information & Discoveries)/i:p.operation==='reward-promised'?/^Quest Rewards \/ Promised/i:/^Quest Rewards \/ Received/i;
  const ss=d.sections.filter(s=>re.test(s.heading)).slice(0,3);
  if(p.operation==='quest-progress'){const summary=d.sections.find(s=>s.heading==='Summary');if(summary)ss.unshift(summary);}
  if(!ss.length)return null;
  const body=ss.map(s=>cut(text(s),390)).join('\n');
  return result(d.title+' — recorded status: '+(d.status||'Not specified')+'\n'+body+'\n'+(p.operation==='reward-promised'?'Promised rewards are not proof of payment.':p.operation==='reward-received'?'Only recorded receipts are shown; no unrecorded payment is inferred.':'These are published quest entries, not an inference about later sessions.'),[ref(d),...ss.map(s=>ref(d,s))],'lookup',extra);
 }
 if(p.operation==='item-account'){
  const ss=d.sections.filter(s=>/^(?:Abilities and Properties|Overview \/ Item Abilities|Item Abilities)/i.test(s.heading)).slice(0,2);
  if(ss.length)return result(d.title+' — recorded description and abilities:\n'+cut(account,360)+'\n'+ss.map(s=>cut(text(s),580)).join('\n'),[source,...ss.map(s=>ref(d,s))],'lookup',extra);
 }
 // A direct descriptive identification returns the actual self-description
 // or event account, not a fabricated one-line answer inferred from it.
 return result(d.title+' — '+(d.kind==='event'?'recorded event account':'matching published description')+':\n'+account,[source],'lookup',extra);
}
function nextRoute(p,d){
 if(p.extraOps?.length){
   const ops=[p.operation,...p.extraOps].map(op=>op==='holder'?{intent:'holder',kinds:['item']}:op==='discovered-in'?{intent:'field',field:'discovered in',kinds:['item']}:op==='item-account'?{intent:'section',section:'abilities',kinds:['item']}:{intent:'describe',kinds:['item']});
   return {intent:'query-plan',operations:ops,kinds:['item']};
 }

 if(p.operation==='holder')return {intent:'holder',kinds:['item']};
 if(p.operation==='quest-giver')return {intent:'field',field:'quest giver',kinds:['quest']};
 if(p.operation==='discovered-in')return {intent:'field',field:'discovered in',kinds:['item']};
 if(p.operation==='members')return {intent:'field',field:'known members',kinds:['faction']};
 if(p.operation==='event-date')return {intent:'field',field:'dates',kinds:['event']};
 if(p.operation==='event-location')return {intent:'field',field:'location',kinds:['event']};
 if(p.operation==='event-account')return {intent:'section',section:'event-summary',kinds:['event']};
 if(p.operation==='item-account')return {intent:'section',section:'abilities',kinds:['item']};
 // For other questions do not pretend confirmation answers a different
 // operation; this route is an explicitly labelled subject description.
 return {intent:'describe',kinds:p.target};
}
export async function retrieveDescription(e,raw,c,plan=descriptivePlan(raw)){
 if(!plan||!c)return null;
 const p=plan,compact=compactCandidates(e,c,p);
 // The compact catalog is already resident. Only fetch four bounded source
 // notes, and only use expanded postings if compact evidence is insufficient.
 let ids=compact.slice(0,4).map(x=>x.d.id);
 if(compact[0]?.m.ratio<.8||!compact.length){
  const found=typeof e.clueDocuments==='function'?await e.clueDocuments(p.groups,c,p.target):[...e.docs.values()].filter(d=>d.campaign===c&&p.target.includes(d.kind)).map(d=>({d,m:Math.max(0,...(d.sections||[]).filter(s=>evidenceHeading.test(s.heading)).map(s=>matches(p.groups,s.text).score))})).sort((a,b)=>b.m-a.m).slice(0,6).map(x=>x.d.id);
  ids=[...new Set([...ids.slice(0,2),...found,...ids])].slice(0,4);
 }
 if(!ids.length)return null;
 const docs=await Promise.all(ids.map(id=>e.docs.get(id)).filter(d=>d?.campaign===c&&p.target.includes(d.kind)).map(d=>e.fullDocument(d)));
 const found=docs.map(d=>ranking(d,p)).filter(Boolean).sort((a,b)=>b.rank-a.rank||a.d.title.localeCompare(b.d.title));
 if(!found.length)return null;
 const top=found[0],second=found[1],n=p.groups.length;
 // A higher bar for direct answers. Allow one paraphrased/missing clue for
 // longer questions, but not for a two-clue query. Nearby matches are choices,
 // not a single invented identity; especially avoid fictional nonexistent facts.
 const nearIdentity=people.includes(top.d.kind)&&p.operation==='identify'&&second&&people.includes(second.d.kind)&&second.self.hits>=Math.max(3,Math.ceil(n*.7))&&second.combined.ratio>=.65;
 const confident=!nearIdentity&&top.combined.hits>=Math.max(2,Math.ceil(n*.72))&&top.best.hits>=Math.max(2,Math.ceil(n*.55))&&top.best.exact>=1&&top.combined.ratio>=.62&&(!second||top.rank-second.rank>=Math.max(.9,n*.17));
 if(confident&&!p.incomplete){
  const a=await answerSelected(e,c,top.d,p,top.best);
  if(a){
   if(p.incomplete)return result('Relevant published record (not a confirmed answer to every part):\n'+a.text+'\nPlease ask the other part separately, so I can match its subject without guessing.',a.refs,'evidence');
   if(p.extraOps?.length){
    const more=[];for(const op of p.extraOps){const b=await answerSelected(e,c,top.d,{...p,operation:op,extraOps:[]},top.best);if(b)more.push(b);else more.push(result('The published record does not explicitly document the other requested detail.',[ref(top.d)],'not-found'));}
    const all=[a,...more];return result(all.map(a=>a.text).join('\n\n'),[...new Map(all.flatMap(a=>a.refs).map(r=>[r.id+'|'+r.anchor,r])).values()],all.every(a=>a.kind==='lookup')?'lookup':'not-found',{subjects:[top.d.id],parts:all.map(a=>({text:a.text,kind:a.kind,refs:a.refs}))});
   }
   return a;
  }
 }
 const plausible=found.filter(x=>x.combined.hits>=Math.max(2,Math.ceil(n*.65))&&x.combined.ratio>=.54&&(top.rank-x.rank<=Math.max(1.4,n*.32)||nearIdentity&&people.includes(x.d.kind)&&x.self.hits>=Math.max(3,Math.ceil(n*.7)))).slice(0,4);
 if(!plausible.length)return null;
 if(p.incomplete)return result('Relevant published records (not a confirmed answer to both parts):\n'+plausible.map(x=>'• '+x.d.title+': '+cut(x.best.text,280)).join('\n')+'\nPlease specify which record you mean, and ask the other part separately.',plausible.map(x=>ref(x.d,x.best.s)),'evidence');
 if(p.operation==='quest-progress'||p.operation.startsWith('reward-')){
  return result('Relevant published records (not a confirmed answer):\n'+plausible.map(x=>'• '+x.d.title+': '+cut(x.best.text,300)).join('\n'),plausible.map(x=>ref(x.d,x.best.s)),'evidence');
 }
 const a=e.clarification(plausible.map(x=>({d:x.d,reason:cut(x.best.text,200)})),raw,plausible.length===1).error;
 return {...a,pending:{slot:'name',route:nextRoute(p,top.d),choices:a.choices}};
}
