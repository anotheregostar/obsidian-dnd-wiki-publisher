// Typed paraphrases and reverse lookups over published catalog fields.
// No campaign-specific names or answers. Free-text matches remain attributed
// to the original recorded profile; they do not assert unrecorded relations.
import {normalize,ref,result,hasPhrase} from './engine.mjs';
import {sessionDate} from './natural-language.mjs';

const clean=s=>String(s||'').replace(/^(?:the|a|an) /,'').trim();
const field=(name,field,kinds)=>({intent:'field',name:clean(name),field,kinds});
const reverse=(kind,criteria,operation='profile')=>({intent:'reverse-profile',kind,criteria,operation});
const person=['player','npc'];
const CLASSES='artificer|barbarian|bard|cleric|druid|fighter|monk|paladin|ranger|rogue|sorcerer|warlock|wizard';
export function parseExtended(q){
 let m;
 if(/\b(?:private transcript|private transcripts|unpublished recording)\b/.test(q))return {intent:'unavailable',reason:'Companion cannot access private transcripts or unpublished recordings.'};
 if((m=/^who s (?:the |a |an )?([a-z][a-z -]{1,40}?) (?:in|at) (.+)$/.exec(q))&&/^(?:alchemist|bookseller|merchant|florist|engineer|smith|guard|assistant|librarian)$/.test(m[1]))return {intent:'occupation-place',name:m[2],filter:m[1]};
 // Resolve date-bearing renderer requests before broad note/renderer matching.
 const dates=[...q.matchAll(/\b(?:\d{4} \d{1,2} \d{1,2}|(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec) \d{1,2}(?:st|nd|rd|th)?(?: \d{4})?|\d{1,2}(?:st|nd|rd|th)? (?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?: \d{4})?)\b/g)].filter(m=>sessionDate(m[0]));
 const date=dates.length===1?dates[0][0]:null;
 if((m=/^(?:show|list|display|pull up)(?: me)? (.+?) s (?:session )?journal(?: entry)? (?:from|for|on) (.+)$/.exec(q))&&sessionDate(m[2]))return {intent:'journal',name:clean(m[1]),date:m[2]};
 if((m=/^(?:show|display|pull up)(?: me)? (.+?) s (?:last|latest|most recent) journal(?: entry)?$/.exec(q)))return {intent:'profile-view',name:clean(m[1]),facet:'latest-journal'};
 if(date){
   const facet=/\b(?:chronological timeline|session timeline|timeline)\b/.test(q)?'timeline':
     /\b(?:highlight reel|session highlights)\b/.test(q)?'highlights':
     /\b(?:unanswered questions|unresolved threads|loose ends)\b/.test(q)?'loose-ends':
     /\b(?:npcs|non player characters)\b/.test(q)&&/\b(?:spoke|met|talked|encountered|list)\b/.test(q)?'npcs':
     /\blocations?\b/.test(q)&&/\b(?:visit|visited|go|went)\b/.test(q)?'locations':
     /\b(?:key|major|important) discoveries\b/.test(q)?'clues':null;
   if(facet&&/\b(?:session|on|from|after|visit|spoke)\b/.test(q))return {intent:'session',facet,date};
 }
 if((m=/^did (.+?) attend (?:the )?(?:last|latest|most recent) session$/.exec(q)))return {intent:'attendance',name:clean(m[1]),kinds:['player'],date:null};
 // Preserve the distinction between the character's age label and a guessed age.
 if((m=/^how old (?:is|was|are) (.+?) (?:supposed to be|meant to be|currently|in game)$/.exec(q)))return field(m[1],'age',person);
 if((m=/^(?:what|which) (?:titles|nicknames|aliases|epithets) (?:has|have) (.+?) (?:been given|earned|received|acquired|picked up)$/.exec(q)))return field(m[1],'titles',person);
 if((m=/^(?:what|which) (?:was|is) (.+?) (?:called|known as|named) before(?: .+)?$/.exec(q)))return {intent:'former-name',name:clean(m[1]),kinds:person};
 if((m=/^(?:what|which) (?:is|was)?\s*(?:the )?(?:type|kind) of (terrain|climate) (?:of |in |is |was )?(.+)$/.exec(q)))return field(m[2],m[1],['location']);
 if((m=/^(?:what|which) (?:kind|type) of (?:building|structure|place|location) (?:is|was) (.+)$/.exec(q)))return field(m[1],'subtype',['location']);
 if((m=/^(?:what|which) resources (?:does|did) (.+?) (?:area )?have$/.exec(q)))return field(m[1],'resources',['location']);
 if((m=/^what (?:does|did) (.+?) s influence cover$/.exec(q)))return field(m[1],'influence',['faction']);
 if((m=/^(?:what|which) (?:(?:is|s|was) )?(?:the )?(?:ward|district|region) (?:containing|contains|that contains|that includes) (.+)$/.exec(q)))return field(m[1],'within',['location']);
 if((m=/^(?:does|did) (.+?) (?:require|need) attunement$|^(?:is|was) (.+?) attuned to (?:anyone|someone)$/.exec(q)))return field(m[1]||m[2],'attunement status',['item']);
 if((m=/^is (.+?) (?:an? )?artifact(?: or (?:just )?(?:an? )?(?:normal|ordinary) .+)?$/.exec(q)))return field(m[1],'rarity',['item']);
 if((m=/^(?:who|which of us) (?:owns|has|holds|carries) (.+)$/.exec(q))&&/^which of us/.test(q))return {intent:'holder',name:clean(m[1])};
 if((m=/^(?:where did we (?:pick up|acquire|obtain|get)) (.+?)(?: picked up| acquired| obtained)?$/.exec(q))&&!/\b(?:last|latest|previous|session)\b/.test(q))return field(m[1],'discovered in',['item']);
 if((m=/^(?:how did we (?:get|obtain|acquire)|where did we pick up) (.+)$/.exec(q)))return field(m[1],'discovered in',['item']);
 if((m=/^what (?:is|s|was) (?:the )?(?:party s name|name of (?:our|the) party)$/.exec(q)))return {intent:'party-name'};
 if((m=new RegExp('^(?:who(?: in (?:the |our )?party)?|which (?:member|character|player)(?: of (.+?))?) (?:is|was) (?:the |a |an )?('+CLASSES+')$').exec(q)))return reverse('player',[{field:'Class',value:m[2]},...(m[1]?[{field:'Party',value:clean(m[1])}]:[])]);
 if((m=new RegExp('^(?:what is|what s) (?:the )?name of (?:the )?('+CLASSES+')$').exec(q)))return reverse('player',[{field:'Class',value:m[1]}]);
 if((m=/^(?:what (?:is|s) (?:the )?name of|who (?:is|was)) (?:the )?(lord|lady|mayor|priest|guard|merchant|smith|alchemist|librarian)$/.exec(q)))return reverse('person',[{field:'title or class',value:m[1]}],'clarify');
 if((m=/^who (?:is|was) (?:the )?(half elf|half orc|human|elf|dwarf|halfling|tiefling|drow|kobold|gnome|dragonborn) (?:we (?:saw|met|encountered)) (?:in|at|near) .+$/.exec(q)))return reverse('person',[{field:'Race',value:m[1]}],'clarify');
 if((m=/^what happened (?:at|in) (?:the )?(cave|tavern|inn|bridge|tower|manor|temple|shop|village|town|forest|mine)$/.exec(q)))return {intent:'generic-location',name:m[1]};
 if((m=/^where can (?:i|we) find (.+?)(?: (?:we|the party) (?:bought|found|got|acquired))?$/.exec(q)))return {intent:'where',name:clean(m[1])};
 if((m=/^(?:who (?:is|was) (?:known as|called)|what (?:is|s) the name of (?:the )?(?:person|character) (?:known as|called)) (.+)$/.exec(q)))return reverse('person',[{field:'Titles',value:clean(m[1])}]);
 if((m=/^(?:what is|what s) (?:the )?name of (?:the )?(.+?) who goes by (.+)$/.exec(q)))return reverse('person',[{field:'Titles',value:clean(m[2])},{field:'Class',value:clean(m[1])}]);
 if((m=/^(?:who (?:is|was) (?:the )?|which (?:character|person|npc|player) (?:is|was) (?:a |an |the )?)(.+?) (?:who|whose|that) (.+)$/.exec(q))&&!/\b(?:item|quest|last session)\b/.test(m[1]))return reverse('person',[{field:'description',value:m[1]},{field:'description',value:m[2]}]);
 if((m=/^(?:which character|which player|which npc) (?:is|was) (?:a |an |the )?(.+)$/.exec(q)))return reverse(q.startsWith('which player')?'player':q.startsWith('which npc')?'npc':'person',[{field:'description',value:m[1]}]);
 if((m=/^who (?:captains|commanded|commands) (.+)$|^who (?:is|was) (?:the )?captain of (.+)$/.exec(q)))return reverse('npc',[{field:'description',value:'captain'},{field:'description',value:clean(m[1]||m[2])}]);
 if((m=/^(?:who (?:is|was) (?:the )?owner of|who owns) (?:the )?(?:tavern|inn|shop|building) (?:called |named )?(.+)$/.exec(q)))return reverse('npc',[{field:'description',value:'owner'},{field:'description',value:clean(m[1])}]);
 if((m=/^(?:what is|what s) (?:the )?name of (?:the )?(.+?) (?:for|of) (.+)$/.exec(q))&&/\b(?:engineer|merchant|captain|smith|guard|alchemist|florist|assistant|librarian|healer)\b/.test(m[1]))return reverse('npc',[{field:'description',value:m[1]},{field:'description',value:clean(m[2])}]);
 if((m=/^who (?:is|was|s) (?:the )?(.+?) (?:at|in) (.+)$/.exec(q))&&/\b(?:assistant|florist|alchemist|engineer|smith|merchant|guard)\b/.test(m[1])&&m[1].split(' ').length>1)return reverse('npc',[{field:'description',value:m[1]},{field:'description',value:clean(m[2])}]);
 if((m=/^what (?:was|is) (?:the )?role (?:did|does) (.+?) have(?: at .+)?$|^what role (?:did|does) (.+?) have(?: at .+)?$/.exec(q)))return {intent:'profile-role',name:clean(m[1]||m[2]),kinds:person};
 if((m=/^who (?:was|is) (.+?) s employer$/.exec(q)))return {intent:'profile-role',name:clean(m[1]),kinds:person};
 if((m=/^what (?:group|faction|organization) (?:is|was) (.+?) affiliated with$/.exec(q)))return field(m[1],'affiliations',person);
 if((m=/^(?:which|what) (?:item|equipment|magic item|thing) (?:protects us against|grants resistance to|provides resistance to) (.+?)(?: damage)?$/.exec(q)))return reverse('item',[{field:'description',value:'resistance'},{field:'description',value:m[1]}]);
 if((m=/^what (?:have we got|do we have|item do we have) that can (.+)$/.exec(q)))return reverse('item',[{field:'description',value:m[1]}]);
 if((m=/^what (?:can|does) (.+?) (?:do),? and who (?:is using it|uses it|holds it|has it)$/.exec(q)))return {intent:'item-profile-holder',name:clean(m[1]),kinds:['item']};
 if((m=/^how many charges does (.+?) (?:have|hold)$/.exec(q))){
   const n=/^(?:the )?(.+?) that (.+?) (?:carries|holds|has|owns)$/.exec(m[1]);
   return n?reverse('item',[{field:'description',value:clean(n[1])},{field:'Stored holder',value:n[2]}],'charges'):{intent:'item-charges',name:clean(m[1]),kinds:['item']};
 }
 return null;
}
const STOP=new Set('a an the of for to and is are was were be has have had with who whose that it its can did we our they s supposed called known named before after first former transformation'.split(' '));
// Small general semantic vocabulary. Never invent identities or campaign facts.
const MORPH={stores:'store',stored:'store',storing:'store',spells:'spell',later:'later',florist:'flower seller',captains:'captain',captained:'captain',commanded:'captain',commands:'captain',dwarven:'dwarf',elven:'elf',languages:'language',helm:'helmet',owner:'owner',owning:'owner',owns:'owner',painting:'painter',survivors:'survivor',survived:'survivor',hid:'conceal',hides:'conceal',conceals:'conceal',hidden:'conceal',house:'home',resistant:'resistance',protects:'resistance'};
const terms=s=>normalize(s).split(' ').filter(t=>t&&!STOP.has(t)).flatMap(t=>(MORPH[t]||t).split(' '));
const fieldValue=(d,k)=>Object.entries(d.fields||{}).find(([l])=>normalize(l)===normalize(k))?.[1]||'';
const displayValue=(d,k)=>Object.entries(d.displayFields||{}).find(([l])=>normalize(l)===normalize(k))?.[1]||fieldValue(d,k);
const good=s=>s&&!/^\[?(unknown|unavailable|not recorded|not specified)\]?$/i.test(s.trim());
const matches=(d,{field,value})=>{
 if(field==='title or class')return [d.title,fieldValue(d,'Titles'),fieldValue(d,'Class')].some(x=>hasPhrase(normalize(x),normalize(value)));
 if(field==='Race')return normalize(fieldValue(d,'Race'))===normalize(value);
 if(field==='Class'||field==='Party')return normalize(fieldValue(d,field)).replace(/^the /,'')===normalize(value).replace(/^the /,'');
 if(field==='Titles'||field==='Stored holder')return hasPhrase(normalize(fieldValue(d,field)),normalize(value));
 const query=terms(value);if(!query.length)return false;
 const hay=new Set(terms([d.title,d.summary,...Object.entries(d.fields||{}).filter(([k])=>/^(race|class|role|titles|affiliations|item type)$/i.test(k)).map(([,v])=>v)].join(' ')));
 return query.every(t=>hay.has(t));
};
const describe=(d)=>[d.title,good(d.summary)?d.summary:''].filter(Boolean).join(' — ');
const section=(d,re)=>d.sections?.find(s=>re.test(s.heading));
const number='(?:\\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)';
function chargeAnswer(d){
 const re=new RegExp('\\b(?:'+number+'(?:[- ]charge| charges?)|(?:holds?|has|maximum of|limit of) '+number+' charges?)\\b','i');
 const s=d.sections?.find(s=>/^(?:Overview|Abilities and Properties)/i.test(s.heading)&&re.test(s.text||''));
 if(!s)return result(d.title+' — no explicit charge capacity was found in the published item description.',[ref(d)],'not-found');
 const sentence=(s.text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[s.text]).find(t=>re.test(t))?.trim();
 return result(d.title+' — recorded charge capacity: '+sentence+' (This describes capacity, not remaining charges.)',[ref(d,s)]);
}
export async function executeExtended(e,r,c){
 if(r.intent==='generic-location'){
  const found=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='location'&&hasPhrase(normalize(d.title),normalize(r.name)));
  if(!found.length)return result('I couldn’t identify a published location from that description. Which location did you mean?',[],'ambiguous');
  const a=e.clarification(found.map(d=>({d,reason:d.summary||''})),r.name,found.length===1).error;
  return {...a,pending:{slot:'name',route:{intent:'section',kinds:['location'],section:'location-activity'},choices:a.choices}};
 }
 if(r.intent==='party-name'){
  const docs=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='player'&&good(fieldValue(d,'Party')));
  const names=[...new Set(docs.map(d=>fieldValue(d,'Party')))];return names.length?result('Recorded party '+(names.length>1?'names: ':'name: ')+names.join('; '),docs.slice(0,8).map(d=>ref(d))):result('No party name is recorded.',[],'not-found');
 }
 if(r.intent==='reverse-profile'){
  const kinds=r.kind==='person'?person:[r.kind];
  const found=[...e.docs.values()].filter(d=>d.campaign===c&&kinds.includes(d.kind)&&r.criteria.every(k=>matches(d,k)));
  if(!found.length)return result('I couldn’t confirm a published '+(r.kind==='person'?'person':r.kind)+' matching those details. Give me another clue or a name.',[],'not-found');
  if(found.length>1||r.operation==='clarify'){
    const a=e.clarification(found.map(d=>({d,reason:d.summary||Object.entries(d.fields||{}).filter(([k])=>/^(class|titles|role)$/i.test(k)).map(([k,v])=>k+': '+v).join('; ')})),'description',found.length===1).error;
    const route=r.operation==='charges'?{intent:'item-charges',kinds:['item']}:{intent:'describe',kinds};
    return {...a,pending:{slot:'name',route,choices:a.choices}};
  }
  const d=found[0];
  if(r.operation==='charges')return chargeAnswer(await e.fullDocument(d));
  const arr=[describe(d),...r.criteria.filter(k=>k.field!=='description').map(k=>k.field+': '+displayValue(d,k.field))];
  return result(arr.join('\n'),[ref(d)],'lookup',{subjects:[d.id],followUp:{intent:'describe',name:d.id,kinds}});
 }
 if(r.intent==='attendance'){
  const a=e.naturalChoose(r.name,c,['player']);if(a.error)return a.error;
  const latest=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind==='sessionsummary'&&d.date).sort((a,b)=>b.date.localeCompare(a.date))[0];
  if(!latest)return result('No published session was found.',[],'not-found');
  const doc=await e.fullDocument(latest),overview=doc.sections.find(s=>/^\d+\. Session Overview$/i.test(s.heading));
  const roster=/\bParty Present\s*\d+\s+present\s+(.+?)(?=\s+(?:Key Locations?|Quests?|Key Highlights?|Key Events?|Discovery)\b|$)/i.exec(overview?.text||'')?.[1];
  if(!roster)return result('No explicit attendance roster is recorded for '+doc.date+'.',[ref(doc,overview)],'not-found');
  const names=[a.d.title,...a.d.aliases,...(e.curatedAliases.get(a.d.id)||[])].map(normalize);
  const present=roster.split(/[,;]+/).some(x=>names.includes(normalize(x)));
  return result(doc.date+' — '+(present?a.d.title+' is listed as present.':a.d.title+' is not listed in the published attendance roster.')+'\nRecorded party: '+roster,[ref(doc,overview),ref(a.d)]);
 }
 if(!['former-name','profile-role','item-charges','item-profile-holder'].includes(r.intent))return null;
 const a=e.naturalChoose(r.name,c,r.kinds);if(a.error)return a.error;
 const d=await e.fullDocument(a.d);
 if(r.intent==='former-name'){
  const previous=displayValue(d,'Titles').split(/\n+/).map(t=>t.trim()).filter(t=>/\(former\)|\(previous\)/i.test(t));
  return previous.length?result(d.title+' — recorded former name: '+previous.join('; '),[ref(d)]):result('No explicitly marked former name is recorded for '+d.title+'.',[ref(d)],'not-found');
 }
 if(r.intent==='profile-role'){
  const val=['Titles','Role','Class','Affiliations'].map(k=>good(displayValue(d,k))?k+': '+displayValue(d,k):'').filter(Boolean);
  return d.summary||val.length?result([describe(d),...val].join('\n'),[ref(d)]):result('No role is explicitly documented for '+d.title+'.',[ref(d)],'not-found');
 }
 if(r.intent==='item-charges')return chargeAnswer(d);
 const aSec=section(d,/^(?:Abilities and Properties|Overview \/ Item Abilities|Item Abilities)/i)||section(d,/^Overview$/i);
 const holder=fieldValue(d,'Current Holder')||fieldValue(d,'Stored holder');
 return result(d.title+'\nRecorded item description: '+String(aSec?.display||aSec?.text||d.summary||'Not documented').slice(0,900)+'\nRecorded holder: '+(good(holder)?holder:'Not documented'),[ref(d,aSec)]);
}
