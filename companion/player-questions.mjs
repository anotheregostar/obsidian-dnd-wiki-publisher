// Additional player-facing question families. All aggregates use the same
// revision-bound published records as the existing single-note lookups.
import {shortName} from './reply-layouts.mjs';
import {normalize,result,ref,hasPhrase} from './engine.mjs';
import {sessionDate} from './natural-language.mjs';
const short=(s,n=260)=>String(s||'').length>n?String(s).slice(0,n-1)+'…':String(s||'');
const unique=a=>[...new Set(a)];
const val=(r,label)=>r.fields?.find(f=>normalize(f.label)===normalize(label))?.value||'';
const noRecord=s=>!s||/^(?:none recorded\.?|no matching entries recorded[^.]*\.?|no checklist objectives recorded\.?|\[unknown\]|\[unavailable\])$/i.test(s.trim());
const sections=(d,re)=>d.sections.filter(s=>re.test(s.heading));
const first=(d,re)=>sections(d,re)[0];
const render=(d,re)=>d.renderers?.find(r=>re.test(r.heading));
const present=s=>s?.display||s?.text||'';
const extract=(doc,re)=>sections(doc,re).map(present).filter(t=>!noRecord(t)).join('\n\n');
const route=(intent,params={})=>({intent,...params});
const clean=s=>s.replace(/^(?:the|a|an) /,'').trim();
export function parsePlayerQuestion(q){
 let m;
 if(/^(?:what should we (?:do|focus on|work on) next|what do we (?:need|have) to do next|what s next(?: for (?:us|the party))?|whats next(?: for us)?|what are (?:our|the) next steps|what (?:is|are) (?:our|the) priorities|what should we do (?:tonight|this session|at the next session)|(?:give me |show me )?(?:a |the )?(?:quick |next session |pre session |session )?briefing(?: before (?:tonight s game|the next session|we play))?|(?:prep|prepare) me for (?:tonight s game|the next session|our next session)|catch me up)$/.test(q))return route('briefing');
 if(/^(?:(?:what|which) (?:are (?:our|the) )?(?:open|active|unfinished|outstanding|remaining) quests|show(?: me| us)? (?:our|the) active quests|show(?: me| us)? active quests|(?:what|which) quests (?:are still active|are still open|are we still working on|do we still have)|what missions (?:are left|remain|are active))$/.test(q))return route('quest-cards');
 if(/^(?:what|which) (?:leads|clues|loose ends|mysteries|unresolved threads|questions)(?: (?:haven t|have not) we investigated| (?:haven t|have not) we followed up(?: on)?| (?:are|remain) (?:open|unresolved|unanswered|outstanding)| do we still have| are left)?$|^(?:show|list)(?: me| us)? (?:our|the) (?:unresolved|open|outstanding) (?:leads|threads|mysteries)$|^what (?:still needs|needs) investigating$/.test(q))return route('handoff',{facet:'leads'});
 if(/^(?:who (?:were|are) we (?:supposed|meant|planning) to (?:meet|contact|talk to)(?: and where)?|who do we (?:need|have) to (?:meet|contact|talk to)(?: and where)?|where (?:were|are) we supposed to go|what (?:appointments|meetings|contacts) (?:are planned|are coming up|do we have)|where do we (?:need|have) to go next)$/.test(q))return route('handoff',{facet:'meetings'});
 if(/^(?:what (?:promises|commitments|obligations|agreements) (?:have we made|did we make|do we have|are outstanding|are still outstanding)|what have we (?:promised|agreed) to do|what did we (?:promise|agree) to do|what do we owe(?: anyone)?)$/.test(q))return route('handoff',{facet:'promises'});
 if(/^(?:what|which) (?:quest )?(?:rewards?|payments?) (?:are (?:we )?(?:still )?owed(?: to us)?|have we (?:not|never) (?:collected|received)|are outstanding|remain (?:unpaid|unclaimed|outstanding))$|^(?:what|which) (?:rewards?|payments?) (?:are we still waiting for|can we claim)$|^what (?:gold|money) (?:are we owed|is owed to us)$/.test(q))return route('reward-review');
 if(/^(?:who (?:has|holds|owns|is carrying) (?:each|all(?: of)? (?:the|our)) (?:magic(?:al)? )?items?|show(?: me| us)? (?:the )?(?:item|loot) (?:holders|ownership|custody)|(?:list|show)(?: me| us)? (?:all )?(?:magic(?:al)? )?items and (?:their |the )?holders)$/.test(q))return route('item-holders');
 if(/^(?:what|which) (?:items|loot|treasure|magic items) (?:did we (?:acquire|obtain|pick up|gain|find|get|receive)|have we acquired) (?:in (?:the )?)?(?:last|latest|most recent|previous) session$/.test(q))return route('acquired');
 m=/^(?:what happened|what have i missed|what did i miss|catch me up|bring me up to speed|summari[sz]e what happened) (?:since|after) (?:i last played|my last session|i was last here|i missed a session)$|^(?:i missed (?:a few sessions|some sessions|the last session)|what have i missed|what did i miss)$/.exec(q);
 if(m)return q==='i missed the last session'?route('session',{facet:'recap'}):route('catchup');
 m=/^(?:what happened|what have i missed|what did i miss|catch me up|bring me up to speed|summari[sz]e what happened) (?:since|after) (.+)$/.exec(q);
 if(m&&sessionDate(m[1]))return route('catchup',{date:m[1]});
 if(/^(?:what changed|what s changed|whats changed|what was different|compare (?:the )?(?:events|progress)) (?:between|in) (?:the )?(?:last|latest|most recent) (?:two|2) sessions$|^compare (?:the )?(?:last|latest|most recent) (?:two|2) sessions$|^what changed since (?:our|the) previous session$/.test(q))return route('compare-sessions');
 m=/^(?:what happened (?:the |our )?last time (?:we|the party) (?:spoke|talked|met|saw|encountered)(?: (?:to|with))?|what did (?:we|the party) (?:learn|discuss) (?:the )?last time (?:we|the party) (?:spoke|talked|met)(?: (?:to|with))?|remind me of (?:our|the) last (?:meeting|encounter) with) (.+)$/.exec(q);
 if(m)return route('last-contact',{name:clean(m[1])});
 m=/^(?:have (?:we|the party) (?:ever )?(?:been|gone|travelled|traveled|visited)(?: to)?|did (?:we|the party) (?:ever )?visit|when did (?:we|the party) (?:last |first )?visit|what (?:happened|did we do) (?:when|the last time) we (?:visited|went to)) (.+?)(?: before)?$/.exec(q);
 if(m)return route('visit',{name:clean(m[1])});
 m=/^(?:show(?: me| us)?|give(?: me| us)?|display|list|pull up|what (?:is|s|are)) (?:the |our )?(?:relationship graph|relationship map|connection graph|network) (?:of|for|around) (.+)$|^(?:show(?: me| us)?|display|pull up) (.+?) s (?:relationship graph|relationship map|connections)$/.exec(q);
 if(m)return route('graph',{name:clean(m[1]||m[2])});
 m=/^(?:show(?: me| us)?|send(?: me| us)?|give(?: me| us)?|display|pull up) (?:a |the )?(?:map or picture|picture or map|maps|map) (?:of|for) (.+)$|^(?:show(?: me| us)?|display) (.+?) s map$/.exec(q);
 if(m)return route('map',{name:clean(m[1]||m[2])});
 m=/^(?:show(?: me| us)?|display|list|pull up) (.+?) s (timeline|journal|journal entry) (?:for|on|from) (.+)$|^(?:show(?: me| us)?|display|list|pull up) (?:the )?(timeline|journal|journal entry) (?:of|for) (.+?) (?:on|from) (.+)$/.exec(q);
 if(m){const name=clean(m[1]||m[5]),f=m[2]||m[4],when=m[3]||m[6],latest=/^(?:the )?(?:last|latest|most recent|previous) session$|^last time$/.test(when);
  if(latest||sessionDate(when))return f==='timeline'?route('profile-view',{name,facet:'timeline',date:latest?'latest':when}):route('journal',{name,date:latest?null:when});
 }
 m=/^(?:show(?: me| us)?|give(?: me| us)?|display|list|pull up|what (?:is|s|are)) (?:the )?(?:character |pc )?(timeline|journal entries|journals|latest journal entries|recent journal entries|latest journal|most recent journal|recent journal|backstory) (?:of|for) (.+)$|^(?:show(?: me| us)?|give(?: me| us)?|display|list|pull up|what (?:is|s|are)) (.+?) s (timeline|journal entries|journals|latest journal entries|recent journal entries|latest journal|most recent journal|recent journal|backstory)$/.exec(q);
 if(m){const f=m[1]||m[4];return route('profile-view',{name:clean(m[2]||m[3]),facet:f==='timeline'?'timeline':f==='backstory'?'backstory':/^(?:latest|most recent|recent) journal$/.test(f)?'latest-journal':'journals'});}
 m=/^(?:what do we know about|what are|show(?: me)?) (.+?) s (?:powers|abilities|properties)$/.exec(q);
 if(m)return route('section',{name:clean(m[1]),kinds:['item'],section:'abilities'});
 m=/^(?:who was|who is) (?:the )?(?:guy|man|woman|person|npc|character) (?:we (?:met|saw|encountered|spoke to|talked to) )?(?:in|at|near) (.+)$/.exec(q);
 if(m)return route('location-people',{name:clean(m[1])});
 m=/^(?:who (?:is|was)|do we know) (?:the )?(?:guy|man|woman|person|npc|character|someone) (?:with|wearing|who had|who was wearing|who said|who told us) (.+)$/.exec(q);
 if(m)return route('identify',{clue:m[1]});
 if(/^(?:what happened|recap|summary|what was the session about|tell me what happened)$/.test(q))return route('session-clarify');
 if(/^(?:what|which) (?:items|loot|treasure) (?:were (?:acquired|found|received)|did (?:we|the party) (?:acquire|receive|pick up|get)) (?:last time|in the last session)$/.test(q))return route('acquired');
 if(/^(?:what are we doing next|what should i know before (?:our next session|tonight s game)|how should we prepare for (?:the next session|tonight)|help me prepare for (?:the next session|tonight s game)|(?:give|send)(?: me| us) (?:a |the )?session prep|what is our plan for (?:next session|tonight))$/.test(q))return route('briefing');
 if(/^(?:what (?:are|were) (?:our|the) (?:unfinished|unfollowed|unresolved) leads|what leads have we yet to (?:follow|investigate)|which (?:leads|loose ends) (?:haven t|have not) been resolved|what mysteries are still open|what clues still need investigating)$/.test(q))return route('handoff',{facet:'leads'});
 if(/^(?:what rewards (?:haven t|have not) we (?:collected|claimed|received)(?: yet)?|who still owes us (?:gold|money|rewards)|which rewards haven t been paid|are we owed any rewards)$/.test(q))return route('reward-review');
 if(/^(?:what (?:deals|agreements|promises) (?:did we agree to|have we made|are we committed to)|what did we say we would do|what errands did we promise to do)$/.test(q))return route('handoff',{facet:'promises'});
 if(/^(?:where (?:and when )?are we supposed to meet|who do we owe a visit to|who are we meeting next|where are we going next)$/.test(q))return route('handoff',{facet:'meetings'});
 if(/^(?:show|list)(?: me| us)? (?:all |our |the )?(?:items|gear) (?:with|and) (?:their )?(?:owners|holders|custody)$/.test(q))return route('item-holders');
 m=/^(?:show|display|pull up)(?: me| us)? (.+?) (?:character )?(timeline|journals|recent journals|latest journals|journal entries|latest journal entries)$/.exec(q);
 if(m)return route('profile-view',{name:clean(m[1]),facet:m[2].includes('timeline')?'timeline':'journals'});
 if(/^(?:what (?:has|s) changed since last session|how do (?:the )?last two sessions compare|compare our last two sessions)$/.test(q))return route('compare-sessions');
 if(/^(?:i missed last session|i was away last session|i wasn t at the last session)$/.test(q))return route('session',{facet:'recap'});
 if(/^(?:give me a catch up|i haven t played in a while|i ve missed some sessions|i missed a few sessions what happened)$/.test(q))return route('catchup');
 if(/^(?:(?:what|which) )?contacts$/.test(q))return route('topic-clarify',{facet:'contacts'});
 if(/^(?:planned contacts|planned meetings|upcoming meetings)$/.test(q))return route('handoff',{facet:'meetings'});
 if(/^(?:people we met last session|last session contacts|last session npcs)$/.test(q))return route('session',{facet:'npcs'});
 if(/^(?:quests|what quests|which quests)$/.test(q))return route('topic-clarify',{facet:'quests'});
 if(/^(?:active quests|open quests|unfinished quests)$/.test(q))return route('quest-cards');
 if(/^completed quests$/.test(q))return route('quest-list',{status:'Completed'});
 if(/^(?:rewards|what rewards|which rewards|loot)$/.test(q))return route('topic-clarify',{facet:'rewards'});
 if(/^(?:reward review|promised and received rewards)$/.test(q))return route('reward-review');
 if(/^(?:last session loot|loot last session)$/.test(q))return route('session',{facet:'loot'});
 if(/^(?:inventory|item holders|what items|which items)$/.test(q))return route('topic-clarify',{facet:'items'});
 if(/^all item holders$/.test(q))return route('item-holders');
 if(/^party inventory$/.test(q))return route('inventory',{name:null});
 // Recognize missing subjects explicitly; structured pending slot is filled
 // by the next answer rather than storing the user's raw utterance.
 if(/^(?:what (?:is|s) (?:the )?status|status|quest status|what s the quest status)$/.test(q))return route('missing-subject',{operation:'status'});
 if(/^(?:show(?: me| us)? (?:the )?relationship graph|relationship graph)$/.test(q))return route('missing-subject',{operation:'graph'});
 if(/^(?:show(?: me| us)? (?:a |the )?map|map)$/.test(q))return route('missing-subject',{operation:'map'});
 if(/^(?:show(?: me| us)? (?:the )?timeline|timeline)$/.test(q))return route('missing-subject',{operation:'profile-view',facet:'timeline'});
 return null;
}
export const PLAYER_ROUTE_KINDS={'last-contact':['npc','player'],'visit':['location'],'graph':['npc','player','faction'],'profile-view':['npc','player'],'map':['location']};
const sessions=(e,c)=>[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='sessionsummary'&&d.date).sort((a,b)=>b.date.localeCompare(a.date));
const quests=(e,c,active=false)=>[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='quest'&&(!active||normalize(d.status)==='active')).sort((a,b)=>a.title.localeCompare(b.title));
const field=(label,value)=>({label,value:short(value,750)});
function card(title,description,records,refs){return result(description,refs,'lookup',{cards:{title,ref:refs[0],records,detailStyle:'player-review'}});}
const row=(title,fields,links=[])=>({title,fields:fields.filter(f=>f.value),links});
function handoffRows(d,facet){
 const h=first(d,/^5\. Session Handoff$/i),mysteries=render(d,/Session Handoff \/ Unresolved Threads/i);
 const rows=[],native=render(d,/^5\. Session Handoff$/i);
 const open=/^(?:open|pending|unresolved|active)$/i;
 const applies=text=>facet==='meetings'?/\b(?:meet|contact|speak|talk|visit|follow up|delivery|deliver|go to|journey|return)\b/i.test(text):facet==='promises'?/\b(?:promise|agree|arrang|deliver|return|bring|follow up|owed|commit|obligation)\w*/i.test(text):true;
 for(const r of native?.records||[]){
  const status=val(r,'Status'),summary=val(r,'Summary')||r.title;
  if(!open.test(status)||!applies(summary))continue;
  rows.push({record:row('Recorded next step',[field('Summary',summary),field('Status',status),field('Related thread',val(r,'Related thread'))],r.links||[]),source:ref(d,native)});
 }
 if(!native&&h&&!noRecord(h.text)){
  // Exact published numbered handoff entries. Only explicit open/pending
  // status qualifies; historical absence is never treated as resolution.
  for(const part of h.text.split(/\b\d{2}\s+Recorded entry\s+Summary:\s*/).slice(1)){
   const m=/^([\s\S]*?)\s+Status:\s*(open|pending|unresolved|active)\b/i.exec(part);
   if(!m)continue;
   const text=m[1].trim();
   // Meeting/promise matches are cues, not new factual classifications.
   if(facet==='meetings'&&!/\b(?:meet|contact|speak|talk|visit|follow up|delivery|deliver|go to|journey|return)\b/i.test(text))continue;
   if(facet==='promises'&&!/\b(?:promise|agree|arrang|deliver|return|bring|follow up|owed|commit|obligation)\w*/i.test(text))continue;
   rows.push({record:row('Recorded next step',[field('Summary',text),field('Status',m[2])]),source:ref(d,h)});
  }
 }
 if(facet==='leads'||facet==='briefing')for(const r of mysteries?.records||[]){
  const status=val(r,'Status')||(/^Open(?=[A-Z])/.test(r.title)?'open':'');
  if(!open.test(status))continue;
  const question=val(r,'Question')||val(r,'The question');
  if(question)rows.push({record:row(r.title.replace(/^Open(?=[A-Z])/,'').trim(),[field('Status',status),field('Question',question)],r.links||[]),source:ref(d,mysteries)});
 }
 return rows;
}
async function planning(e,c,facet,brief=false){
 const ds=sessions(e,c);if(!ds.length)return result('No dated published session summary was found.',[],'not-found');
 const d=await e.fullDocument(ds[0]),rs=handoffRows(d,brief?'briefing':facet);
 if(brief){
  const last=render(d,/Session Highlights/i)||render(d,/Key Events/i);
  if(last?.records.length)rs.unshift({record:row('Where we left off',[field('Latest recorded highlights',last.records.slice(0,4) .map(x=>'• '+x.title).join('\n')),field('Session',d.date)]),source:ref(d,last)});
 }
 const qs=quests(e,c,true);const includeQuests=brief||facet==='leads'||facet==='meetings'||facet==='promises';
 if(includeQuests){
  const selected=await Promise.all(qs.slice(0,8).map(q=>e.fullDocument(q)));
  for(const q of selected){
   const section=first(q,/^Objectives & Progress \/ Next steps$/i)||first(q,/Unresolved Questions & Objectives/i);
   const raw=present(section)||q.displayFields?.Objective||q.fields.Objective||'';
   if(noRecord(raw))continue;
   if(facet==='meetings'&&!/\b(?:contact|meet|speak|talk|question|visit|deliver|go to)\w*\b/i.test(raw))continue;
   if(facet==='promises'&&!/\b(?:promise|agree|deliver|return|bring|owed|commit|obligation)\w*\b/i.test(raw))continue;
   rs.push({record:row(q.title,[field('Recorded next steps',raw),field('Status',q.status),field('Quest giver',q.fields['Quest giver'])]),source:ref(q,section)});
  }
 }
 const label=brief?'Next-session briefing':facet==='meetings'?'Recorded contacts and destinations':facet==='promises'?'Possible commitments to follow up':'Open leads and recorded next steps';
 if(facet==='promises'||facet==='meetings'){
  const old=await Promise.all(ds.slice(1,3).map(x=>e.fullDocument(x)));
  for(const x of old){
   const historical=handoffRows(x,facet);
   for(const rec of historical)rs.push({...rec,record:{...rec.record,title:'Earlier handoff · '+x.date,fields:[...rec.record.fields,field('Current status','Not re-confirmed in the latest handoff')]}});
   if(facet==='promises'){
    const decisions=render(x,/Decisions & Consequences/i);
    for(const r of decisions?.records||[]){
     if(!/\b(?:promis|agree|accept|commission|invit|reward|pay|offer|deliver|return)\w*/i.test(val(r,'Decision')))continue;
     rs.push({record:row('Earlier decision · '+r.title,[field('Decision',val(r,'Decision')),field('Immediate outcome',val(r,'Immediate outcome')),field('Status at '+x.date,val(r,'Status')||'Not recorded'),field('Current status','Not re-confirmed')]),source:ref(x,decisions)});
    }
   }
  }
 }
 if(!rs.length)return result(label+' — no matching explicit records in the reviewed handoffs or active quest notes. This does not establish none exist.',[ref(d)],'not-found');
 if(brief){
  const steps=rs.filter(x=>x.record.title==='Recorded next step');
  if(steps.length){const firstIndex=rs.indexOf(steps[0]);const merged={record:row('Next steps',steps.flatMap(x=>x.record.fields.filter(f=>f.label==='Summary'||f.label==='Related thread').map(f=>field(f.label==='Summary'?'Next step':f.label,f.value))),steps.flatMap(x=>x.record.links||[])),source:steps[0].source};rs.splice(firstIndex,steps.length,merged);}
 }
 const refs=[...new Map([ref(d),...rs.map(x=>x.source)].map(x=>[x.id+'|'+x.anchor,x])).values()];
 const text=c+' · '+label+'\nLatest published session: '+d.date+'. '+(facet==='promises'?'These are recorded commitments and follow-up cues, not proof of outstanding debts. Includes up to two earlier session handoffs, with unconfirmed current status. ':facet==='meetings'?'These are recorded contact/destination cues, not confirmed appointments. Includes up to two earlier session handoffs, with unconfirmed current status. ':'Latest handoff and active quest next steps; older threads are not presumed still open. ')+(qs.length>8?'Showing up to eight active quests. ':'')+'See source-linked cards.';
 return card(label+' · '+c,text,rs.map(x=>({...x.record,source:x.source})),refs);
}
async function rewardReview(e,c){
 const qs=quests(e,c);const eligible=qs.slice(0,12),docs=await Promise.all(eligible.map(d=>e.fullDocument(d))),records=[],refs=[];
 for(const d of docs){
  const p=extract(d,/^Quest Rewards \/ Promised$/i),r=extract(d,/^Quest Rewards \/ Received$/i);
  if(!p)continue;
  records.push({...row(d.title,[field('Quest status',d.status),field('Promised / offered',p),field('Received record',r||'None recorded; payment status unknown')]),source:ref(d,first(d,/^Quest Rewards \/ Promised$/i))});
  refs.push(ref(d,first(d,/^Quest Rewards \/ Promised$/i)),...(r?[ref(d,first(d,/^Quest Rewards \/ Received$/i))]:[]));
 }
 if(!records.length)return result('No explicit promised reward was recorded in the reviewed public quest notes. This does not establish that no reward is owed.',[],'not-found');
 return card('Reward review · '+c,'Recorded rewards and receipts for comparison (not an outstanding balance). A conditional promise or missing receipt does not prove an unpaid reward. '+(qs.length>12?'First 12 quest notes reviewed.':'Review both entries before claiming payment.'),records,refs);
}
function questCards(e,c){
 const qs=quests(e,c,true);if(!qs.length)return result('No published quest has recorded Active status.',[],'not-found');
 return card('Active quests · '+c,c+' — '+qs.length+' recorded active quests.',qs.slice(0,12).map(q=>row(q.title,[field('Objective',q.fields.Objective),field('Quest giver',q.fields['Quest giver']),field('Last activity',q.fields['Last activity'])])).map((x,i)=>({...x,source:ref(qs[i])})),qs.slice(0,12).map(q=>ref(q)));
}
function holders(e,c){
 const ds=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='item').sort((a,b)=>a.title.localeCompare(b.title));
 if(!ds.length)return result('No published item notes.',[],'not-found');
 return card('Recorded item holders · '+c,'Recorded holder, item type and status across '+ds.length+' item notes. Not every item is classified as magical; missing holder is unknown. This is not a verified live inventory.',ds.slice(0,15).map(d=>row(d.title,[field('Stored holder',d.fields['Stored holder']||'Not recorded'),field('Item type',d.fields['Item type']||'Not recorded'),field('Status',d.status||'Not recorded')])).map((x,i)=>({...x,source:ref(ds[i])})),ds.slice(0,15).map(d=>ref(d)));
}
async function acquired(e,c,date){
 let ds=sessions(e,c);
 if(date){
  const parsed=sessionDate(date);if(!parsed)return result('Use a valid session date.',[],'invalid');
  ds=ds.filter(d=>parsed.date?d.date===parsed.date:d.date.slice(5)===parsed.monthDay);
  if(ds.length>1)return result('Which year did you mean?\n'+ds.map((d,i)=>(i+1)+'. '+d.date).join('\n'),ds.map(d=>ref(d)),'ambiguous',{pending:{slot:'date',route:{intent:'acquired'},choices:ds.map(d=>d.id)}});
 }
 const d=ds[0];if(!d)return result('No published session matches that date.',[],'not-found');
 const doc=await e.fullDocument(d),r=render(doc,/Items and Loot/i);
 if(!r)return result('No published item/loot renderer for '+doc.date+'.',[ref(doc)],'not-found');
 const rs=r.records.filter(x=>/^(?:acquired|received|obtained|found|collected|gained|picked up)$/i.test(val(x,'Action')));
 if(!rs.length)return result(doc.date+' — no item explicitly marked acquired/received in its published loot renderer. Other updates or transfers are not acquisitions.',[ref(doc,r)],'not-found');
 return card('Items recorded as acquired · '+doc.date,doc.title+' — acquisitions only; transfers and status updates excluded.',rs,[ref(doc,r)]);
}
function dateClarify(e,c,ds,text){
 return result(text+'\n'+ds.map((d,i)=>(i+1)+'. '+d.date).join('\n')+'\nReply with a number or date.',ds.map(d=>ref(d)),'ambiguous',{pending:{slot:'date',route:{intent:'catchup'},choices:ds.map(d=>d.id)}});
}
async function catchup(e,c,date,compare=false){
 const ds=sessions(e,c);if(!ds.length)return result('No dated published sessions.',[],'not-found');
 let selected;
 if(compare){if(ds.length<2)return result('Only one published session; no comparison is available.',[ref(ds[0])],'not-found');selected=ds.slice(0,2);}
 else{
  if(!date)return dateClarify(e,c,ds.slice(0,6),'When was the last session you played?');
  const parsed=sessionDate(date);if(!parsed)return dateClarify(e,c,ds.slice(0,6),'Which date did you last play? Use a published session date or YYYY-MM-DD.');
  let since=parsed.date;
  if(!since){const matches=ds.filter(d=>d.date.slice(5)===parsed.monthDay);if(matches.length!==1)return dateClarify(e,c,(matches.length?matches:ds).slice(0,6),'Which year/session did you mean?');since=matches[0].date;}
  selected=ds.filter(d=>d.date>since);
  if(!selected.length)return result('No published session after '+since+' in '+c+'.',[ref(ds[0])],'not-found');
 }
 const limited=selected.slice(0,5).reverse(),docs=await Promise.all(limited.map(d=>e.fullDocument(d))),records=[],refs=[];
 for(const d of docs){
  const ev=render(d,/Key Events/i)||render(d,/Session Highlights/i),q=render(d,/Quest Updates/i),loot=render(d,/Items and Loot/i),h=first(d,/^5\. Session Handoff$/i);
  const events=ev?.records?.slice(0,4) .map(x=>'• '+x.title).join('\n')||'No key-event renderer recorded';
  const changes=q?.records?.map(x=>'• '+x.title+' – '+val(x,'Status')+': '+short(val(x,'Update'),90)).join('\n')||'No explicit quest update recorded';
  const items=loot?.records?.map(x=>'• '+x.title+' ('+val(x,'Action')+')').join('\n')||'No item updates recorded';
  records.push({...row(d.date,[field('Key events',events),field('Quest changes',changes),field('Loot updates',items),...(h?[field('Handoff',present(h))]:[])]),source:ref(d,ev)});
  refs.push(ref(d,ev),...(q?[ref(d,q)]:[]),...(loot?[ref(d,loot)]:[]));
 }
 const label=compare?'Last two sessions — recorded changes':'Catch-up — '+selected.length+' published session'+(selected.length===1?'':'s');
 return card(label+' · '+c,label+'. These are recorded session-by-session developments, not inferred changes in world state. '+(selected.length>limited.length?'Showing most recent five; '+(selected.length-limited.length)+' earlier sessions omitted.':'Chronological order.'),records,refs);
}
async function visit(e,d){
 const doc=await e.fullDocument(d),ss=sections(doc,/^(?:Events & Interactions|Events and interactions|Additional authored location notes \/ Encounters & Events)/i);
 if(!ss.length)return result('No explicit published encounter is recorded for '+doc.title+'. That does not establish the party has never visited.',[ref(doc)],'not-found');
 return result(doc.title+' — recorded location encounters (these may include mentions or unobserved activity; not proof every party member visited).\n'+short(ss.map(present).join('\n\n'),1320),ss.slice(0,3).map(s=>ref(doc,s)));
}
async function contact(e,d){
 const doc=await e.fullDocument(d),ss=sections(doc,/^Timeline summary/i).filter(s=>s.date).sort((a,b)=>b.date.localeCompare(a.date));
 if(!ss.length)return result('No dated published character timeline entry for '+doc.title+'.',[ref(doc)],'not-found');
 const last=ss[0].date,latest=ss.filter(s=>s.date===last);
 return result(doc.title+' — most recent dated recorded character activity ('+last+'). This is timeline evidence, not proof of a direct conversation.\n'+short(latest.map(present).join('\n\n'),1400),latest.slice(0,3).map(s=>ref(doc,s)));
}
async function profile(e,d,facet,date){
 if(facet==='journals'||facet==='latest-journal'){
  const names=e.names.get(d.id),js=[...e.docs.values()].filter(j=>j.campaign===d.campaign&&j.kind==='playersummary'&&names.includes(normalize(j.title.split(/ Summary - /i)[0]))&&j.date).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,facet==='latest-journal'?1:5);
  if(!js.length)return result('No published player journals found for '+d.title+'.',[ref(d)],'not-found');
  const docs=await Promise.all(js.map(j=>e.fullDocument(j))),records=docs.map(j=>row(j.date,[{label:'Journal',value:sections(j,/Player Journal Entry/i).map(s=>s.display||s.text).join('\n\n')||extract(j,/Memorable Moments$/i)||'See journal'}]));
  return card(d.title+' · latest journal'+(docs.length===1?'':'s'),'Latest '+docs.length+' published player journal '+(docs.length===1?'entry.':'entries, newest first.'),records,docs.map(j=>ref(j,first(j,/Player Journal Entry/i))));
 }
 const doc=await e.fullDocument(d),ss=sections(doc,facet==='timeline'?/^Timeline Summary/i:/^(?:Character profile|Character overview|Backstory|Character Backstory)(?: \/|$)/i);
 const timeline=facet==='timeline'?render(doc,/^Timeline Summary$/i):null;
 if(timeline?.records.length){
  let known=date==='latest'?sessions(e,d.campaign)[0]?.date:date;
  if(known&&known!=='latest'){
   const parsed=sessionDate(known);
   if(!parsed)return result('Which session date? Use YYYY-MM-DD or a published month and day.',[ref(doc,timeline)],'ambiguous');
   if(!parsed.date){
    const candidates=sessions(e,d.campaign).filter(x=>x.date.slice(5)===parsed.monthDay);
    if(candidates.length>1)return result('Which session year did you mean?\n'+candidates.slice(0,6).map((x,i)=>(i+1)+'. '+x.date).join('\n'),candidates.slice(0,6).map(x=>ref(x)),'ambiguous',{pending:{slot:'date',route:{intent:'profile-view',name:d.id,facet:'timeline'},choices:candidates.slice(0,6).map(x=>x.id)}});
    if(candidates.length!==1)return result('No published session matches that month and day.',[ref(doc,timeline)],'not-found');
    known=candidates[0].date;
   }else known=parsed.date;
  }
  const records=timeline.records.filter(r=>!known||val(r,'Session')===known).map(r=>({...r,source:ref(doc,timeline)}));
  if(!records.length)return result('No published timeline scene for '+doc.title+' on that date. That does not prove absence from the session.',[ref(doc,timeline)],'not-found');
  return card(shortName(doc)+' · timeline',doc.title+' — '+records.length+' recorded character timeline scenes in the published timeline renderer'+(known?' for '+known:', newest first')+'. See linked wiki for all scenes.',records,[ref(doc,timeline)]);
 }
 if(!ss.length)return result('No published '+facet+' view for '+doc.title+'.',[ref(doc)],'not-found');
 return result(doc.title+' — published '+facet+' (excerpt; open the linked wiki for the full renderer).\n'+short(ss.map(present).join('\n\n'),1450),ss.slice(0,3).map(s=>ref(doc,s)));
}
async function graph(e,d){
 const doc=await e.fullDocument(d),s=first(doc,/^(?:Relationships|Recorded directional relationships|Faction Relationships)/i),edges=e.index.relationships.filter(r=>r.from===d.id||r.to===d.id);
 if(!edges.length)return result('No explicit published directional relationships for '+d.title+'.',[ref(doc,s)],'not-found');
 // Discord cannot execute the interactive renderer. Provide a directional
 // neighborhood card and link to the source note/relationship section.
 return card(d.title+' · relationship network',edges.length+' recorded connected directions. This is a Discord-native connection preview; open the wiki for the interactive graph.',edges.slice(0,15).map(r=>row(e.docs.get(r.from).title+' → '+e.docs.get(r.to).title,[field('Status',r.status||r.type),field('Context',r.description),field('Date',r.date)])),[ref(doc,s),...unique(edges.slice(0,15).map(r=>r.source)).map(id=>ref(e.docs.get(id)))]);
}
async function map(e,d){
 const a=await e.imageAnswer(d.id,d.campaign);
 if(a.kind!=='lookup')return a;
 // This exact publicly published Sword Coast asset was visually reviewed
 // as cartography. A new checksum is not silently treated as a map.
 const reviewedMap='assets/408644f505e6e64da5bd826897e8acf0cffa3ab36f5da1c2c6adc7011b53e045.webp';
 const maps=a.images.filter(i=>/\bmap\b/i.test(i.caption)||d.title==='The Sword Coast'&&i.asset===reviewedMap);
 if(maps.length)return {...a,text:d.title+' — published map artwork.',images:maps};
 return {...a,text:'No artwork is explicitly labeled a map for '+d.title+'. Here is the published location artwork; it may be an illustration, not a map.'};
}
async function identify(e,c,clue){
 const proposed=await e.clarifySubject(clue,c,{intent:'describe',kinds:['npc','player']});
 return proposed||result('I could not identify that person reliably. Where did we meet them, or what name, faction or event do you remember?',[],'ambiguous',{pending:{slot:'name',route:{intent:'describe',kinds:['npc','player']},choices:[]}});
}
export function executePlayerQuestion(e,r,c){
 const d=e.docs.get(r.name);
 if(['briefing','handoff','quest-cards','reward-review','item-holders','acquired','catchup','compare-sessions','session-clarify'].includes(r.intent)&&!c)return result('Choose Waterdeep or Candlekeep for this question.',[],'ambiguous');
 switch(r.intent){
  case 'identify':return identify(e,c,r.clue);
  case 'briefing':return planning(e,c,'briefing',true);
  case 'handoff':return planning(e,c,r.facet);
  case 'quest-cards':return questCards(e,c);
  case 'reward-review':return rewardReview(e,c);
  case 'item-holders':return holders(e,c);
  case 'acquired':return acquired(e,c,r.date);
  case 'catchup':return catchup(e,c,r.date);
  case 'session-clarify':{
   const ds=sessions(e,c).slice(0,6);if(!ds.length)return result('No published sessions.',[],'not-found');
   return result('Which session did you mean?\n'+ds.map((d,i)=>(i+1)+'. '+d.date).join('\n')+'\nReply with a number or date, or ask about a named event.',ds.map(d=>ref(d)),'ambiguous',{pending:{slot:'date',route:{intent:'session',facet:'recap'},choices:ds.map(d=>d.id)}});
  }
  case 'compare-sessions':return catchup(e,c,null,true);
  case 'last-contact':return contact(e,d);
  case 'visit':return visit(e,d);
  case 'profile-view':return profile(e,d,r.facet,r.date);
  case 'graph':return graph(e,d);
  case 'map':return map(e,d);
  case 'topic-clarify':{
   const prompts={
    contacts:'Do you mean planned meetings or people we met last session? Reply “planned contacts” or “people we met last session”.',
    quests:'Do you want active quests or completed quests? Reply “active quests” or “completed quests”, or name a particular quest.',
    rewards:'Do you want promised versus received quest rewards, or the latest session loot? Reply “reward review” or “last session loot”.',
    items:'Do you mean item holders across the campaign or the party’s recorded inventory? Reply “all item holders” or “party inventory”.'
   };
   return result(prompts[r.facet]||'What would you like to know about this topic?',[],'ambiguous',{pending:{slot:'topic',route:{intent:'topic-clarify',facet:r.facet},choices:[]}});
  }
  case 'missing-subject':{
   const next={intent:r.operation,...(r.facet?{facet:r.facet}:{})};
   return result('Which '+(r.operation==='map'?'location':r.operation==='status'?'quest, person or item':'character or faction')+' do you mean? Reply with its name.',[],'ambiguous',{pending:{slot:'name',route:next,choices:[]}});
  }
  default:return null;
 }
}
