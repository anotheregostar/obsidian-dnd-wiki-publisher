// Alternate identities are separate from lookup aliases, official titles,
// and the player's real identity. Only use the subject's published profile.
const people=['npc','player'];
const term='(?:aliases?|alises?|alais(?:es)?|alter egos?|alternate identit(?:y|ies)|alternative identit(?:y|ies)|other identit(?:y|ies)|personas?|disguises?|other names?|assumed names?|false names?)';
export function identityRoute(engine,raw,campaign,normalize){
 let q=normalize(raw).replace(/^(?:hey (?:obelisk|companion) |please |can you |could you |tell me |do we know |show me |list )+/,'').replace(/ please$/,'');
 if(!q||q.length>220)return null;
 const facet=/\b(?:disguises?|personas?|alter egos?|identit(?:y|ies)|assumed names?|false names?)\b/.test(q)?'identities':/\btitles?\b/.test(q)?'aliases and titles':'aliases';
 let m,subject='',possessive=false;
 for(const pattern of [
  new RegExp('^(?:what|who|which) (?:else )?(?:does|did|has|had) (.+?) (?:pose(?:d)? as|pretend(?:ed)? to be|impersonate(?:d)?|pass(?:ed)? (?:himself|herself|themselves) off as|go(?:ne)? by|call (?:himself|herself|themselves)|disguise(?:d)? (?:himself|herself|themselves) as)(?: besides .+)?$'),
  new RegExp('^(?:what|which) '+term+' (?:does|did|has|had) (.+?) (?:use|used|have|had|adopt|adopted|assume|assumed|go by)$'),
  new RegExp('^(?:what (?:are|is|were|was) |which )?(?:the names? of )?(?:the )?'+term+' (?:of|for) (.+)$'),
  new RegExp('^(?:what (?:are|is|were|was) |which )?(?:the names? of )?(.+?) '+term+'(?: titles?)?$')
 ]){
  m=pattern.exec(q);if(m){subject=m[1];possessive=pattern.source.endsWith('(?: titles?)?$');break}
 }
 if(!subject&&new RegExp('^(?:what (?:are|is|were|was) )?(?:their|his|her|its) '+term+'$').test(q))subject='it';
 if(!subject&&new RegExp('^'+term+'$').test(q))subject='it';
 if(!subject)return null;
 subject=subject.replace(/^(?:the |a |an )/,'').replace(/ s$/,'').trim();
 if(/^(?:his|her|their|its)$/.test(subject))subject='it';
 if(possessive&&subject.endsWith('s')&&subject.length>5&&!engine.matches(subject,campaign,people).some(x=>x.score>=100))subject=subject.slice(0,-1);
 if(!subject||subject.length>80)return null;
 // Never strip qualifiers to manufacture an entity. Ambiguity/fuzzy links
 // are handled by the ordinary campaign-scoped entity resolver.
 return {intent:'identity-aliases',name:subject,kinds:people,facet:/\b(?:pose|pretend|impersonate|pass|disguise)\b/.test(q)?'identities':facet};
}
const nameAfterCue=/(?:\b(?:appearances|aliases|identities|personas|disguises) (?:include|included|are|were)\b|\b(?:also |formerly )?known as\b|\b(?:used|adopted|assumed|took) (?:the |an? )?(?:alias|identity|persona|name)(?: of)?\b|\b(?:impersonated|posed as|pretended to be|disguised (?:himself|herself|themselves) as)\b|\b(?:revealed (?:himself|herself|themselves) as)\b)/i;
const normalizeName=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function identityPassages(d){
 const rows=[],seen=new Set();
 for(const s of d.sections||[]){
  if(!/^(?:current overview|general overview|overview|physical description|description|identity|background|backstory|current status|personality)$/i.test(s.heading))continue;
  for(const sentence of String(s.text||'').split(/(?<=[.!?])\s+/)){
   const m=nameAfterCue.exec(sentence);
   if(!m||sentence.length>700||/\b(?:not |never |might |possibly |rumou?r(?:ed)? |suspected |allegedly |claimed to )/i.test(sentence))continue;
   const rest=sentence.slice(m.index+m[0].length);
   if(!/\b[A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+)*/u.test(rest)||/^(?:\s+)(?:a|the)\s+(?:group|person|woman|man)\b/i.test(rest))continue;
   // Skip a statement about someone else's impersonation in a subject's
   // profile; the subject or a first-person profile pronoun must do the action.
   const before=sentence.slice(0,m.index);
   const exact=[d.title,...(d.aliases||[]).filter(n=>normalizeName(d.title).split(' ').includes(normalizeName(n)))].filter(x=>x&&x.length>=3).some(n=>normalizeName(before)===normalizeName(n)||normalizeName(before).startsWith(normalizeName(n)+' ')&&/^(?:(?:also|directly|previously|formerly|once|later|formerly|publicly|secretly|frequently|repeatedly|often|really|was|is|has|had|been|formerly) ?){1,4}$/.test(normalizeName(before).slice(normalizeName(n).length+1)));
   const self=/^(?:he|she|they)(?: (?:also|directly|previously|formerly|once|later|secretly|often|was|is|has|had|been)){0,4}$/i.test(before.trim())||/^(?:his|her|their|its|other) (?:other |established |recorded |known |alternate )*(?:appearances|aliases|identities|personas|disguises)\s*$/i.test(before.trim())||/^(?:appearances|aliases|identities|personas|disguises)\b/i.test(sentence)||/^(?:his|her|their|its|other)(?: (?:other|established|recorded|known|alternate)){0,4}$/i.test(before.trim())&&/^(?:appearances|aliases|identities|personas|disguises)\b/i.test(m[0]);
   if(!exact&&!self)continue;
   if(!seen.has(sentence)){seen.add(sentence);rows.push({sentence,s,list:/\b(?:include|included|are|were)\b/i.test(m[0])})}
  }
 }
 // Prefer explicit lists; an excerpt documents the association without
 // inventing a name or confusing the impersonated person with the persona.
 const ranked=rows.sort((a,b)=>Number(b.list)-Number(a.list)||b.sentence.length-a.sentence.length);
 const list=ranked.find(r=>r.list);
 const subject=new Set(normalizeName(d.title).split(' '));
 return ranked.filter(r=>{if(!list||r.list)return true;const names=(r.sentence.match(/\b[A-Z][a-zA-Z'’-]+\b/g)||[]).filter(n=>!subject.has(normalizeName(n))&&!['He','She','They','His','Her','Their','Also','During','As','The','In','At','When'].includes(n));return !names.length||names.some(n=>!normalizeName(list.sentence).split(' ').includes(normalizeName(n)))}).slice(0,3);
}
export async function answerIdentity(engine,route,campaign,{result,ref,normalize}){
 const a=engine.naturalChoose(route.name,campaign,people);if(a.error)return a.error;
 const d=await engine.fullDocument(a.d);
 if(d.campaign!==campaign||!people.includes(d.kind))return result('No published character record matches.',[],'not-found');
 const rows=identityPassages(d),text=[],refs=[];
 const invalid=/^(?:\[?unavailable\]?|\[?unknown\]?|not recorded|none|n\/a)$/i;
 const alias=[...new Set((d.aliases||[]).filter(x=>typeof x==='string'&&x.trim()&&!invalid.test(x)&&normalize(x)!==normalize(d.title)))];
 const titles=d.displayFields?.Titles||d.fields?.Titles;
 if(rows.length){text.push('Documented alternate identities / disguises:');for(const {sentence,s} of rows){text.push('• '+sentence);if(!refs.some(r=>r.anchor===s.anchor))refs.push(ref(d,s));}}
 if(route.facet!=='identities'&&alias.length){text.push('Recorded aliases / names (may include titles or shorthand, not necessarily disguises):\n'+alias.map(x=>'• '+x).join('\n'));refs.push(ref(d));}
 if(route.facet==='aliases and titles'&&titles&&!invalid.test(titles)){text.push('Recorded titles:\n'+titles);if(!refs.some(r=>r.anchor===null))refs.push(ref(d));}
 if(!text.length)return result('I couldn’t find an explicitly documented '+(route.facet==='identities'?'alternate identity or named disguise':'alias or alternate identity')+' for '+d.title+' in the published player notes. I won’t assume one from a title or another character’s appearance.',[ref(d)],'not-found');
 return result(d.title+'\n'+text.join('\n\n'),refs,'lookup');
}
