// An answer is read-only. Link only exact names or approved aliases in the
// selected, already-player-visible release; never guess a destination.
import aliasConfig from './campaign-aliases.json' with {type:'json'};
const nameKey=s=>String(s).normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const WIKI_BASE='https://anotheregostar.github.io/obelisk/';
const slug=/^n-[a-f0-9]{24}$/;
const kinds=new Set(['npc','player','faction','quest','item','event','location','chapter','partydashboard','campaignhub']);
const generic=new Set(['the','a','an','none','unknown','unavailable','player','character','party','location','quest','item','event','group','the party','the vault','vault','city','the watch','watch','stone','the stone','current','previous','active','complete','completed','other','all','yes','no','open lord','the open lord','the docks','the wall','captain','lord','lady','master']);
const cache=new WeakMap();
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function eligible(s){return typeof s==='string'&&s.length>=3&&s.length<=120&&/\p{Lu}/u.test(s)&&!generic.has(s.toLowerCase())&&!/[\[\]<>\r\n]/.test(s);}
function scoped(engine,campaign){
 if(!engine?.docs||!campaign)return new Map();
 let m=cache.get(engine);if(!m){m=new Map();cache.set(engine,m)}
 if(m.has(campaign))return m.get(campaign);
 const labels=new Map();
 for(const d of engine.docs.values()){
  if(d.campaign!==campaign||!slug.test(d.id)||!kinds.has(d.kind))continue;
  const aliases=aliasConfig.aliases.filter(a=>a.campaign===campaign&&a.kind===d.kind&&nameKey(a.target)===nameKey(d.title)).flatMap(a=>a.names).filter(a=>engine.curatedAliases?.get(d.id)?.has(nameKey(a)));
  for(const s of [d.title,...(d.aliases||[]),...aliases]){
   if(!eligible(s))continue;const prior=labels.get(s)||new Set();prior.add(d.id);labels.set(s,prior);
  }
 }
 m.set(campaign,labels);return labels;
}
export const wikiUrl=r=>r&&slug.test(r.id)&&(!r.anchor||/^read-section-\d+$/.test(r.anchor))?WIKI_BASE+r.id+'.html'+(r.anchor?'#'+r.anchor:''):null;
export const kindColor=kind=>({player:0x0039ff,npc:0x17c500,location:0xceb000,event:0xa36aaa,quest:0xac7c26,item:0x008e9b,faction:0xff0076,partydashboard:0xff0000,chapter:0x6c0193,sessionsummary:0x6967a9,longsummary:0x6967a9,playersummary:0x6967a9,campaignhub:0x425d72})[kind]??0x425d72;
export function answerLinkSegments(text,engine,campaign,explicit=[]){
 const source=String(text??'');if(!source||!engine?.docs||!campaign)return [{text:source}];
 const labels=scoped(engine,campaign),chosen=new Map();
 for(const [label,ids] of labels)if(ids.size===1)chosen.set(label,[...ids][0]);
 // A row's source-renderer links can disambiguate an exact visible label.
 // Conflicting explicit labels remain plain; no ambiguous/hidden route is used.
 const linked=new Map();
 for(const r of explicit||[]){
  const d=engine.docs.get(r?.id),label=r?.label??r?.title;
  if(!d||d.campaign!==campaign||!slug.test(d.id)||!eligible(label))continue;
  const set=linked.get(label)||new Set();set.add(d.id);linked.set(label,set);
 }
 for(const [label,ids] of linked){if(ids.size===1)chosen.set(label,[...ids][0]);else chosen.delete(label);}
 const keys=[...chosen.keys()].sort((a,b)=>b.length-a.length||a.localeCompare(b));if(!keys.length)return [{text:source}];
 const pattern=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+keys.map(escapeRegex).join('|')+')(?![\\p{L}\\p{N}_])','gu');
 const out=[];let start=0;
 for(const match of source.matchAll(pattern)){
  const index=match.index,label=match[0],id=chosen.get(label),d=engine.docs.get(id);
  // Do not link a name that is part of an already authored URL or Markdown link.
  const wordStart=Math.max(source.lastIndexOf(' ',index-1),source.lastIndexOf('\n',index-1))+1;
  const prefix=source.slice(wordStart,index);
  if(/https?:\/\/|www\.|\]\(/i.test(prefix)||!d)continue;
  if(index>start)out.push({text:source.slice(start,index)});out.push({text:label,ref:{id,title:d.title,campaign,dKind:d.kind}});start=index+label.length;
 }
 if(start<source.length)out.push({text:source.slice(start)});
 return out.length?out:[{text:source}];
}
const escapeMarkdown=s=>String(s).replace(/[\\\[\]`]/g,'\\$&');
/** Fit whole links into the Discord character budget; keep unlinked words if
 * the full URL would exceed the cap, never truncate in the middle of a URL. */
export function discordLinkedText(text,engine,campaign,explicit=[],limit=1000,maxLinks=12){
 let raw=String(text??'');if(raw.length>limit)raw=raw.slice(0,limit-1)+'…';
 const segments=answerLinkSegments(raw,engine,campaign,explicit);
 let length=segments.reduce((n,x)=>n+escapeMarkdown(x.text).length,0),used=0;const seen=new Set();
 if(length>limit)return escapeMarkdown(raw.slice(0,Math.floor((limit-1)/2)))+'…';
 return segments.map(s=>{
  const plain=escapeMarkdown(s.text),url=wikiUrl(s.ref);
  if(!url||used>=maxLinks||seen.has(url))return plain;
  const link='['+plain+']('+url+')',next=length+link.length-plain.length;
  if(next>limit)return plain;
  used++;seen.add(url);length=next;return link;
 }).join('');
}
