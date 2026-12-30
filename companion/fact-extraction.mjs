// Extract confirmed answers from renderer records, rather than treating a
// matching note as a factual answer. All records are from the authorized
// published snapshot. Context may select a row; only the row supplies facts.
import {normalize,ref,result,hasPhrase} from './engine.mjs';
import {restrictedQuestion} from './interpreter.mjs';
const STOP=new Set('a an any some the of for from to with at in on by as and or is was were are be been being it its they them their we us our he she his her him i you your did does do have has had who what which where when why how can could would should will about that this there here around through during after before then into out up down back again really actually recorded currently current actual possible suspected party adventurer adventurers player players character characters person people member members one ones group someone something thing things name know tell please show me get got gotten take took first last latest recent session campaign waterdeep candlekeep'.split(' '));
const FILLER=new Set('request requests honor honour need needed outstanding progress remaining still later directly directly outside indoors outwards rather than rather than man woman decide decided meet directly request requests outstanding remaining need needed bring bringing actually directly precisely specifically supposed expected still yet already full separate other others rather instead even though only also ever just exactly much many amount reward payment status progress mission task quest happened happen incident event act action answer result record recorded information clue clues detail details really former suspicious mysterious real identity true'.split(' '));
const GROUPS=[
 'open opens opened opening unlock unlocked pick picked picking lock locked mechanism hatch door entrance entry',
 'wound wounded injure injured injury injuring hurt harmed critical critically strike strikes struck hit hits afflicted',
 'attack attacked attacks ambush ambushed assault assaulted raid raided',
 'kill killed killing slain slay slew dead death died destroy destroyed destruction',
 'steal steals stole stolen theft rob robbed robbery pilfered',
 'retrieve retrieves retrieved retrieval recover recovered recovery obtain obtained acquired acquisition collect collected take took',
 'give gives gave given handing handed offered offer offers paid pay pays payment',
 'receive received earn earned obtain obtained given',
 'report reports reported tell told informed inform informs confirm confirmed confirmation provided furnish furnished disclosed reveal revealed',
 'lead led leading directs directed command commands commanded captain leads leadership',
 'suggest suggested suggests propose proposed urged urge urges recommended recommend',
 'accept accepted acceptance agree agreed agreement surrender surrendered',
 'detect detected spot spotted noticed notice saw see observed watch watched',
 'conceal conceals concealed concealment hide hides hid hidden kept',
 'enter entered entering cross crossed crossing pass passed passage swept enveloped',
 'refuse refused refusal reject rejected decline declined distrust skepticism doubt skeptical',
 'trust trusted authority authorization authorised convinced convinced legitimate',
 'negotiate negotiated negotiation bargain bargained parley discuss discussed terms',
 'deal dealt subdue subdued subdues capture captured bind bound restrain restrained tie tied prisoners prisoner',
 'learn learned learnt discover discovered revealed find found uncover uncovered',
 'rescue rescued free freed freeing release released save saved',
 'protect protected protection guard guarded safeguard defend defended',
 'investigate investigated investigating investigation inquiry look search searching searched',
 'transport transported transporting carry carried carrying caravan wagon wagons route routes roadway road',
 'book books tome tomes copy copies volume volumes',
 'flower flowers flora plant plants seed seeds bulbs bulb',
 'grave graveyard burial buried wife spouse prayers prayer',
 'spell spells magic magical','staff dragonstaff','vault treasury hoard',
 'mine mines mining miner','barrier seal boundary','manor tavern building house home residence',
 'money gold gp coin coins payment paid pay','motive motivation reason purpose',
 'resurrect resurrection revive restored restore','complete completed finished resolved unresolved unfinished pending active',
 'remaining outstanding incomplete unmet unfulfilled','offer offered promised promise promised',
 'former previous previously retired','decide decided decision chose choose choosing','meet meeting met audience','request requested asked ask','bring brought carry carried transport','honor honour fulfill fulfilled promise promised offerings offer','captured capture bound bind prisoners prisoner','negotiation negotiate agreed accepted agreement discussed','two key mechanism lock','rider mount wyrmling dragon','shield bearing shield-bearing','drove drive driven downed drop dropped defeated defeat killed','protect protective protection','book copies copied copying','defeated defeat downed down knock knocked','speak speaking spoke talk talked conversation','accept accepts accepted accepting acceptance','force forced forcing compelled','outside exterior outdoors','two key mechanism lock','grave graveyard cemetery burial','floral flora plant flowers','wheel turn rotated','lord protector','reports reporting reported receive received receipts','surrender surrendering surrendered','guide guiding','trust trusted distrust skepticism skeptical','honor honour remember remembrance memorial','flame flames fire fiery burning burn burned ignited alight',
 'moss mossy','cave cavern tunnels tunnel lair','ship boat vessel submersible',
 'guard guardian keeper','member membership members allies allied ally rivals rival rivalry hostile',
 'authority authorized authorised authorize allowed legitimacy legitimate',
 'thief thieves stole stolen theft','rider riding mount mounted','test tested testing experiment',
 'return returning returned journey trip','roadside road campfire fire camp',
 'roof ceiling','confront confronted confrontation','drag dragon','mechanical bonus bonuses effect effects property properties power powers ability abilities',
];
const A=new Map();
for(const group of GROUPS){const vs=group.split(' ');for(const v of vs){let s=A.get(v)||new Set([v]);vs.forEach(x=>s.add(x));A.set(v,s);}}
function morph(w){
 const s=new Set([w]);if(w.length>4&&w.endsWith('ies'))s.add(w.slice(0,-3)+'y');if(w.length>4&&w.endsWith('s')&&!w.endsWith('ss'))s.add(w.slice(0,-1));
 if(w.length>5&&w.endsWith('ing')){const b=w.slice(0,-3);s.add(b);s.add(b+'e');}
 if(w.length>4&&w.endsWith('ed')){s.add(w.slice(0,-2));s.add(w.slice(0,-1));}
 return [...s];
}
function terms(s){return new Set(normalize(s).split(' ').filter(Boolean).flatMap(morph));}
function group(w){return {word:w,variants:[...new Set([...morph(w),...(A.get(w)||[]),...morph(w).flatMap(x=>[...(A.get(x)||[])])])]};}
function has(g,t){return g.variants.some(v=>morph(v).some(x=>t.has(x)));}
function match(gs,s){const t=terms(s);let exact=0,hits=0;for(const g of gs){if(morph(g.word).some(x=>t.has(x))){exact++;hits++;}else if(has(g,t))hits++;}return {exact,hits,score:exact+(hits-exact)*.72};}
const VERBS=[
 ['open',/\b(?:open(?:ed|ing|s)?|unlocked|pick(?:ed|ing|s)?)\b/,/\b(?:open(?:ed|ing|s)?|unlock(?:ed|ing|s)?|pick(?:ed|ing|s)?)\b/],
 ['magic-use',/\b(?:used|cast|casting)\b/,/\b(?:used|uses|using|cast|casts|casting|employed)\b/],
 ['wound',/\b(?:wound(?:ed|s)?|injur(?:ed|y)|struck|strike|hit)\b/,/\b(?:wound(?:ed|s)?|injur(?:ed|y)|struck|strike|hit|critical strikes|dropped)\b/],
 ['defeat',/\b(?:drove|downed|knocked down|brought down|defeated)\b/,/\b(?:drove|downed|knocked|brought down|defeated|killed|dropped)\b/],
 ['kill',/\b(?:kill(?:ed|s)?|slay|slew|slain|destroy(?:ed|s)?)\b/,/\b(?:kill(?:ed|s|ing)?|slay|slew|slain|destroy(?:ed|s|ing)?)\b/],
 ['attack',/\b(?:attack(?:ed|s)?|ambush(?:ed|es)?|assault(?:ed|s)?)\b/,/\b(?:attack(?:ed|s|ing)?|ambush(?:ed|es|ing)?|assault(?:ed|s|ing)?|charged)\b/],
 ['steal',/\b(?:stole|steal|stolen|thief|theft)\b/,/\b(?:stole|steal|steals|stolen|theft)\b/],
 ['retrieve',/\b(?:retriev(?:ed|e)|pulled|recover(?:ed|s)?|collected)\b/,/\b(?:retriev(?:ed|e|ing)|pulled|recover(?:ed|s|ing)?|collected|extracted)\b/],
 ['report',/\b(?:told|informed|reported|confirmed|furnished|provided|revealed)\b/,/\b(?:told|informed|reported|confirmed|furnished|provided|revealed|disclosed|explained)\b/],
 ['lead',/\b(?:led|leads|leading|command(?:ed|s)?)\b/,/\b(?:led|leads|leading|command(?:ed|s|ing)?|directed)\b/],
 ['suggest',/\b(?:suggest(?:ed|s)?|propos(?:ed|es)|urg(?:ed|es)|recommend(?:ed|s)?)\b/,/\b(?:suggest(?:ed|s)?|propos(?:ed|es)|urg(?:ed|es)|recommend(?:ed|s)?|advocated)\b/],
 ['detect',/\b(?:detect(?:ed|s)?|notice(?:d|s)?|spot(?:ted|s)?|observed|saw)\b/,/\b(?:detect(?:ed|s|ing)?|notice(?:d|s)?|spot(?:ted|s)?|observed|saw|identified)\b/],
 ['conceal',/\b(?:conceal(?:ed|s)?|hid|hidden|kept)\b/,/\b(?:conceal(?:ed|s|ing)?|hid|hidden|kept|keeps|protects)\b/],
 ['cross',/\b(?:cross(?:ed|ing)?|passed through|entered)\b/,/\b(?:cross(?:ed|ing)?|passed through|entered|swept inside|enveloped)\b/],
 ['negotiate',/\b(?:negotiat(?:ed|e|ion)|bargain(?:ed|s)?|parley)\b/,/\b(?:negotiat(?:ed|e|ion)|bargain(?:ed|s)?|parley|agreed|discussed terms)\b/],
 ['give',/\b(?:give|gave|given|handed|paid)\b/,/\b(?:give|gives|gave|given|handed|paid|pays|pay)\b/],
 ['discover',/\b(?:discover(?:ed|s)?|learn(?:ed|t|s)?|find|found|uncover(?:ed|s)?)\b/,/\b(?:discover(?:ed|s)?|learn(?:ed|t|s)?|find|found|uncover(?:ed|s)?|revealed)\b/],
 ['refuse',/\b(?:refuse(?:d|s)?|reject(?:ed|s)?|decline(?:d|s)?)\b/,/\b(?:refuse(?:d|s)?|reject(?:ed|s)?|decline(?:d|s)?|distrust|skepticism|not convinced)\b/],
];
export function plan(q){
 if(restrictedQuestion(q))return null;
 const n=normalize(q);
 let op=null,targets=[];
 const quest=/\b(?:quest|mission|task|objective|outstanding|unfinished|remaining|reward|payment|receive|received|promised|still need|request)\b/.test(n)&&!/\b(?:weapon|attack|attackers|wand)\b/.test(n);
 if(quest&&/\b(?:gathered|collected|completed|finished|resolved|outstanding|unfinished|remaining|still need|progress)\b/.test(n)&&!/\b(?:payment|reward|receipt)\b/.test(n)){op='quest-progress';targets=['quest'];}
 else if(quest&&/\b(?:receive(?:d)?|paid|pay|payment|reward|offer(?:ed)?|promis(?:ed|e))\b/.test(n)&&(!/\b(?:outstanding|remaining|unfinished|completed|free|rescuing)\b/.test(n)||/\b(?:reward|payment)\b/.test(n))){op='quest-reward';targets=['quest'];}
 else if(quest&&/\b(?:outstanding|unfinished|remaining|completed|complete|finished|resolved|still need|progress|status)\b/.test(n)){op='quest-progress';targets=['quest'];}
 else if(/\b(?:relation|relationship|rival|allied|ally|allies|commands?|commanded|direct control)\b/.test(n)&&/\b(?:faction|group|relation|relationship|rival|allied|command|commanded|commands)\b/.test(n)){op='relation';targets=['faction'];}
 else if(/^(?:when|on what date|what date)\b/.test(n)){op='date';targets=['event'];}
 else if(/^why\b/.test(n)){op='reason';targets=['event','quest'];}
 else if(/^(?:who|which (?:adventurer|party member|member|player|character|person|enemy|creature|group|organization|faction))\b/.test(n)&&!/^(?:who is|who was the|who s the|who are)\b/.test(n)){op='actor';targets=['event','quest'];}
 else if(/^(?:what did|what happened|how did)\b/.test(n)){op='action';targets=['event','quest'];}
 else return null;
 const verbs=VERBS.filter(x=>x[1].test(n));
 if(op==='actor'&&!verbs.length)return null;
 const verb=verbs[0];
 // For actor questions, the primary action is the first verb in question
 // order, not an incidental action elsewhere in the clause.
 const ordered=verbs.map(x=>({v:x,i:n.search(x[1])})).sort((a,b)=>a.i-b.i);
 const v=ordered[0]?.v||verb;
 const gs=[...new Set(n.split(' ').filter(w=>w.length>=3&&!STOP.has(w)&&!FILLER.has(w)))].map(group).filter(g=>!(v&&v[1].test(g.word)));
 if(gs.length<2&&op!=='relation')return null;
 return {op,targets,gs,v,raw:q,n};
}
const val=(r,label)=>String(r.fields?.find(f=>label.test(f.label))?.value||'').trim();
const safeText=s=>String(s||'').replace(/\[Unavailable\]/gi,'[not documented]').trim();
const trunc=(s,n=750)=>s.length<=n?s:s.slice(0,s.lastIndexOf(' ',n)>n*.6?s.lastIndexOf(' ',n):n)+'…';
const viewRef=(d,v)=>ref(d,d.sections?.find(s=>s.anchor===v.id)||d.sections?.find(s=>s.heading===v.heading));
function sentences(s){return safeText(s).split(/(?<=[.!?])\s+|\n+/).filter(Boolean);}
function rows(d){
 const out=[];
 if(d.summary&&d.kind==='event')out.push({kind:'prose',d,v:{heading:'Event Summary'},r:{links:[]},body:safeText(d.summary),source:ref(d,d.sections?.find(x=>x.heading==='Infobox'))});
 for(const v of d.views||[]){
  if(/Hooks|Rumors|Secrets|Speculation|Stored.*references/i.test(v.heading))continue;
  if(!/^(?:Event Summary|NPC\s*\/\s*PC Involvement|Consequences and Significance|Summary|Objectives & Progress|Quest Rewards|Key Information & Discoveries|Current Overview|Faction Relationships|Significant Faction Activity|Faction Identity|Infobox|Overview|.*Chronological Session Timeline|.*Session Highlights|.*Key Events|.*Quest Updates)/i.test(v.heading))continue;
  for(const r of v.records||[]){
   const role=val(r,/^Role \/ Action (?:in this Event|for this Quest|for this Faction)$/i),actor=val(r,/^NPC \/ PC$/i);
   if(role&&actor)out.push({kind:'role',d,v,r,actor,body:safeText(role),source:viewRef(d,v)});
   else{
    const body=(r.fields||[]).filter(f=>!/(?:^NPC \/ PC$|^Participants$|^Session Date|^Renderer$|^Recorded entries$|^Category$)/i.test(f.label)).map(f=>f.value).join('\n');
    if(!body)continue;
    out.push({kind:v.heading.startsWith('Quest Rewards')?'reward':v.heading.startsWith('Objectives & Progress')?'objective':/^Faction Relationships/.test(v.heading)?'relation':'prose',d,v,r,body:safeText(body),source:viewRef(d,v)});
   }
  }
 }
 // Older records may not have structured renderer views; keep actual section
 // prose, but never synthesize role labels by parsing arbitrary narration.
 if(!out.length)for(const s of d.sections||[])if(/^(?:Event Summary|Summary|Current Overview|Quest Rewards|Objectives & Progress|Consequences)/i.test(s.heading))out.push({kind:'prose',d,v:{heading:s.heading},body:safeText(s.text),source:ref(d,s),r:{links:[]}});
 return out;
}
function docCorpus(d,rs){return [d.title,d.summary,...Object.values(d.fields||{}),...Object.values(d.displayFields||{}),...rs.flatMap(r=>[r.actor,r.body])].filter(Boolean).join(' ');}
function meaningful(q,d,rs){
 const all=terms(docCorpus(d,rs));
 // Every rare, non-operation clue needs support somewhere in the candidate.
 // Ordinary grammatical words can be ignored, but an invented spaceship,
 // rocket launcher, or unknown named person cannot be silently discarded.
 const hard=q.gs.filter(g=>!A.has(g.word)&&!FILLER.has(g.word)&&!['remote','remotely','official','nearby','quietly','direct','directly','different','outside','inside','local','earlier','later','abandoned','recently','secretly','hidden','another','instead','enough','returned','front','mechanism','two','three','four','five','two-key','whether','rather','though','whilst','while'].includes(g.word));
 return hard.every(g=>has(g,all))&&match(q.gs,docCorpus(d,rs)).hits>=Math.max(2,Math.ceil(q.gs.length*.66));
}
function explicitNames(e,c,q,kinds=null){
 const found=[];for(const d of e.docs.values()){
  if(d.campaign!==c||kinds&&!kinds.includes(d.kind))continue;
  const names=[d.title,...d.aliases,...(e.curatedAliases.get(d.id)||[])].map(normalize).filter(n=>n.length>=3&&!/^(?:party|group|stone|wand|ring|sword|shield|item|manor|tower|book|dock ward)$/.test(n));
  const best=names.sort((a,b)=>b.length-a.length).find(n=>hasPhrase(q,n)||n.length>=5&&n.endsWith('s')&&hasPhrase(q,n.slice(0,-1)));
  if(best)found.push({d,name:best});
 }
 return found.sort((a,b)=>b.name.length-a.name.length);
}
function field(d,k){const key=Object.keys(d.fields||{}).find(x=>normalize(x)===normalize(k));const v=key&&(d.displayFields?.[key]||d.fields[key]);return v&&!/^\[?(?:unknown|unavailable|not recorded|not specified)\]?$/i.test(v)?String(v):'';}
const caution=/\b(?:did not|does not|never|not known|not confirmed|unconfirmed|rumor|rumour|suspect(?:ed)?|might have|could have|may have|offered to|intended to|planned to|wanted to|hoped to|tried to|attempted to)\b/;
function actorFromSentence(e,c,r,s,q){
 const at=normalize(s).search(q.v[2]);if(at<0)return null;
 // A named subject must precede the action in the same clause, not be an
 // object or just another link in the paragraph. No pronoun inference.
 const before=normalize(s).slice(0,at).trim();
 const m=explicitNames(e,c,before,['npc','player','faction']);
 const hit=m.find(x=>new RegExp('(?:^| )'+x.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?: [a-z]+ly)?$').test(before));
 if(hit&&m.some(x=>x.d.id!==hit.d.id&&before.endsWith(x.name+' and '+hit.name)))return null;
 return hit?.d.title||null;
}
function actorRows(e,c,d,rs,q){
 const out=[];
 for(const r of rs){
  if(r.kind==='role'){
   const body=r.body,hit=q.v[2].exec(normalize(body));if(!hit||caution.test(normalize(body)))continue;
   // The action's own row must contain at least one requested object;
   // the event title/metadata alone cannot identify its actor.
   const m=match(q.gs,body);if(m.hits<1)continue;
   const context=match(q.gs,d.title+' '+d.summary+' '+body+' '+field(d,'Location'));
   if(context.hits<Math.max(2,Math.ceil(q.gs.length*.65)))continue;
   const actor=explicitNames(e,c,normalize(r.actor),['npc','player','faction']).find(x=>normalize(r.actor)===x.name);
   if(!actor)continue;
   const requested=q.v[1].exec(q.n)?.[0]||'';const verbBonus=morph(requested).some(x=>terms(body).has(x))?2:0;
   out.push({actor:actor.d.title,text:r.body,source:r.source,score:m.score*3+context.score+1.8+verbBonus});
  }else if(/^(?:Event Summary|Summary|Consequences and Significance)/i.test(r.v.heading)){
   for(const s of sentences(r.body)){
    if(!q.v[2].test(normalize(s))||caution.test(normalize(s)))continue;
    const actor=actorFromSentence(e,c,r,s,q);if(!actor)continue;
    const m=match(q.gs,s);if(m.hits<1)continue;
    const context=match(q.gs,d.title+' '+d.summary+' '+s+' '+field(d,'Location'));
    if(context.hits<Math.max(2,Math.ceil(q.gs.length*.65)))continue;
    const requested=q.v[1].exec(q.n)?.[0]||'';const verbBonus=morph(requested).some(x=>terms(s).has(x))?2:0;
    out.push({actor,text:s,source:r.source,score:m.score*3+context.score+2.4+verbBonus});
   }
  }
 }
 // Multiple rows about one actor are corroboration, not duplicate answers.
 const unique=new Map();for(const x of out)if(!unique.has(x.actor)||unique.get(x.actor).score<x.score)unique.set(x.actor,x);
 return [...unique.values()].sort((a,b)=>b.score-a.score);
}
function reasonRows(d,rs,q){
 const out=[];
 for(const r of rs)if(/^(?:Event Summary|Summary|Consequences and Significance)/i.test(r.v.heading)){
  const ss=sentences(r.body);
  for(let i=0;i<ss.length;i++){
   const s=ss[i];if(!/\b(?:because|due to|so that|in order to|for fear|distrust|skepticism|not convinced|nothing .* convinced|no evidence|concern|motivated|motive|purpose|underscored|reason)\b/i.test(s))continue;
   const text=ss.slice(Math.max(0,i-1),i+2).join(' ');
   const m=match(q.gs,text),context=match(q.gs,d.title+' '+d.summary+' '+text);if(m.hits<1||context.hits<2)continue;
   if(q.v&&!q.v[2].test(normalize(text))&&!q.v[2].test(normalize(d.title+' '+d.summary)))continue;
   out.push({text,source:r.source,score:m.score+match(q.gs,d.title+' '+d.summary).score*.3+(/distrust|skepticism|nothing .* convinced|not convinced|because|due to|for fear/i.test(s)?1.6:0)});
  }
 }
 return out.sort((a,b)=>b.score-a.score);
}
function bestAction(d,rs,q){
 const hits=[];
 if(q.op==='date'&&d.summary&&(!q.v||q.v[2].test(normalize(d.summary)))){
  const m=match(q.gs,d.title+' '+d.summary+' '+field(d,'Location'));
  if(m.hits>=Math.max(2,Math.ceil(q.gs.length*.65)))hits.push({text:d.summary,source:ref(d,d.sections?.find(s=>s.heading==='Infobox')),score:m.score+(q.op==='date'?2:0)});
 }
 for(const r of rs)if(/^(?:Event Summary|Summary|Consequences and Significance|Objectives & Progress)/i.test(r.v.heading)&&!(q.op==='action'&&!r.source.anchor)){
  const ss=sentences(r.body);
  for(let i=0;i<ss.length;i++){
   const text=ss.slice(Math.max(0,i-1),i+2).join(' '),m=match(q.gs,text);
   if(m.hits<2)continue;
   if(q.v&&!q.v[2].test(normalize(text))&&!q.v[2].test(normalize(d.summary||'')))continue;
   hits.push({text,source:r.source,score:m.score+match(q.gs,d.title+' '+d.summary).score*.4});
  }
 }
 return hits.sort((a,b)=>b.score-a.score)[0];
}
function questAnswer(d,rs,q){
 const s=rs.find(x=>x.v.heading==='Summary'),focus=match(q.gs,[d.title,d.summary,field(d,'Objective'),field(d,'Quest giver'),s?.body].filter(Boolean).join(' ')),promised=rs.filter(x=>/^Quest Rewards \/ Promised/i.test(x.v.heading)),received=rs.filter(x=>/^Quest Rewards \/ Received/i.test(x.v.heading));
 if(focus.hits<Math.min(2,q.gs.length))return null;
 if(q.op==='quest-reward'){
  if(!promised.length&&!received.length)return null;
  const actual=/\b(?:actually|receiv(?:ed|e)|paid|earned|obtain(?:ed)?)\b/.test(q.n);
  const list=(arr)=>[...new Set(arr.map(x=>x.body))].join('\n')||'Not documented.';
  const summary=s?'\nRecorded outcome: '+trunc(s.body,410):'';
  // Both values are useful on ambiguous reward questions; never conflate
  // conditional offers or partial receipts with fulfilled payment.
  return {text:d.title+' — '+(actual?'recorded receipts':'recorded reward terms')+'\nReceived: '+trunc(list(received),480)+'\nPromised: '+trunc(list(promised),480)+summary,refs:[ref(d),...received.slice(0,2).map(r=>r.source),...promised.slice(0,2).map(r=>r.source),...(s?[s.source]:[])],score:2+match(q.gs,docCorpus(d,rs)).score+focus.score*1.8};
 }
 const objs=rs.filter(x=>/^Objectives & Progress \/ (?:Objective checklist|Next steps)$/i.test(x.v.heading));
 if(!objs.length&&!s)return null;
 const text=[d.title+' — recorded status: '+(d.status||'Not documented'),s?trunc(s.body,520):'',...objs.slice(0,6).map(x=>trunc(x.body,270))].filter(Boolean).join('\n');
 return {text,refs:[ref(d),...(s?[s.source]:[]),...objs.slice(0,3).map(x=>x.source)],score:2+match(q.gs,docCorpus(d,rs)).score+focus.score*1.8};
}
async function relationAnswer(e,c,q){
 const named=explicitNames(e,c,q.n,['faction']);
 if(!named.length)return null;
 // Explicitly named relation endpoints only. A leadership comparison can
 // return an actual governance statement rather than assuming allied=command.
 if(named.length>=2){
  let matches=[];
  for(const a of named.slice(0,3))for(const b of named.slice(0,3))if(a.d.id!==b.d.id){
   const d=await e.fullDocument(a.d);
   for(const r of rows(d).filter(r=>r.kind==='relation')){
    const target=val(r.r,/^Related Entity$/i),status=val(r.r,/^Status$/i);
    if(!target||!status||!([b.d.title,...b.d.aliases].some(x=>normalize(x)===normalize(target))))continue;
    matches.push({text:d.title+' → '+b.d.title+': '+status+'\n'+trunc(val(r.r,/^Relationship Description$/i),430),source:r.source});
   }
   const rivals=field(d,'Stored rivals'),allies=field(d,'Stored allies');
   for(const [v,s] of [[rivals,'Rival'],[allies,'Allied']])if(v&&hasPhrase(normalize(v),normalize(b.d.title)))matches.push({text:d.title+' → '+b.d.title+': '+s+' (recorded field)',source:ref(d)});
  }
  if(matches.length)return result('Recorded faction relationships (direction shown):\n'+matches.map(x=>x.text).join('\n\n'),matches.map(x=>x.source),'lookup');
 }
 if(/\b(?:command|commanded|commands|control)\b/.test(q.n)){
  const d=await e.fullDocument(named[0].d);
  const all=rows(d).filter(x=>/^Current Overview|Significant Faction Activity/i.test(x.v.heading)&&/\b(?:command|commands|commanded|direct control|directly)\b/i.test(x.body));
  const best=all.sort((a,b)=>match(q.gs,b.body).score-match(q.gs,a.body).score)[0];
  if(best&&match(q.gs,best.body).hits>=1)return result(d.title+' — recorded command and governance:\n'+trunc(best.body,700),[best.source],'lookup',{subjects:[d.id],followUp:{intent:'describe',name:d.id,kinds:['faction']}});
 }
 return null;
}
function makeAnswer(d,x){return result(x.text,[...new Map(x.refs.map(r=>[r.id+'|'+r.anchor,r])).values()],'lookup',{subjects:[d.id],followUp:{intent:'describe',name:d.id,kinds:[d.kind]}});}
export async function extractEvidence(e,c,raw,prior=null,selected=null){
 const q=plan(raw);if(!q||!c)return null;
 if(q.op==='relation')return relationAnswer(e,c,q);
 // For extraction from a previously selected candidate, do not search again.
 // Otherwise reuse source hints, exact title hits and compact fields before
 // spending a single bounded posting lookup. Never read every full note.
 let ids=selected?[selected.id]:[];
 if(!selected){
  const hints=[...new Set([...(prior?.refs||[]).map(x=>x.id),...(prior?.evidence||[]).map(x=>x.ref?.id)])].filter(id=>q.targets.includes(e.docs.get(id)?.kind)&&e.docs.get(id)?.campaign===c);
  const named=explicitNames(e,c,q.n,q.targets).map(x=>x.d.id);
  const ranked=[...e.docs.values()].filter(d=>d.campaign===c&&q.targets.includes(d.kind)).map(d=>({d,m:match(q.gs,[d.title,d.summary,...Object.values(d.fields||{}),...Object.values(d.displayFields||{}),...(d.factPreview||[])].join(' '))})).filter(x=>x.m.hits>=2).sort((a,b)=>b.m.score-a.m.score);
  ids=[...new Set([...named,...ranked.filter(x=>x.d.factPreview?.length).slice(0,3).map(x=>x.d.id),...hints,...ranked.slice(0,2).map(x=>x.d.id)])].slice(0,4);
  if(ids.length<4&&typeof e.clueDocuments==='function'&&!(ranked[0]?.d.factPreview&&ranked[0].m.hits>=Math.max(2,Math.ceil(q.gs.length*.8)))){
   const more=await e.clueDocuments(q.gs,c,q.targets);
   ids=[...new Set([...ids,...more])].slice(0,4);
  }
  if(typeof e.clueDocuments!=='function'&&!ids.length)ids=[...e.docs.values()].filter(d=>d.campaign===c&&q.targets.includes(d.kind)).map(d=>({d,m:match(q.gs,docCorpus(d,rows(d)))})).sort((a,b)=>b.m.score-a.m.score).slice(0,4).map(x=>x.d.id);
 }
 const ds=selected?[selected]:await Promise.all(ids.map(id=>e.docs.get(id)).filter(d=>d?.campaign===c&&q.targets.includes(d.kind)).map(d=>e.fullDocument(d)));
 const candidates=[];
 for(const d of ds){
  if(!q.targets.includes(d.kind)||d.campaign!==c)continue;
  const rs=rows(d);if(!meaningful(q,d,rs))continue;
  if(q.op==='actor'){
   const ar=actorRows(e,c,d,rs,q);if(!ar.length)continue;
   if(ar.length>1&&ar[0].score-ar[1].score<1.3)continue;
   const x=ar[0];candidates.push({d,text:x.actor+' — recorded action:\n'+trunc(x.text)+'\nEvent/quest: '+d.title,refs:[x.source,ref(d)],score:x.score});
  }else if(q.op==='reason'){
   const found=reasonRows(d,rs,q),x=found[0];if(x){const other=found.find(y=>y!==x&&!x.text.includes(y.text)&&!y.text.includes(x.text)&&y.score>=x.score-2);candidates.push({d,text:d.title+' — recorded reason/context:\n'+trunc(x.text,650)+(other?'\n\nRelated recorded context: '+trunc(other.text,400):''),refs:[x.source,ref(d),...(other?[other.source]:[])],score:x.score});}
  }else if(q.op==='date'||q.op==='action'){
   const x=bestAction(d,rs,q);if(!x)continue;const date=field(d,'Dates');
   if(q.op==='date'&&!date)continue;
   candidates.push({d,text:d.title+(q.op==='date'?' — recorded event date: '+date:' — recorded action')+'\n'+trunc(x.text),refs:[x.source,ref(d)],score:x.score+(d.kind==='event'?.8:0)});
  }else if(q.op.startsWith('quest-')&&d.kind==='quest'){const x=questAnswer(d,rs,q);if(x)candidates.push({d,...x});}
 }
 candidates.sort((a,b)=>b.score-a.score);
 if(!candidates.length){
   if(!selected&&prior?.kind==='evidence'&&q.op==='actor'&&ds.length){
    const corpus=terms(ds.map(d=>docCorpus(d,rows(d))).join(' '));
    const unknown=q.gs.some(g=>!A.has(g.word)&&!FILLER.has(g.word)&&!has(g,corpus)&&g.word.length>=5);
    if(unknown)return result('I couldn’t confirm that specific action in the published records. Please include another name or detail.',[],'not-found');
   }
   return null;
 }
 // Close matches are not resolved by picking the first. An exact named
 // record is a stable discriminator; otherwise preserve the older evidence.
 const a=candidates[0],b=candidates[1];
 const exact=explicitNames(e,c,q.n,q.targets).some(x=>x.d.id===a.d.id&&x.name===normalize(a.d.title));
 if(b&&!exact&&a.score-b.score<1.2&&normalize(a.text.split(' — ')[0])!==normalize(b.text.split(' — ')[0])){
   if(q.op==='reason'&&a.d.kind==='event'&&b.d.kind==='event')return result('Recorded explanations from the matching events:\n'+trunc(a.text,600)+'\n\n'+trunc(b.text,600),[...a.refs,...b.refs],'lookup');
   return null;
 }
 if(q.op==='actor'){
   const actor=a.text.split(' — ')[0],same=candidates.filter(x=>x!==a&&x.text.split(' — ')[0]===actor&&a.score-x.score<3).slice(0,2);
   if(same.length){a.refs.push(...same.flatMap(x=>x.refs));a.text+='\nCorroborating recorded action: '+trunc(same[0].text.split('recorded action:\n')[1]||same[0].text,350);}
 }
 return makeAnswer(a.d,a);
}

export function rejectUnrelatedAction(raw,answer){
 const q=plan(raw);if(!q||q.op!=='actor'||answer?.kind!=='evidence')return answer;
 const text=[answer.text,...(answer.evidence||[]).flatMap(x=>[x.title,x.text])].join(' ');
 const near=terms(text);
 const missing=q.gs.filter(g=>!A.has(g.word)&&!FILLER.has(g.word)&&g.word.length>=5&&!has(g,near));
 // Avoid projecting an unrelated historical record in place of a question
 // about an unsupported distinctive object/action. The missing detail is
 // not asserted to be absent from the campaign, only unconfirmed here.
 if(missing.length)return result('I couldn’t find published evidence confirming the specific action. Please include another name or detail.',[],'not-found');
 return answer;
}
