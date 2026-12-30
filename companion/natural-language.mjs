import {parseHistorical} from './history-routes.mjs';
import {parseExtended} from './intent-extensions.mjs';
import {parseReviewRoute} from './feedback-routes.mjs';
import {parsePlayerQuestion} from './player-questions.mjs';
// Deterministic routing only. Rules recognize the user's requested operation;
// names and facts are resolved against the approved release, never the parser.
const FIELD_GROUPS=[
 ['level',['level','levels','character level','character levels'],['player']],
 ['race',['race','races','species','ancestry'],['npc','player']],
 ['subclass',['subclass','subclasses'],['npc','player']],
 ['class',['class','classes','character class','character classes'],['npc','player']],
 ['age',['age','age group'],['npc','player']],
 ['gender',['gender'],['npc','player']],
 ['alignment',['alignment','moral alignment'],['npc','player','faction']],
 ['role',['role'],['npc','player']],
 ['party',['party','party name'],['player']],
 ['affiliations',['affiliation','affiliations','faction','factions','organization','organisations','organizations'],['npc','player']],
 ['titles',['title','titles'],['npc','player']],
 ['objective',['objective','objectives','quest objective','goal','goals','quest goal'],['quest']],
 ['quest giver',['quest giver','giver','questgiver'],['quest']],
 ['reward',['reward','rewards','quest reward'],['quest']],
 ['first assigned',['first assigned','date assigned','assignment date'],['quest']],
 ['last activity',['last activity','latest activity','last quest update'],['quest']],
 ['item type',['item type','type of item','kind of item'],['item']],
 ['attunement status',['attunement','attunement status','attuned to'],['item']],
 ['rarity',['rarity','item rarity'],['item']],
 ['stored holder',['holder','stored holder','owner','recorded holder','current holder'],['item']],
 ['discovered in',['discovery location','discovered in','where discovered','found in'],['item']],
 ['first seen',['first seen','first appearance'],['item']],
 ['faction type',['faction type','organization type'],['faction']],
 ['influence',['influence'],['faction']],
 ['known members',['members','known members','membership','roster'],['faction']],
 ['controlled locations',['controlled locations','territory','territories'],['faction']],
 ['stored allies',['allies','stored allies'],['faction']],
 ['stored rivals',['rivals','stored rivals'],['faction']],
 ['terrain',['terrain'],['location']],
 ['climate',['climate'],['location']],
 ['within',['within','parent location','contained in'],['location']],
 ['subtype',['subtype','location type'],['location']],
 ['known factions',['known factions'],['location']],
 ['resources',['resources'],['location']],
 ['dates',['date','dates','event date','event dates'],['event']],
 ['location',['location','event location','current location'],['event','location','npc','player','item']],
];
const FIELD_MAP=new Map(FIELD_GROUPS.flatMap(([field,aliases,kinds])=>aliases.map(a=>[a,{field,kinds}])));
const fields=[...FIELD_MAP.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
const MONTHS='january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec';
const MONTH_NUM={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
const DATE_TEXT='(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{4} \\d{1,2} \\d{1,2}|(?:'+MONTHS+') \\d{1,2}(?:st|nd|rd|th)?(?: \\d{4})?|\\d{1,2}(?:st|nd|rd|th)? (?:'+MONTHS+')(?: \\d{4})?)';
export function sessionDate(raw){
  const x=String(raw||'').toLowerCase().replace(/,/g,' ').replace(/\s+/g,' ').trim();
  let m=/^(\d{4})[- ](\d{1,2})[- ](\d{1,2})$/.exec(x),y,month,day;
  if(m){y=+m[1];month=+m[2];day=+m[3];}
  else{
    m=new RegExp('^('+MONTHS+') (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?$').exec(x);
    if(m){month=MONTH_NUM[m[1].slice(0,3)];day=+m[2];y=m[3]?+m[3]:null;}
    else{
      m=new RegExp('^(\\d{1,2})(?:st|nd|rd|th)? ('+MONTHS+')(?: (\\d{4}))?$').exec(x);
      if(!m)return null;
      month=MONTH_NUM[m[2].slice(0,3)];day=+m[1];y=m[3]?+m[3]:null;
    }
  }
  const test=new Date(Date.UTC(y||2000,month-1,day));
  if(!month||month>12||day<1||test.getUTCMonth()!==month-1||test.getUTCDate()!==day||y&&test.getUTCFullYear()!==y)return null;
  const md=String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  return {date:y?String(y).padStart(4,'0')+'-'+md:null,monthDay:md};
}
const cleanName=s=>String(s||'').replace(/^(?:the|a|an)\s+/i,'').replace(/\s+(?:right now|currently|now|please)$/i,'').trim();
const pattern=(s)=>new RegExp(s,'i');
function fieldRoute(field,name){const target=FIELD_MAP.get(field);return target?{intent:'field',...target,name:cleanName(target.kinds.length===1&&['quest','item'].includes(target.kinds[0])?String(name).replace(new RegExp('(?:^'+target.kinds[0]+' | '+target.kinds[0]+'$)','g'),''):name)}:null}
export function parseNaturalQuestion(raw,normalize){
  let q=normalize(String(raw??'').replace(/^(?:hey obelisk|hey companion|obelisk|companion)[,:]?\s+/i,'')).replace(/^(?:please |can you |could you |would you |i d like to |i would like to |i want to )+/,'').replace(/ please$/,'');
  // Strip polite question wrappers without changing the underlying intent.
  q=q.replace(/^(?:tell me|do we know|do you know|can i find out) (?=(?:who|what|where|when|which|how|is|are) )/,'');
  q=q.replace(/^can i see /,'show me ');
  let m;
  if(/^(?:what were (?:our|the) clues|what did we learn|what clues did we find) last time$/.test(q))return {intent:'session',facet:'clues',date:null};
  if(/^(?:what happened to|what did we do with) (?:it|that thing|that item|that object)$/.test(q))return {intent:'section',name:'it',kinds:['item'],section:'item-activity'};
  if(/^(?:what is|what s|whats) (?:its|his|her) (?:current |recorded )?status$/.test(q))return {intent:'status',name:'it',kinds:null};
  if(/^(?:what|which) (?:is|are) (?:its|his|her|their) (?:current |recorded )?level(?:s)?$/.test(q))return fieldRoute('level','it');
  if(/^(?:who (?:plays|is playing)|what is (?:the )?real (?:name|identity) of|what is (?:the )?player name (?:for|of))\b/.test(q))return {intent:'unavailable',reason:'Personal player identities are not indexed by Companion.'};
  if(/\b(?:dm summary|dm summaries|dm only notes|hidden dm notes|private dm notes|unpublished transcript|raw transcript)\b/.test(q))return {intent:'unavailable',reason:'Companion cannot access DM summaries, hidden notes or unpublished transcripts.'};
  const history=parseHistorical(q);if(history?.intent==='location-feature')return history;
  const extended=parseExtended(q);if(extended)return extended;
  if(history)return history;
  const reviewed=parseReviewRoute(q);if(reviewed)return reviewed;
  m=/^(?:what|which) (?:faction|factions|organization|organizations) (?:is|are|was|were) (.+?) affiliated with$/.exec(q);
  if(m)return fieldRoute('affiliations',m[1]);
  m=/^(?:what|which) (?:faction|factions|organization|organizations) (?:does|did) (.+?) (?:work for|serve|belong to)$/.exec(q);
  if(m)return fieldRoute('affiliations',m[1]);
  m=/^(?:what|which) factions (?:are|were) (?:(?:known|recorded|present) )?(?:in|at) (.+)$/.exec(q);
  if(m)return fieldRoute('known factions',m[1]);
  m=/^(?:what|which) (?:territory|territories|locations|places) (?:does|do) (.+?) (?:control|hold)$/.exec(q);
  if(m)return fieldRoute('controlled locations',m[1]);
  m=/^who (?:is|are) (?:the )?(?:recorded |stored )?(rivals|allies) of (.+)$/.exec(q);
  if(m)return fieldRoute('stored '+m[1],m[2]);
  m=/^who (?:is|was) (.+?) attuned to$/.exec(q);
  if(m)return fieldRoute('attunement status',m[1]);
  m=/^(?:what|which) (?:kind|type) of item (?:is|was) (.+)$/.exec(q);
  if(m)return fieldRoute('item type',m[1]);
  m=new RegExp('^(?:what|which) (?:items|loot|treasure|magic items) (?:did we|did the party) (?:get|find|receive|acquire|obtain|pick up|gain) (?:on|in) ('+DATE_TEXT+')$').exec(q);
  if(m)return {intent:'acquired',date:m[1]};
  const playerRoute=parsePlayerQuestion(q);if(playerRoute)return playerRoute;
  // Counts and comparisons of explicitly stored numbers do not need a model.
  m=/^how many (active|open|outstanding|unfinished|completed)?\s*quests (?:do we have|are there|are active|have we completed|are completed)$/.exec(q);
  if(m)return {intent:'count',kind:'quest',status:m[1]==='completed'||/completed$/.test(q)?'Completed':m[1]||/active$/.test(q)?'Active':null};
  if(/^how many (?:sessions|published sessions|session summaries) (?:have we played|have we had|are there|do we have|are published)$/.test(q))return {intent:'count',kind:'sessionsummary'};
  if(/^how many (?:players|player characters|characters|party members) (?:are in the party|do we have|are there)$/.test(q))return {intent:'count',kind:'player'};
  if(/^(?:who has|who is) (?:the )?(?:highest|lowest) (?:recorded )?level(?: in (?:the |our )?party)?$/.test(q))return {intent:'level-rank',descending:!q.includes('lowest')};
  if(/^(?:when was|what was the date of) (?:our|the) first session$/.test(q))return {intent:'first-session'};
  m=/^(?:show|send|give)(?: me| us)? (?:a |the |some |all )?(?:picture|pictures|image|images|portrait|portraits|art|artwork) (?:of|for) (.+)$/.exec(q)
    || /^(?:can i see|let me see) (?:a |the |some )?(?:picture|pictures|image|images|portrait|portraits|artwork) of (.+)$/.exec(q)
    || /^what does (.+?) look like$/.exec(q);
  if(m)return {intent:'images',name:cleanName(m[1])};
  if(/^(?:show|send|give)(?: me| us)? (?:his|her|its|their) (?:picture|pictures|image|images|portrait|portraits|artwork)$/.test(q))return {intent:'images',name:'it'};
  if(/^(?:show|send|give)(?: me| us)? (?:some |the )?(?:pictures|images|portraits|artwork)$/.test(q))return {intent:'images',name:'it'};
  // Explicit search never asks a model to synthesize the results.
  m=/^(?:where is|where was|where are) (.+?) (?:mentioned|referenced|discussed)$/.exec(q)
    || /^(?:which|what) (?:notes|pages|sessions) (?:mention|reference|discuss) (.+)$/.exec(q)
    || /^(?:search(?: for)?|find (?:notes|pages) (?:about|on)|show me (?:notes|pages) (?:about|on)) (.+)$/.exec(q);
  if(m)return {intent:'search',name:cleanName(m[1])};
  // Questions about reasons, recommendations, chains of causation or evolution
  // cannot safely be answered by a single recorded fact.
  if(/^(?:why|how has|how have|how did|what should|what are our most promising|compare|what connections|what led|how can we)\b/.test(q))return null;
  // Date/session facets. Date matching is performed against published summaries,
  // not inferred from today's real-world date or an arbitrary past year.
  m=new RegExp('^what did (.+?) do (?:in (?:the )?)?(?:last|latest|most recent) session$').exec(q);
  if(m)return {intent:'journal',name:cleanName(m[1]),date:null};
  m=new RegExp('^what did (.+?) do (?:on|in) ('+DATE_TEXT+')$').exec(q);
  if(m)return {intent:'journal',name:cleanName(m[1]),date:m[2]};
  m=new RegExp('^what did (.+?) say (?:in (?:the )?)?(?:last|latest|most recent) session$').exec(q);
  if(m)return {intent:'journal',name:cleanName(m[1]),date:null,facet:'quotes'};
  m=new RegExp('^what did (.+?) say (?:on|in) ('+DATE_TEXT+')$').exec(q);
  if(m)return {intent:'journal',name:cleanName(m[1]),date:m[2],facet:'quotes'};
  m=/^(?:what is|what s|whats|what are) (.+?) s (?:recorded |planned )?next steps$/.exec(q)||/^(?:what is|what s|whats) (.+?) planning next$/.exec(q);
  if(m)return {intent:'journal',name:cleanName(m[1]),date:null,facet:'next'};
  const facet=/\b(?:key|major|main|important) events\b/.test(q)?'key-events':
    /\b(?:chronological timeline|session timeline|timeline)\b/.test(q)?'timeline':
    /\bsession highlights\b|\bhighlights (?:from|of|of the)\b/.test(q)?'highlights':
    /^(?:who did we (?:meet|encounter|talk to)|which npcs|what npcs)/.test(q)?'npcs':
    /^(?:what|which) locations/.test(q)?'locations':
    /^(?:what did we decide|what decisions)/.test(q)?'decisions':
    /^(?:what (?:unresolved threads|loose ends|mysteries remain)|what remains unresolved)/.test(q)?'loose-ends':
    /^(?:what did we learn|what mysteries)/.test(q)?'clues':
    /^(?:what|which) factions/.test(q)?'factions':
    /^(?:who|which players|which characters) (?:was|were) (?:there|present|in attendance|at|in)(?:\s|$)/.test(q)?'party':
    /^(?:where (?:was|were|did we play|did we go)|what (?:was|were) the location)/.test(q)?'location':
    /^(?:what|which) (?:items|loot|treasure|rewards)(?:\s|$)/.test(q)?'loot':
    /^(?:what|which) (?:quests|quest updates)(?:\s|$)/.test(q)?'quests':
    /^(?:what|which) (?:clues|discoveries|secrets)(?:\s|$)/.test(q)?'clues':
    /^(?:what|which) (?:events|highlights)(?:\s|$)/.test(q)?'events':'recap';
  if(/\b(?:last|latest|most recent|previous) session\b/.test(q)&&(/^(?:what happened|what was the|recap|summari[sz]e|give me (?:a |the )?(?:recap|summary)|who |which |where |when )/.test(q)||facet!=='recap')){
    return {intent:'session',facet:/^when/.test(q)?'date':facet,date:null};
  }
  m=new RegExp('^(?:show(?: me)?|list|what (?:were|are)) (?:the )?(key events|session highlights|timeline|session timeline|quest updates|items and loot|faction changes) (?:on|of|from|for) ('+DATE_TEXT+')$').exec(q);
  if(m)return {intent:'session',facet:m[1]==='key events'?'key-events':m[1]==='session highlights'?'highlights':m[1].includes('timeline')?'timeline':m[1]==='quest updates'?'quests':m[1]==='items and loot'?'loot':'factions',date:m[2]};
  m=new RegExp('^(?:what happened(?: in the session)?(?: on| in)?|recap(?: the session)?(?: on| from)?|summari[sz]e(?: the session)?(?: on| from)?|session (?:recap|summary)(?: on| from)?|what (?:did we do|was the session) on) ('+DATE_TEXT+')$').exec(q);
  if(m)return {intent:'session',facet:'recap',date:m[1]};
  m=new RegExp('^(?:who (?:was|were) (?:there|present|in attendance)(?: in the session)?|who (?:attended|played)(?: the session)?|who (?:was|were) at the session|where (?:did we go|was the session|were we)|what (?:items|loot|treasure) did we (?:get|find|receive)|what (?:quests|quest updates|clues|discoveries|events|highlights) (?:did we (?:have|find|learn|see)|were there)|what (?:quests|clues|discoveries|events|highlights) (?:were|happened)) (?:on|in) ('+DATE_TEXT+')$').exec(q);
  if(m)return {intent:'session',facet:/^who/.test(q)?'party':facet,date:m[1]};
  // Relationships precede simple affiliation/status/description.
  m=/^(?:what is|what s|whats|describe|show me) (?:the )?(?:current )?relationship between (.+?) and (.+)$/.exec(q)
    || /^(?:what is|what s|whats) (.+?) s (?:current )?relationship (?:with|to) (.+)$/.exec(q)
    || /^(?:how does) (.+?) (?:feel about|relate to) (.+)$/.exec(q)
    || /^are (.+?) and (.+?) (?:friends|friendly|allies|allied|enemies|hostile|neutral)$/.exec(q)
    || /^(?:is|are|was|were) (.+?) (?:allied with|friendly with|friends with|hostile to|an enemy of|neutral toward) (.+)$/.exec(q);
  if(m)return {intent:'relationships',name:cleanName(m[1]),target:cleanName(m[2])};
  m=/^(?:show me|list|what are) (?:the )?(?:recorded )?relationships (?:for|of|with) (.+)$/.exec(q)
    || /^(?:what relationships does) (.+?) have$/.exec(q);
  if(m)return {intent:'relationships',name:cleanName(m[1])};
  m=/^who (?:is|are) (.+?) (?:allied with|friendly with|an enemy of|hostile to|neutral toward)$/.exec(q);
  if(m)return {intent:'relationships',name:cleanName(m[1]),filter:q.endsWith('allied with')?'ally':q.endsWith('friendly with')?'friendly':q.endsWith('neutral toward')?'neutral':'enemy'};
  // Status list vs. individual status, and never infer completion from rewards.
  if(/^(?:are there any|do we have any) (?:active|open|outstanding|unfinished) quests$/.test(q)||/^(?:what|which) (?:are (?:our|the) )?(?:active|open|outstanding|unfinished) quests(?: are there| do we have)?$/.test(q)||/^(?:what|which) quests (?:are|remain) (?:active|open|outstanding|unfinished)$/.test(q)||/^list (?:our |the )?(?:active|open|outstanding|unfinished) quests$/.test(q)||/^(?:what quests (?:do we have(?: left)?|are we working on)|what quests are left|what are our quests|(?:what s|what is|whats) left on (?:our|the) quest list)$/.test(q))return {intent:'quest-list',status:'Active'};
  if(/^(?:what|which) (?:are (?:our|the) )?completed quests$|^(?:what|which) quests (?:are|were) completed$|^list (?:our |the )?completed quests$|^what quests have we (?:finished|completed)$/.test(q))return {intent:'quest-list',status:'Completed'};
  if(/^(?:what|which) factions (?:are|remain) active$|^list (?:the )?active factions$/.test(q))return {intent:'kind-list',kind:'faction',status:'Active'};
  if(/^(?:what|which) factions (?:do we know|are there|are recorded)$|^list (?:the )?factions$/.test(q))return {intent:'kind-list',kind:'faction'};
  if(/^(?:what|which) npcs (?:do we know|are there|are recorded)$|^list (?:the )?npcs$/.test(q))return {intent:'kind-list',kind:'npc'};
  if(/^(?:who is in (?:our|the) party|who are (?:our|the) party members|list (?:our|the) party(?: members)?|what are (?:our|the) party members|who belongs to (?:our|the) (?:group|party))$/.test(q))return {intent:'kind-list',kind:'player'};
  m=/^(?:what is|what s|whats|what was|show me) (?:the )?(?:current |recorded )?status of (.+)$/.exec(q)
    || /^(?:what is|what s|whats) (.+?) s (?:current |recorded )?status$/.exec(q);
  if(m){const isQuest=/\bquest\b/.test(m[1]);return {intent:'status',name:cleanName(m[1].replace(/(?:^quest | quest$)/g,'')),kinds:isQuest?['quest']:null};}
  m=/^(?:are we|is the party) (?:finished|done) with (.+)$/.exec(q);
  if(m)return {intent:'status',name:cleanName(m[1].replace(/ quest$/,'')),kinds:['quest']};
  m=/^(?:did we|have we|has the party) (?:complete|completed|finish|finished) (.+)$/.exec(q)
    || /^(?:is|was) (.+?) (?:quest )?(?:complete|completed|finished|still active|still open|active|open)$/.exec(q);
  if(m)return {intent:'status',name:cleanName(m[1].replace(/(?:^quest | quest$)/g,'')),kinds:/\bquest\b|\bcomplete(?:d)?\b|\bfinish(?:ed)?\b/.test(q)?['quest']:['quest','faction','location','event']};
  m=/^(?:is|was) (.+?) (?:dead|alive|deceased|still alive|still dead)$/.exec(q);
  if(m)return {intent:'status',name:cleanName(m[1]),kinds:['npc','player']};
  // Distinguish promised rewards from what was actually recorded as received.
  m=/^(?:what|which) (?:rewards?|payment|loot) (?:did we|have we) (?:receive|received|get|got|earn|earned|collect|collected) (?:for|from) (.+)$/.exec(q)
    || /^(?:what is|what s|whats|show me) (?:the )?(?:actual|received) rewards? (?:for|from) (.+)$/.exec(q);
  if(m)return {intent:'section',name:cleanName(m[1].replace(/ quest$/,'')),kinds:['quest'],section:'received'};
  m=/^(?:what|which) (?:reward|rewards|payment) (?:were we|was|were) promised (?:for|from) (.+)$/.exec(q)
    || /^(?:what is|what s|whats|show me) (?:the )?promised rewards? (?:for|from) (.+)$/.exec(q);
  if(m)return {intent:'section',name:cleanName(m[1].replace(/ quest$/,'')),kinds:['quest'],section:'promised'};
  m=/^(?:what|which) (?:objectives?|goals?|tasks?) (?:are left|remain|are unresolved|are outstanding) (?:for|in) (.+)$/.exec(q)
    || /^(?:what do we still need to do for|what is left to do for|what is left on|what remains for) (.+)$/.exec(q)
    || /^(?:what|which) (?:are|were) (?:our|the) (?:outstanding|remaining|unfinished) (?:objectives?|tasks?|goals?) (?:for|in) (.+)$/.exec(q);
  if(m)return {intent:'section',name:cleanName(m[1].replace(/ quest$/,'')),kinds:['quest'],section:'objectives'};
  m=/^(?:who (?:gave|assigned) us|who (?:gave|assigned|started)|who is the quest giver for) (.+)$/.exec(q);
  if(m)return fieldRoute('quest giver',m[1].replace(/ quest$/,''));
  m=/^(?:when did we (?:first )?(?:get|receive|start|accept)|when was) (.+?) (?:assigned|started|accepted)$/.exec(q);
  if(m)return fieldRoute('first assigned',m[1].replace(/ quest$/,''));
  m=/^(?:what (?:reward|rewards) (?:do we get|are there) for|what is the reward for|what reward is offered for) (.+)$/.exec(q);
  if(m)return fieldRoute('reward',m[1].replace(/ quest$/,''));
  m=/^(?:what was|what is|what s|whats) (?:the )?(?:date|dates) (?:of|for) (.+)$/.exec(q);if(m)return fieldRoute('dates',m[1]);
  // Common attribute paraphrases, including possessives and plural subject.
  m=/^how old (?:is|was|are) (.+)$/.exec(q);if(m)return fieldRoute('age',m[1]);
  m=/^what level has (.+?) reached$/.exec(q);if(m)return fieldRoute('level',m[1]);
  m=pattern('^(?:what|which) ('+fields+') (?:is|are|was|were|does) (.+?)(?: have| play| belong to| belong to now)?$').exec(q);
  if(m)return fieldRoute(m[1],m[2]);
  m=pattern('^(?:what is|what s|whats|what are|show me|list) (?:the )?('+fields+') (?:of|for|on|in) (.+)$').exec(q);
  if(m)return fieldRoute(m[1],m[2]);
  m=pattern('^(?:what is|what s|whats|what are|show me|list) (.+?) s ('+fields+')$').exec(q);
  if(m)return fieldRoute(m[2],m[1]);
  m=pattern('^(?:what is|what s|whats|what are|show me|list) (.+?) (?:current |recorded )?('+fields+')$').exec(q);
  if(m)return fieldRoute(m[2],m[1]);
  m=/^(?:which|what) (?:factions|faction|organizations|organization) (?:does|did) (.+?) belong to$/.exec(q);if(m)return fieldRoute('affiliations',m[1]);
  m=/^(?:who (?:belongs to|is part of|is in|are members of)|who are the (?:known )?members of|list (?:the )?members of) (.+)$/.exec(q);if(m)return {intent:'members',name:cleanName(m[1])};
  m=/^(?:who (?:leads|runs|heads)|who is the leader of) (.+)$/.exec(q);if(m)return {intent:'section',name:cleanName(m[1]),kinds:['faction'],section:'faction-overview'};
  m=/^(?:what|which) (shields?|swords?|rings?|wands?|staff|staves|boots?|books?|daggers?|weapons?) (?:does|do) (.+?) (?:have|hold|own|carry|possess)$/.exec(q);
  if(m)return {intent:'inventory',name:cleanName(m[2]),filter:m[1]};
  m=/^(?:what|which) (?:items|equipment|gear|magic items) (?:does|do) (.+?) (?:have|hold|own|carry|possess)$/.exec(q)
    || /^(?:show me|list|what is|whats|what s) (.+?) s (?:inventory|items|equipment|gear)$/.exec(q);
  if(m)return {intent:'inventory',name:cleanName(m[1])};
  if(/^(?:what|which) (?:items|equipment|gear|magic items|loot) (?:do we have|are we carrying|does the party have|are in the party s possession|are in our possession)$/.test(q)||/^(?:list|show me) (?:our|the party s|the party) (?:inventory|items|gear|equipment)$/.test(q))return {intent:'inventory',name:null};
  m=/^(?:who has|who holds|who carries|who currently has|who is holding|who is carrying|who owns|who ended up with) (.+)$/.exec(q);if(m)return {intent:'holder',name:cleanName(m[1])};
  m=/^who did we (?:leave|give) (.+?) (?:with|to)$/.exec(q);if(m)return {intent:'holder',name:cleanName(m[1])};
  m=/^where did we (?:find|discover) (.+)$/.exec(q)||/^where was (.+?) (?:discovered|found)$/.exec(q)||/^where (.+?) was (?:discovered|found)$/.exec(q);
  if(m)return fieldRoute('discovered in',m[1]);
  m=/^(?:what|which) (?:district|ward|city|region|area|building) (?:is|was) (.+?) in$/.exec(q);if(m)return {intent:'where',name:cleanName(m[1]),kinds:['location']};
  m=/^(?:where is|where was|where s|where are|where is located) (.+?)(?: located)?$/.exec(q);if(m){const name=cleanName(m[1]);return {intent:'where',name,...(/^(?:ward|district|theatre|theater|city|tavern|inn|manor|alley|village|town|cave)$/.test(name)?{kinds:['location']}:{} )};}
  m=/^(?:(?:what do we know about|what are|what were) (?:the )?(?:powers|abilities|properties) of (.+)|what (?:abilities|powers|properties) (?:does|do) (.+?) have|what can (.+?) do|what does (.+?) (?:do|grant|provide|allow))$/.exec(q);if(m)return {intent:'section',name:cleanName(m[1]||m[2]||m[3]||m[4]),kinds:['item'],section:'abilities'};
  m=/^(?:who was (?:the )?(?:guy|person|man|woman|npc) (?:in|at)|who (?:was|were) (?:in|at)) (.+)$/.exec(q);
  if(m)return {intent:'location-people',name:cleanName(m[1])};
  m=/^(?:who (?:was involved in|participated in|took part in|was there for)|who (?:was|were) (?:the )?participants in) (.+)$/.exec(q);if(m)return {intent:'section',name:cleanName(m[1]),kinds:['event'],section:'participants'};
  m=/^(?:when did|when was) (.+?) (?:happen|occur|take place|held)$/.exec(q);if(m)return fieldRoute('dates',m[1]);
  m=/^(?:what happened (?:during|in|at)|give me a summary of (?:the )?event|summari[sz]e (?:the )?event) (.+)$/.exec(q);if(m)return {intent:'section',name:cleanName(m[1]),kinds:['event'],section:'event-summary'};
  m=/^(?:what was|what is|what s|whats) (?:the )?(?:story|history|background|backstory) of (.+)$/.exec(q);if(m)return {intent:'section',name:cleanName(m[1]),kinds:['npc','player','item','location','faction'],section:'history'};
  m=/^(?:when did (?:we|the party) (last|first) (?:meet|see|encounter|speak to)|when (?:was|did) (?:our|the) (last|first) (?:meeting|encounter) with) (.+)$/.exec(q);
  if(m)return {intent:'encounter',name:cleanName(m[3]),first:(m[1]||m[2])==='first'};
  m=/^(?:when was (.+?) last seen|when did (.+?) last appear)$/.exec(q);if(m)return {intent:'encounter',name:cleanName(m[1]||m[2]),first:false};
  m=/^when was (.+)$/.exec(q);if(m)return fieldRoute('dates',m[1]);
  m=/^(?:who is|who was|who s|whos) (.+)$/.exec(q);if(m)return {intent:'describe',name:cleanName(m[1]),kinds:['npc','player','faction']};
  m=/^(?:what is|what was|what s|whats|tell me about|what do we know about|give me information about|show me) (.+)$/.exec(q);if(m)return {intent:'describe',name:cleanName(m[1]),kinds:null};
  return null;
}
