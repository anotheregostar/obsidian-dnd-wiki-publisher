// Evidence-bound historical questions. Resolve a typed document first, then read
// its recorded fields or the event's own summary. No speculative fact synthesis.
import {normalize,ref,result,hasPhrase} from './engine.mjs';
const clean=s=>String(s||'').replace(/^(?:the|a|an|our) /,'').trim();
const route=(kind,facet,clue)=>({intent:'history-lookup',kind,facet,clue:clean(clue)});
export function parseHistorical(q){
 let m;
 if((m=/^what (?:is|was|s) (?:under|beneath) (.+)$/.exec(q)))return {intent:'field',name:clean(m[1]),field:'sub-locations',kinds:['location']};
 if((m=/^where (?:do|does|did) (.+?) operate from$/.exec(q)))return {intent:'field',name:clean(m[1]),field:'controlled locations',kinds:['faction']};
 if((m=/^(?:which|what) (?:group|faction|organization) (?:is|was) (.+?) loyal to$/.exec(q)))return {intent:'recorded-faction-loyalty',name:clean(m[1]),kinds:['faction']};
 if((m=/^(?:which|what) (?:faction|group|organization) (?:uses|used|controls|controlled|operates from) (.+?)(?: as (?:a|its|their) base)?$/.exec(q)))return {intent:'recorded-faction-control',name:clean(m[1])};
 if((m=/^(?:are|is) (.+?) (?:enemies|rivals|an enemy|a rival) of (.+)$/.exec(q)))return {intent:'recorded-faction-rival',name:clean(m[1]),target:clean(m[2])};
 if((m=/^who had (.+?) as (?:their|his|her) student$/.exec(q)))return {intent:'recorded-teacher',name:clean(m[1])};
 if((m=/^(?:which|what) (?:organization|faction|group) (?:runs|governs|rules) (.+)$/.exec(q)))return {intent:'recorded-location-rule',name:clean(m[1])};
 if(/^(?:show(?: me)?|what (?:is|s)|display) (?:the )?(?:most recent|latest|last) chapter$/.test(q))return {intent:'latest-chapter'};
 if((m=/^what (?:does|can) (.+?) (?:do|grant|allow)$/.exec(q))&&/\b(?:rod|wand|shield|ring|weapon|staff|boots|book|item|helm)\b/.test(m[1]))return {intent:'recorded-item-ability',name:clean(m[1]),kinds:['item']};
 if((m=/^which of (.+?) s relatives did we meet(?: and who are they)?$|^who (?:is|are) (.+?) s (?:family|relatives)$/.exec(q)))return {intent:'recorded-family',name:clean(m[1]||m[2])};
 if((m=/^(?:which|what) (?:location|place)(?: in (.+?))? (?:has|contains|keeps) (.+)$/.exec(q)))return {intent:'location-feature',clue:clean(m[2]),parent:m[1]||null};
 if((m=/^where can (?:we|i) find (?:the )?(.+?\b(?:village|settlement|town|building|tower|bridge|cave))$/.exec(q)))return {intent:'location-feature',clue:clean(m[1])};
 if((m=/^what (.+?\b(?:rod|wand|shield|ring|weapon|staff|boots|book|item|helm)) does$/.exec(q)))return {intent:'recorded-item-ability',name:clean(m[1]),kinds:['item']};
 if((m=/^who (?:sent|asked|told|commissioned) us to (.+)$|^who commissioned (?:our|the) (.+)$/.exec(q)))return route('quest','quest giver',m[1]||m[2]);
 if((m=/^what (?:are|were) (?:the )?(?:two|three|four|\d+) (?:places|locations) (.+?) (?:wanted|asked|told) us to (?:check|look|search)(?: for (.+))?$/.exec(q)))return route('quest','objective',[m[1],m[2]].filter(Boolean).join(' '));
 if((m=/^(?:list|show(?: me)?|what (?:are|were)) (?:the )?(?:goals|objectives) (?:for|of) (.+)$/.exec(q)))return route('quest','objective',m[1]);
 if((m=/^what (?:was|were|is|are) (?:the )?(?:quest )?(?:reward|rewards|payment) for (.+)$|^what (?:were|was) we promised for (.+)$/.exec(q)))return route('quest','reward',m[1]||m[2]);
 if((m=/^which quest (?:tells|told|asks|asked|requires|required|wants|wanted) us to (.+)$/.exec(q)))return route('quest','objective',m[1]);
 if((m=/^when did we (?:agree|promise) to (.+)$/.exec(q)))return route('quest','first assigned',m[1]);
 if((m=/^why are we (?:trying to|planning to|supposed to) (.+)$/.exec(q)))return route('quest','objective',m[1]);
 if((m=/^(?:what is|what s|whats|what was) (?:the )?(?:actual|main|primary) objective of (.+)$/.exec(q)))return route('quest','objective',m[1]);
 if((m=/^(?:what is|what was|what s|whats) (?:the )?location of (.+?\b(?:breakout|ambush|attack|discovery|battle|incident))$/.exec(q)))return route('event','location',m[1]);
 if((m=/^where did (.+?) (?:happen|occur|take place)$/.exec(q)))return route('event','location',m[1]);
 if((m=/^where was (.+?\b(?:rune circle|teleportation circle|ambush|incident|battle))(?: again)?$/.exec(q)))return route('event','location',m[1]);
 if((m=/^when did we (?:have|eat|see|spot|notice|first spot|first see|first notice|encounter) (.+)$/.exec(q)))return route('event','dates',m[1]);
 if((m=/^what happened (?:when|to) (.+)$/.exec(q))&&!/\b(?:last session|latest session|previous session|last time|we visited|we went to|it|that item|that thing)\b/.test(m[1]))return route('event','summary',m[1]);
 if((m=/^who (?:attacked|ambushed|wounded|killed|rescued|confirmed) (.+)$/.exec(q)))return route('event','summary',q.replace(/^who /,''));
 if((m=/^what (?:object|thing|item) turned out to be (.+)$/.exec(q)))return route('event','summary',m[1]);
 if((m=/^what did (.+?) (?:test|try|do|use|give) (.+?)(?: with)?$/.exec(q))&&!/\b(?:session|yesterday|last time|next steps|\d{4})\b/.test(q))return route('event','summary',m[1]+' '+m[2]);
 if((m=/^who did (.+?) (?:try|attempt) to (?:bring back to life|resurrect|revive)$/.exec(q)))return {intent:'resurrection-target',name:clean(m[1])};
 return null;
}
// General morphology and synonyms, not campaign-specific question/answer pairs.
const MORPH={recovering:'recover',recovered:'recover',retrieval:'recover',retrieve:'recover',retrieving:'recover',secure:'recover',secured:'recover',securing:'recover',protecting:'protect',protected:'protect',protection:'protect',routes:'route',investigation:'investigate',investigating:'investigate',investigated:'investigate',books:'book',tome:'book',tomes:'book',caches:'cache',flowers:'flower',bringing:'bring',putting:'place',placing:'place',sent:'send',commissioned:'commission',commissioning:'commission',cursed:'curse',curses:'curse',woke:'awake',awakened:'awake',awakening:'awake',awaken:'awake',wakes:'awake',waking:'awake',resurrection:'resurrect',resurrected:'resurrect',restore:'resurrect',restored:'resurrect',restoring:'resurrect',revive:'resurrect',revived:'resurrect',spot:'sight',spotted:'sight',sighting:'sight',glimpse:'sight',glimpsed:'sight',noticed:'sight',sewers:'sewer',attacked:'attack',attacks:'attack',assault:'attack',ambushed:'attack',ambush:'attack',ambushes:'attack',wounded:'wound',confirmed:'confirm',confirming:'confirm',testing:'test',tests:'test',tested:'test',looted:'loot',looting:'loot',remains:'remain', kobolds:'kobold',bound:'bind',bindings:'bind',reciprocity:'reciprocate'};
const STOP=new Set('a an the of for to and or is are was were be been being has have had do did does we us our they them it its their who what when where why which how with at in on by some any about as s before after then first last again now current old strange something thing object get got getting trying try wanted asked told check check up out down into during supposed name quest objective reward promised goals find see saw turn turned went go back life agree agreed bring took take way speak talk meet actual really just doing happened happen occur'.split(' '));
const terms=s=>[...new Set(normalize(s).split(' ').filter(w=>w&&!STOP.has(w)).map(w=>MORPH[w]||w))];
const set=s=>new Set(terms(s));
const cover=(ts,ss)=>ts.filter(t=>ss.has(t)).length;
const valid=v=>v&&String(v).trim()&&!/^\[?(unknown|unavailable|not recorded|not specified)\]?$/i.test(String(v).trim());
const field=(d,k)=>Object.entries(d.fields||{}).find(([label])=>normalize(label)===normalize(k));
const excerpt=(s,max=860)=>String(s||'').trim().slice(0,max);
const text=s=>s?.display||s?.text||'';
function score(d,tokens,facet,kind){
 const title=set(d.title),summary=set(d.summary),fv=Object.values(d.fields||{}).join(' ');
 let bodies=kind==='event'?(d.sections||[]).filter(s=>/^(?:Event Summary|Consequences and Significance|Event Timeline)$/i.test(s.heading)).map(s=>s.text||'').join(' '):'';
 const all=set([d.title,d.summary,fv,bodies].join(' '));
 const hits=cover(tokens,all), titleHits=cover(tokens,title),sumHits=cover(tokens,summary);
 // Every recognized fact clue is needed, unless an explicit single-title match
 // exists. Require >=2 independent terms for inferred topic matching.
 if(hits<tokens.length)return null;
 if(tokens.length<2&&!titleHits)return null;
 return {d,score:titleHits*5+sumHits*2+hits+Number(Boolean(field(d,facet))),hits,titleHits};
}
function makeChoice(e,found,r){
 const choices=found.map(x=>({d:x.d,reason:x.d.summary||'Published matching '+r.kind}));
 const a=e.clarification(choices,r.clue,choices.length===1).error;
 const next=r.facet==='summary'?{intent:'section',section:'event-summary',kinds:['event']}:{intent:'field',field:r.facet,kinds:[r.kind]};
 return {...a,pending:{slot:'name',route:next,choices:a.choices}};
}
function fieldAnswer(e,d,facet){
 const f=field(d,facet);
 if(!f||!valid(f[1]))return result(d.title+' — '+facet+': not documented in the published note.',[ref(d)],'not-found');
 const val=d.displayFields?.[f[0]]||f[1];
 const caveat=facet==='reward'?' (Recorded offered/assigned reward; not proof of receipt.)':facet==='first assigned'?' (Recorded quest assignment date, not a separate transcript-confirmed agreement.)':'';
 return result(d.title+' — '+f[0]+':\n'+val+'\n'+caveat,[ref(d)],'lookup',{subjects:[d.id],followUp:{intent:'field',field:facet,kinds:[d.kind],name:d.id}});
}
export async function executeHistorical(e,r,c){
 if(r.intent==='recorded-family'){
  let a=e.naturalChoose(r.name,c,['npc','player']);
  if(a.error){const first=[...e.docs.values()].filter(d=>d.campaign===c&&['npc','player'].includes(d.kind)&&normalize(d.title).split(' ')[0]===normalize(r.name));if(first.length===1)a={d:first[0]};else return a.error;}
  const related=[...e.docs.values()].filter(d=>d.campaign===c&&d.id!==a.d.id&&['npc','player'].includes(d.kind)&&['son','daughter','father','mother','brother','sister','spouse','cousin','parent','child','wife','husband'].some(k=>hasPhrase(normalize(field(d,'Titles')?.[1]),k+' of '+normalize(a.d.title))));
  if(!related.length)return result('No explicit family titles matching '+a.d.title+' were found in the published records.',[ref(a.d)],'not-found');
  return result('Recorded family connections to '+a.d.title+' (not proof of a particular encounter):\n'+related.map(d=>'• '+d.title+' — '+(d.displayFields?.Titles||field(d,'Titles')?.[1])).join('\n'),[...related.map(d=>ref(d)),ref(a.d)]);
 }
 if(r.intent==='resurrection-target'){
  const f=e.naturalChoose(r.name,c,['faction']);if(f.error)return f.error;
  const candidates=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='npc'&&hasPhrase(normalize(field(d,'Affiliations')?.[1]),normalize(f.d.title))&&/deceased|dead/i.test((d.status||'')+' '+(d.summary||'')));
  if(candidates.length>8)return result('There are multiple recorded candidates. Give me another clue.',[ref(f.d)],'ambiguous');
  const matches=[];
  for(const d0 of candidates){
   const d=await e.fullDocument(d0),sec=d.sections.find(s=>/current overview/i.test(s.heading)&&/\b(?:resurrect|resurrection|restore (?:her|him|them) to life|bring (?:her|him|them) back to life)\b/i.test(s.text));
   if(sec)matches.push({d,s:sec});
  }
  return matches.length===1?result(matches[0].d.title+' — the published profile records the attempt to restore this person to life.\n'+excerpt(text(matches[0].s),750),[ref(matches[0].d,matches[0].s),ref(f.d)]):result('I could not establish one resurrection target from the published faction and NPC profiles.',[ref(f.d)],'not-found');
 }
 if(r.intent==='location-feature'){
  const tokens=terms(r.clue);if(tokens.length<2)return result('What feature do you remember about the location?',[],'ambiguous');
  const ev=await e.evidence(r.clue,c,['location'],{maxNotes:8});
  const ids=[...new Set((ev.evidence||[]).map(x=>x.ref.id))].slice(0,8);
  const docs=await Promise.all(ids.map(id=>e.docs.get(id)).filter(d=>d?.campaign===c&&d.kind==='location').map(d=>e.fullDocument(d)));
  let matches=docs.filter(d=>{
   if(r.parent&&!hasPhrase(normalize(field(d,'Contained in')?.[1]),normalize(r.parent)))return false;
   const evidence=[d.title,d.summary,...Object.values(d.fields||{}),...d.sections.filter(s=>/Current Overview|General Overview|Physical Features/.test(s.heading)).map(s=>s.text)].join(' ');
   return cover(tokens,set(evidence))===tokens.length;
  });
  // A requested settlement type should apply to the candidate itself, not
  // to a region which merely mentions a settlement in its narrative.
  const subtype=normalize(r.clue).split(' ').at(-1);
  if(['village','settlement','town','building','tower','bridge','cave'].includes(subtype)){
    const typed=matches.filter(d=>[field(d,'Subtype')?.[1],field(d,'Size / scope')?.[1],d.title].some(v=>hasPhrase(normalize(v),subtype)));
    if(typed.length)matches=typed;
  }
  if(matches.length>1){const a=e.clarification(matches.map(d=>({d,reason:d.summary})),'feature').error;return {...a,pending:{slot:'name',route:{intent:'where',kinds:['location']},choices:a.choices}};}

  if(matches.length!==1)return result('I couldn’t confirm a published location matching that feature.',[],'not-found');
  const d=matches[0];
  return result(d.title+' — '+d.summary+'\n'+['Contained in','Resources','Known factions'].map(k=>field(d,k)).filter(f=>f&&valid(f[1])).map(f=>f[0]+': '+(d.displayFields?.[f[0]]||f[1])).join('\n'),[ref(d)]);
 }
 if(r.intent==='recorded-faction-control'){
  const loc=e.naturalChoose(r.name,c,['location']);if(loc.error)return loc.error;
  const target=normalize(loc.d.title),ds=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='faction'&&hasPhrase(normalize(field(d,'Controlled locations')?.[1]),target));
  return ds.length?result(loc.d.title+' — factions that explicitly list this as a controlled location:\n'+ds.map(d=>'• '+d.title).join('\n')+'\nThis is not necessarily an exclusive base or owner.',[ref(loc.d),...ds.map(d=>ref(d))]):result('No faction explicitly lists '+loc.d.title+' as a controlled location.',[ref(loc.d)],'not-found');
 }
 if(r.intent==='recorded-faction-loyalty'){
  const a=e.naturalChoose(r.name,c,['faction']);if(a.error)return a.error;
  const d=await e.fullDocument(a.d),f=field(d,'Stored allies');
  if(!f||!valid(f[1]))return result(d.title+' — no explicit stored allies or allegiance are recorded.',[ref(d)],'not-found');
  return result(d.title+' — recorded allies: '+(d.displayFields?.[f[0]]||f[1])+'\n'+d.summary+'\nAn alliance is not necessarily a statement of command or loyalty.',[ref(d)]);
 }
 if(r.intent==='recorded-faction-rival'){
  const a=e.naturalChoose(r.name,c,['faction']),b=e.naturalChoose(r.target,c,['faction']);
  if(a.error||b.error)return a.error||b.error;
  const edges=[[a.d,b.d],[b.d,a.d]].filter(([x,y])=>hasPhrase(normalize(field(x,'Stored rivals')?.[1]),normalize(y.title)));
  return edges.length?result('Recorded faction rivalries (direction shown):\n'+edges.map(([x,y])=>x.title+' → '+y.title+': rival').join('\n'),[ref(a.d),ref(b.d)]):result('No explicit recorded rival status was found; cannot infer that they are enemies.',[ref(a.d),ref(b.d)],'not-found');
 }
 if(r.intent==='recorded-teacher'){
  const student=e.naturalChoose(r.name,c,['npc','player']);if(student.error)return student.error;
  const names=[student.d.title,...student.d.aliases].map(normalize);
  const ds=[...e.docs.values()].filter(d=>d.campaign===c&&['npc','player'].includes(d.kind)&&names.some(n=>hasPhrase(normalize(field(d,'Titles')?.[1]),'teacher of '+n)||hasPhrase(normalize(field(d,'Titles')?.[1]),'mentor of '+n)));
  return ds.length?result('Published teacher/mentor titles for '+student.d.title+':\n'+ds.map(d=>'• '+d.title+' — '+(d.displayFields?.Titles||field(d,'Titles')?.[1])).join('\n'),[...ds.map(d=>ref(d)),ref(student.d)]):result('No explicit teacher or mentor title was found for '+student.d.title+'.',[ref(student.d)],'not-found');
 }
 if(r.intent==='recorded-location-rule'){
  const target=e.naturalChoose(r.name,c,['location']);if(target.error)return target.error;
  const d=await e.fullDocument(target.d);
  const f=field(d,'Ruling power');if(f&&valid(f[1]))return fieldAnswer(e,d,'ruling power');
  for(const s of d.sections.filter(s=>/Current Overview|General Overview/.test(s.heading))){
   const sentence=(s.text||'').split(/(?<=[.!?])\s+/).find(t=>/\b(?:ruled|governed|administered|managed|controlled) by\b/i.test(t));
   if(sentence)return result(d.title+' — recorded governance:\n'+sentence,[ref(d,s)]);
  }
  return result('No governing authority is explicitly recorded for '+d.title+'.',[ref(d)],'not-found');
 }
 if(r.intent==='latest-chapter'){
  const latest=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='sessionsummary'&&d.date).sort((a,b)=>b.date.localeCompare(a.date))[0];if(!latest)return result('No published session is recorded.',[],'not-found');
  const list=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='chapter');
  if(list.length>12)return result('Please select a chapter or date; too many candidates to confirm safely.',[],'ambiguous');
  const docs=await Promise.all(list.map(d=>e.fullDocument(d)));
  const matched=docs.filter(d=>d.sections.some(s=>s.date===latest.date&&/^Significant scenes/i.test(s.heading)));
  if(matched.length!==1)return result('The most recent published session is '+latest.date+', but I could not establish a unique chapter.',[ref(latest)],'not-found');
  const d=matched[0];return result(d.title+' — chapter containing the latest published session ('+latest.date+').',[ref(d),ref(latest)]);
 }
 if(r.intent==='recorded-item-ability'){
  const a=e.naturalChoose(r.name,c,['item']);if(a.error)return a.error;const d=await e.fullDocument(a.d);
  const ss=d.sections.filter(s=>/^(?:Abilities and Properties|Overview \/ Item Abilities|Item Abilities)/i.test(s.heading));
  if(!ss.length)return result(d.title+' — no published abilities section. '+(d.summary||''),[ref(d)],'not-found');
  return result(d.title+' — '+(d.summary||'')+'\nRecorded abilities/identification:\n'+ss.slice(0,2).map(text).join('\n'),ss.slice(0,2).map(s=>ref(d,s)));
 }
 const tokens=terms(r.clue);if(!tokens.length)return result('Which '+r.kind+' did you mean? Give me its name or another detail.',[],'ambiguous');
 const all=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind===r.kind);
 // An exact published title is safe; never let inferred keywords override it.
 const exact=e.naturalChoose(r.clue,c,[r.kind]);
 let candidates=[];
 if(!exact.error&&['canonical','alias'].includes(exact.match))candidates=[{d:await e.fullDocument(exact.d),score:999}];
 else if(r.kind==='quest'){
  candidates=all.map(d=>score(d,tokens,r.facet,r.kind)).filter(Boolean);
 }else{
  // Segment catalogs have no event summaries. Resolve a bounded set using
  // both title clues and existing checksum-scoped evidence retrieval.
  const titles=all.map(d=>({d,hits:cover(tokens,set(d.title))})).filter(x=>x.hits>=Math.min(2,tokens.length)).sort((a,b)=>b.hits-a.hits).slice(0,8).map(x=>x.d);
  const ev=await e.evidence(r.clue,c,['event'],{maxNotes:8});
  const ids=[...new Set([...titles.map(d=>d.id),...(ev.evidence||[]).map(x=>x.ref.id)])].slice(0,12);
  const docs=await Promise.all(ids.map(id=>e.docs.get(id)).filter(d=>d?.campaign===c&&d.kind==='event').map(d=>e.fullDocument(d)));
  candidates=docs.map(d=>score(d,tokens,r.facet,r.kind)).filter(Boolean);
 }
 candidates.sort((a,b)=>b.score-a.score||a.d.title.localeCompare(b.d.title));
 if(!candidates.length)return result('I couldn’t confirm a published '+r.kind+' matching those details. Can you give me the title or another clue?',[],'not-found');
 if(candidates.length>1&&candidates[0].score-candidates[1].score<5)return makeChoice(e,candidates.slice(0,6),r);
 const d=await e.fullDocument(candidates[0].d);
 if(r.facet!=='summary')return fieldAnswer(e,d,r.facet);
 const secs=(d.sections||[]).filter(s=>/^Event Summary$/i.test(s.heading));
 // Prefer a short source passage with the requested clue terms. This is a
 // quotation/summary from the note, not an invented answer to a causal query.
 const summary=d.summary||'';
 const passages=[...(summary?[{s:secs[0],text:summary}]:[]),...secs.map(s=>({s,text:text(s)}))];
 const hit=passages.map(p=>({...p,n:cover(tokens,set(p.text))})).sort((a,b)=>b.n-a.n||a.text.length-b.text.length)[0];
 if(!hit||hit.n<Math.max(1,tokens.length-1))return result('I found '+d.title+', but its event summary does not confirm the requested details. Open the linked record for context.',[ref(d,secs[0])],'not-found');
 const parts=hit.text.split(/(?<=[.!?])\s+/);
 const subjectTerms=tokens.filter(t=>!['pack','the'].includes(t));
 const windows=parts.flatMap((_,i)=>[1,2,3].map(n=>({t:parts.slice(i,i+n).join(' ').trim(),i,n}))).filter(x=>x.t.length<=860);
 windows.sort((a,b)=>cover(subjectTerms,set(b.t))-cover(subjectTerms,set(a.t))||cover(tokens,set(b.t))-cover(tokens,set(a.t))||a.n-b.n||a.i-b.i);
 const source=hit.text.length<=860?hit.text:(windows[0]?.t||hit.text);

 return result(d.title+' — recorded event account:\n'+excerpt(source)+'\n'+[field(d,'Dates'),field(d,'Location')].filter(f=>f&&valid(f[1])).map(f=>f[0]+': '+f[1]).join('\n'),[ref(d,hit.s)],'lookup',{subjects:[d.id],followUp:{intent:'section',section:'event-summary',name:d.id,kinds:['event']}});
}
