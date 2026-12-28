import {parseRendererQuestion,rendererAnswer,routeKindsForRenderer,safeSelector} from './renderer-catalogue.mjs';
import {executePlayerQuestion,PLAYER_ROUTE_KINDS} from './player-questions.mjs';
import {buildAliases,fuzzyVariants,fuzzyCandidates,safeFuzzy} from './name-resolution.mjs';
import {parseNaturalQuestion,sessionDate} from './natural-language.mjs';
// Pure, provider-independent and read-only. Answers reference the released wiki only.
const KIND_LABEL={npc:'NPC',player:'Player character',quest:'Quest',event:'Event',location:'Location',item:'Item',faction:'Faction',chapter:'Chapter',sessionsummary:'Session summary',longsummary:'Long summary',playersummary:'Player journal',campaignhub:'Campaign dashboard',partydashboard:'Party dashboard'};
const STOP=new Set('a an the is was were are be been did does do what when where who why how can could would should we i our they it its of to from for in on at with about and or as have has had last latest recent current status quest npc character item event location relationship relationships tell me find please'.split(' '));
export const normalize=s=>String(s??'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const MORPH={paid:'pay',payment:'pay',payments:'pay',paying:'pay',pays:'pay',met:'meet',meeting:'meet',meets:'meet',encountered:'encounter',encounters:'encounter',discovered:'discover',discoveries:'discover',discovery:'discover',investigated:'investigate',investigation:'investigate',secrets:'secret',clues:'clue',holders:'holder'};
export const words=s=>normalize(s).split(' ').filter(x=>x.length>1&&!STOP.has(x)).map(x=>Object.hasOwn(MORPH,x)?MORPH[x]:x);
const unique=x=>[...new Set(x)];
// Generic item categories use recorded type and title terms. Compound sword
// names resolve as category candidates, never as a guessed exact item.
const itemCategory=q=>({shields:'shield',swords:'sword',rings:'ring',wands:'wand',staves:'staff',books:'book',daggers:'dagger',weapons:'weapon',boot:'boots'}[q]||q);
const itemTypeMatches=(d,query)=>{
 const category=itemCategory(normalize(query));
 if(!['shield','sword','ring','wand','staff','boots','book','dagger','weapon'].includes(category))return false;
 const type=normalize(d.fields?.['Item type']),title=normalize(d.title);
 if(category==='sword')return [type,title].some(x=>/\b(?:sword|longsword|shortsword|greatsword|broadsword|claymore)\b/.test(x));
 return hasPhrase(type,category)||hasPhrase(title,category);
};
const partyKey=s=>normalize(s).replace(/^the /,'');
const mapResult=(value,fn)=>value&&typeof value.then==='function'?value.then(fn):fn(value);
const isUnknown=v=>!String(v??'').trim()||/^\[?(?:unknown|unavailable|not recorded|not specified|n\/a)\]?$/i.test(String(v).trim());
const shorten=(s,n=900)=>{s=String(s||'').trim();if(s.length<=n)return s;const i=s.lastIndexOf(' ',n-1);return s.slice(0,i>n*.65?i:n-1)+'…'};
const sentence=s=>shorten(s,800);
const present=s=>s?.display||s?.text||'';
const fieldDisplay=(d,k,v)=>d?.displayFields?.[k]||v;
function focusExcerpt(text,query,max=350){
  if(text.length<=max)return text;
  const tokens=unique(words(query)),parts=text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text];
  let best=0,score=-1;
  for(let i=0;i<parts.length;i++){const terms=new Set(words(parts[i]));let n=tokens.filter(w=>terms.has(w)).length*3;
    if(tokens.includes('pay')&&terms.has('pay')&&/\d[\d,]*\s*(?:gp|gold|platinum|pp|sp|cp)\b/i.test(parts[i]))n+=5;
    if(n>score){score=n;best=i}}
  const chosen=parts.slice(Math.max(0,best-1),best+2).join('').trim();
  if(chosen.length<=max)return (best>1?'… ':'')+chosen+(best+2<parts.length?' …':'');
  return (best>0?'… ':'')+shorten(parts[best].trim(),max-3)+(best+1<parts.length?' …':'');
}
export function result(text,refs=[],kind='lookup',extra={}){return {text,refs,kind,...extra}}
export function ref(d,s){return {id:d.id,title:d.title,campaign:d.campaign,anchor:s?.anchor??null,heading:s?.heading??null}}
export function hasPhrase(hay,needle){return (' '+hay+' ').includes(' '+needle+' ')}
function formatField(d,labels){return labels.flatMap(k=>Object.entries(d.fields).filter(([l])=>normalize(l)===normalize(k)).map(([l,v])=>l+': '+shorten(fieldDisplay(d,l,v),300))).join('\n')}
function latest(list){return list.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')))[0]}
function dateOption(value){const s=String(value||'').trim();return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s?s:null}
export class CompanionEngine {
  constructor(index,{aliasConfig}={}){
    if(index.schema!==1||!Array.isArray(index.documents)||!Array.isArray(index.relationships))throw Error('Unsupported index');
    this.index=index;this.docs=new Map();this.names=new Map();this.sections=[];this.postings=new Map();this.titleTerms=new Map();this.normalizedTitles=new Map();
    for(const d of index.documents){
      if(!Object.hasOwn(KIND_LABEL,d.kind)||!/^n-[a-f0-9]{24}$/.test(d.id)||this.docs.has(d.id))throw Error('Unexpected or duplicate public route');
      this.docs.set(d.id,d);this.titleTerms.set(d.id,new Set(words(d.title)));this.normalizedTitles.set(d.id,normalize(d.title)); const names=unique([d.title,...d.aliases].map(normalize).filter(Boolean));this.names.set(d.id,names);
      for(const s of d.sections){
        if(s.anchor!==null&&!/^read-section-\d+$/.test(s.anchor))throw Error('Invalid anchor');
        const idx=this.sections.length;this.sections.push({d,s,money:typeof s.money==='boolean'?s.money:/\b\d[\d,]*\s*(?:gp|gold|platinum|pp|sp|cp)\b/i.test(s.text)});
        // One compact posting per distinct term for each section. No repeated
        // full-corpus scans or model calls on routine queries.
        if(!index.postings){
          const bodyTerms=new Set(words(s.text));
          for(const w of unique([...this.titleTerms.get(d.id),...words(s.heading),...bodyTerms])){
            let p=this.postings.get(w);if(!p)this.postings.set(w,p=[]);p.push(idx*2+Number(bodyTerms.has(w)));
          }
        }
      }
    }
    if(index.postings){
      if(index.postingsFormat!=='body-flag-v1')throw Error('Unsupported search postings');
      for(const [w,ps] of Object.entries(index.postings)){
        if(!Array.isArray(ps)||ps.some(i=>!Number.isInteger(i)||i<0||i>=this.sections.length*2))throw Error('Invalid search postings');
        this.postings.set(w,ps);
      }
    }
    this.curatedAliases=buildAliases(this.docs,normalize,aliasConfig);
    this.fuzzyNames=new Map();
    for(const d of this.docs.values())this.fuzzyNames.set(d.id,fuzzyVariants(d,this.names.get(d.id),this.curatedAliases.get(d.id),normalize));
    for(const e of index.relationships)if(![e.from,e.to,e.source].every(id=>this.docs.get(id)?.campaign===e.campaign))throw Error('Non-visible relationship endpoint');
  }
  serializablePostings(){return Object.fromEntries(this.postings)}
  scope(c){return c?this.index.campaigns.find(x=>normalize(x)===normalize(c)):null}
  matches(query,campaign,kinds){const q=normalize(query);if(!q)return [];let out=[];
    for(const d of this.docs.values()){
      if(campaign&&d.campaign!==campaign||kinds&&!kinds.includes(d.kind))continue;
      let score=0,match=null;
      for(const n of this.names.get(d.id)){
        let value=0,kind='partial';
        if(n===q){value=100;kind=n===this.normalizedTitles.get(d.id)?'canonical':'alias';}
        else if(hasPhrase(q,n))value=70+n.length/100;
        else if(hasPhrase(n,q))value=50+q.length/100;
        if(value>score){score=value;match=kind;}
      }
      for(const n of this.curatedAliases.get(d.id)||[]){
        if(n===q&&score<100){score=100;match='alias';}
        else if(hasPhrase(n,q)&&score<50){score=50+q.length/100;match='partial';}
      }
      if(d.kind==='item'&&itemTypeMatches(d,q)&&score<50){score=50+q.length/100;match='partial';}
      if(score)out.push({d,score,match});
    }
    return out.sort((a,b)=>b.score-a.score||a.d.title.localeCompare(b.d.title));
  }
  clarification(candidates,query,suggestion=false){
    const shown=candidates.slice(0,6);
    const msg=suggestion&&shown.length===1?'Did you mean '+shown[0].d.title+'?'+(shown[0].reason?' '+shorten(shown[0].reason,180):'')+' Reply “yes” to confirm, or give another clue.':
      'Which one did you mean? I found these published notes:\n'+shown.map((x,i)=>(i+1)+'. '+x.d.title+' ('+KIND_LABEL[x.d.kind]+', '+x.d.campaign+')'+(x.reason?' — '+shorten(x.reason,140):'')).join('\n')+'\nReply with the number, name, or “something else”.';
    return {error:result(msg,shown.map(x=>ref(x.d,x.s)),suggestion?'suggestion':'ambiguous',{choices:shown.map(x=>x.d.id)})};
  }
  choose(query,campaign,kinds,{strict=false}={}){
    if(typeof query==='string'&&/^n-[a-f0-9]{24}$/.test(query)){
      const d=this.docs.get(query);if(d&&(!campaign||d.campaign===campaign)&&(!kinds||kinds.includes(d.kind)))return {d,match:'canonical'};
      return {error:result('That note is not available in this campaign release.',[],'not-found')};
    }
    const q=normalize(query),ms=this.matches(query,campaign,kinds).filter(x=>!strict||x.score>=100||x.score<70);
    if(ms.length){
      const best=ms[0].score;
      // A shorthand is not an exclusive identity. If it is also a complete
      // word/phrase in other eligible published titles, ask rather than let
      // a curated alias hide those alternatives. A unique full title wins.
      const exact=ms.filter(x=>x.match==='canonical');
      const exactKinds=new Set(ms.filter(x=>x.score>=100).map(x=>x.d.kind));
      const competing=ms.filter(x=>x.score>=100||exactKinds.has(x.d.kind)&&([this.normalizedTitles.get(x.d.id),...this.names.get(x.d.id),...(this.curatedAliases.get(x.d.id)||[])].some(n=>hasPhrase(n,q))||x.d.kind==='item'&&itemTypeMatches(x.d,q)));
      let candidates=strict&&exact.length===1?exact:
        strict&&best>=100&&competing.length>1?competing:ms.filter(x=>Math.floor(x.score)===Math.floor(best));
      if(strict&&kinds?.length===1&&kinds[0]==='location'&&/^(?:ward|district|theatre|theater|city|tavern|inn|manor|alley|village|town|cave)$/.test(q)){
        const named=candidates.filter(x=>this.normalizedTitles.get(x.d.id).endsWith(' '+q)||this.normalizedTitles.get(x.d.id)===q);
        const direct=named.filter(x=>!new RegExp('\\b(?:in|of|beneath|near)\\b.* '+q+'$').test(this.normalizedTitles.get(x.d.id)));
        if(direct.length)candidates=direct;
      }
      if(candidates.length>1)return this.clarification(candidates.map(x=>({...x,reason:x.d.summary||''})),query);
      if(strict&&exact.length===1)return {d:exact[0].d,match:'canonical',input:q};
      return {d:candidates[0].d,match:candidates[0].match,input:q};
    }
    const fuzzy=fuzzyCandidates(q,this.docs.values(),this.fuzzyNames,campaign,kinds);
    if(fuzzy.length){
      const best=fuzzy[0];
      if(safeFuzzy(best,fuzzy[1],q))return {d:best.d,match:'fuzzy',input:q};
      return this.clarification(fuzzy.filter(x=>best.score-x.score<.12),query,true);
    }
    return {error:result('I could not find a matching published note. Try /search or specify the campaign.',[],'not-found')};
  }
  describe(d){
    const info=d.sections.find(s=>s.heading==='Infobox')||d.sections[0];
    const labels=d.kind==='quest'?['Objective','Quest giver','Location','Reward']:d.kind==='player'?['Race','Class','Subclass','Level','Role']:d.kind==='item'?['Item type','Rarity','Attunement','Stored holder','Owner','Holder','Last known location']:['Race','Class','Titles','Affiliations','Location'];
    const fields=formatField(d,labels),source=ref(d,info),overview=d.summary?sentence(d.summary):sentence(present(info));
    const profile={ref:source,title:d.title,kind:d.kind,label:KIND_LABEL[d.kind],status:d.status||'',summary:overview,
      fields:labels.flatMap(k=>Object.entries(d.fields).filter(([l,v])=>normalize(l)===normalize(k)&&String(v||'').trim()).map(([l,v])=>({label:l,value:shorten(fieldDisplay(d,l,v),300)}))),
      image:(d.images||[]).find(x=>/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(x.asset))||null};
    return result([d.title+' · '+KIND_LABEL[d.kind],d.status?'Recorded status: '+d.status:'',overview,fields].filter(Boolean).join('\n'),[source], 'lookup',{profile});
  }
  search(query,campaign,kinds=null){
    const tokens=unique(words(query));if(!tokens.length)return [];
    const hits=new Map();
    for(const term of tokens){
      const ps=this.postings.get(term)||[],weight=1+Math.log((this.sections.length+1)/(ps.length+1));
      for(const packed of ps){
        const i=Math.floor(packed/2),body=packed%2;
        let hit=hits.get(i);if(!hit){hit={score:0,overlap:0,bodyHits:0};hits.set(i,hit)}
        hit.score+=weight;hit.overlap++;hit.bodyHits+=body;
      }
    }
    const q=normalize(query),ranked=[];
    for(const [i,hit] of hits){
      const {d,s,money}=this.sections[i];if(campaign&&d.campaign!==campaign||kinds&&!kinds.includes(d.kind))continue;
      if(hit.overlap<Math.max(1,Math.ceil(tokens.length*.5)))continue;
      const titleHits=tokens.filter(w=>this.titleTerms.get(d.id).has(w)).length;
      let score=hit.score+titleHits*2+hit.bodyHits*4+(hasPhrase(this.normalizedTitles.get(d.id),q)?15:0)+(s.heading==='Infobox'?1:0);
      if(tokens.includes('pay')&&money)score+=7;
      if(d.kind==='playersummary')score-=1;
      ranked.push({d,s,score,overlap:hit.overlap});
    }
    return ranked.sort((a,b)=>b.score-a.score||a.d.id.localeCompare(b.d.id)||a.s.heading.localeCompare(b.s.heading)).slice(0,24)
  }
  excerpts(query,campaign,kinds){
    const ranked=this.search(query,campaign,kinds);
    const out=[],seen=new Set(),counts=new Map();
    for(const x of ranked){const key=x.d.id+'|'+x.s.heading;if(seen.has(key)||(counts.get(x.d.id)||0)>=2)continue;seen.add(key);counts.set(x.d.id,(counts.get(x.d.id)||0)+1);out.push(x);if(out.length>=5)break;}
    if(out.length<5)for(const x of ranked){const key=x.d.id+'|'+x.s.heading;if(seen.has(key))continue;seen.add(key);out.push(x);if(out.length>=5)break;}
    return out;
  }
  evidence(query,campaign,kinds){
    return formatEvidence(this.excerpts(query,campaign,kinds),query);
  }
  questList(campaign,status='Active'){
    if(!campaign)return result('Choose a campaign to review its quests.',[],'ambiguous');
    const docs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='quest'&&normalize(d.status)===normalize(status));
    if(!docs.length)return result('No published quests with recorded status '+status+'.',[],'not-found');
    return result(campaign+' · '+status+' quests:\n'+docs.slice(0,10).map(d=>'• '+d.title+(d.fields.Objective?' — '+shorten(d.fields.Objective,100):'')).join('\n')+(docs.length>10?'\nSee the wiki for remaining quests.':''),docs.slice(0,10).map(d=>ref(d)));
  }
  itemHolder(query,campaign,where=false){
    const a=this.choose(query,campaign,['item']);if(a.error)return a.error;
    return mapResult(this.fullDocument(a.d),d=>{
      const section=d.sections.find(s=>/current state/i.test(s.heading)),fields=d.fields||{};
      const find=labels=>Object.entries(fields).find(([key,value])=>labels.includes(normalize(key))&&!isUnknown(value));
      const holder=find(['stored holder','current holder','holder','owner']),location=find(['last known location','location']);
      const direct=where?location||holder:holder;
      if(!direct)return result('No explicit '+(where?'location or holder':'holder')+' is recorded for '+d.title+'.',[ref(d,section)],'not-found');
      const lines=[d.title];
      if(where&&location)lines.push('Recorded last known location: '+fieldDisplay(d,location[0],location[1]));
      if(holder)lines.push('Recorded item-note holder: '+fieldDisplay(d,holder[0],holder[1]));
      if(!where&&location&&normalize(location[1])!==normalize(holder?.[1]))lines.push('Last known location: '+fieldDisplay(d,location[0],location[1]));
      if(where&&!location)lines.push('No separate physical location is recorded.');
      lines.push('This is the recorded item state, not proof of a dated custody transfer.');
      return result(lines.join('\n\n'),[ref(d,section)]);
    });
  }
  recap(campaign,date){
    if(!campaign)return result('Choose Waterdeep or Candlekeep for the session recap.',[],'ambiguous');
    let docs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='sessionsummary'&&d.date);
    if(date){const iso=dateOption(date);if(!iso)return result('Use a real session date (YYYY-MM-DD).',[],'invalid');docs=docs.filter(d=>d.date===iso);}
    const d=latest(docs);if(!d)return result('No published session summary matches that date.',[],'not-found');
    const secs=d.sections.filter(s=>/prose summary|session highlights/i.test(s.heading));const selected=secs.length?secs:[d.sections[0]];
    return result(d.title+'\n'+shorten(selected.slice(0,2).map(present).join('\n\n'),1350),selected.slice(0,2).map(s=>ref(d,s)));
  }
  relationships(source,target,campaign){
    const a=this.choose(source,campaign,['npc','player','faction']);if(a.error)return a.error;
    const b=target?this.choose(target,a.d.campaign,['npc','player','faction']):null;if(b?.error)return b.error;
    const rows=this.index.relationships.filter(e=>(e.from===a.d.id||e.to===a.d.id)&&(!b||e.from===b.d.id||e.to===b.d.id));
    if(!rows.length)return result('No explicit, published directional relationship was found. That does not establish a neutral or friendly status.',[ref(a.d),...(b?[ref(b.d)]:[])],'not-found');
    const selected=rows.sort((x,y)=>Number(y.from===a.d.id)-Number(x.from===a.d.id)||String(y.date||'').localeCompare(String(x.date||''))).slice(0,8);
    return result('Recorded relationships (direction shown):\n'+selected.map(e=>this.docs.get(e.from).title+' → '+this.docs.get(e.to).title+': '+(e.status||e.type)+(e.description?' — '+shorten(e.description,105):'')+(e.date?' ('+e.date+')':'')).join('\n')+(rows.length>selected.length?'\n'+(rows.length-selected.length)+' more recorded connections; see wiki.':''),unique(selected.map(e=>e.source)).map(id=>ref(this.docs.get(id))));
  }
  lastEncounter(query,campaign){
    const a=this.choose(query,campaign,['npc','player']);if(a.error)return a.error;
    const found=latest(a.d.sections.filter(s=>s.date&&/timeline/i.test(s.heading)));
    if(!found)return result('No dated timeline entry is documented for '+a.d.title+'.',[ref(a.d)],'not-found');
    return result('Most recent dated timeline entry for '+a.d.title+': '+found.date+'\n'+sentence(present(found)),[ref(a.d,found)]);
  }
  fullDocument(d){return d;}
  naturalChoose(name,campaign,kinds){
    return this.choose(name,campaign,kinds,{strict:true});
  }
  async subjectPossibilities(clue,campaign,kinds,preferred=[]){
    // Search only the permitted release. Neither title overlap nor a note
    // mentioning a clue asserts that the note is the answer.
    if(!campaign)return [];
    const q=normalize(clue),tokens=unique(words(clue)).filter(t=>t.length>=3);
    if(!tokens.length||q.length>180)return [];
    const eligible=d=>d?.campaign===campaign&&(!kinds||kinds.includes(d.kind))&&!['sessionsummary','longsummary','playersummary','campaignhub','partydashboard'].includes(d.kind);
    const candidates=new Map();
    const add=(d,score,reason,s)=>{if(!eligible(d))return;const prior=candidates.get(d.id);if(!prior||prior.score<score)candidates.set(d.id,{d,score,reason,s});};
    for(const d of this.docs.values()){
      if(!eligible(d))continue;
      const names=[...this.names.get(d.id),...(this.curatedAliases.get(d.id)||[])];
      if(names.some(n=>hasPhrase(n,q)||tokens.length>1&&tokens.every(w=>words(n).includes(w))))add(d,100,d.summary||'Published title or alias matches.');
      else if(d.kind==='item'&&itemTypeMatches(d,q))add(d,95,'Recorded item type: '+(d.fields?.['Item type']||d.title));
      else if(tokens.length>=2||tokens.length===1&&tokens[0].length>=4){
        const summary=normalize(d.summary||'');
        if(hasPhrase(summary,q)||tokens.length>=2&&tokens.every(t=>words(summary).includes(t)))add(d,70,d.summary);
      }
    }
    // Refine previous options with a new descriptive clue, using their
    // actual visible note bodies rather than retaining user question text.
    const prior=await Promise.all(preferred.slice(0,6).map(id=>this.docs.get(id)).filter(eligible).map(d=>this.fullDocument(d)));
    for(const d of prior){
      for(const s of d.sections||[]){
        const body=normalize(s.text),bodyTerms=new Set(words(s.text));
        if(hasPhrase(body,q)||tokens.length>=2&&tokens.every(t=>bodyTerms.has(t)))add(d,90,focusExcerpt(present(s),clue,160),s);
      }
    }
    // A descriptive reply normally narrows the existing choice list.
    // Only expand outside it when none of those records match the clue;
    // explicitly naming another record is handled separately.
    const narrowed=[...candidates.values()].filter(x=>preferred.includes(x.d.id));
    if(narrowed.length)return narrowed.sort((a,b)=>b.score-a.score||a.d.title.localeCompare(b.d.title)).slice(0,6);
    // The segmented Worker has the same revision-checked evidence search as
    // the browser; it retrieves bounded posting buckets and candidate notes.
    if(candidates.size<6&&tokens.length>=2){
      const evidence=await this.evidence(clue,campaign,kinds);
      for(const h of evidence.evidence||[]){
        const d=this.docs.get(h.ref.id),body=normalize(h.text),terms=new Set(words(h.text));
        if(hasPhrase(body,q)||tokens.every(t=>terms.has(t)))add(d,60,focusExcerpt(h.text,clue,160),{anchor:h.ref.anchor,heading:h.ref.heading});
      }
    }
    return [...candidates.values()].sort((a,b)=>b.score-a.score||a.d.title.localeCompare(b.d.title)).slice(0,6);
  }
  async clarifySubject(clue,campaign,route,slot='name',preferred=[]){
    const choices=await this.subjectPossibilities(clue,campaign,this.routeKinds(route,slot),preferred);
    if(!choices.length)return null;
    const answer=this.clarification(choices,clue,choices.length===1).error;
    return {...answer,pending:{slot,route:this.contextRoute(route),choices:answer.choices}};
  }
  fieldAnswer(name,field,campaign,kinds){
    let a=this.naturalChoose(name,campaign,kinds);
    // Multiple subjects for a simple attribute, not for conclusions/questions
    // about relationships. Only answer the set if every name can be resolved.
    if(a.error?.kind==='not-found'&&/\band\b/.test(name)){
      const names=name.split(/\s+and\s+/).filter(Boolean);
      if(names.length>=2&&names.length<=4){
        const resolved=names.map(n=>this.naturalChoose(n,campaign,kinds));
        if(resolved.every(x=>!x.error)){
          const values=resolved.map(x=>this.fieldForDocument(x.d,field));
          const merge=rs=>result(rs.map(r=>r.text).join('\n'),rs.flatMap(r=>r.refs),rs.every(r=>r.kind==='lookup')?'lookup':'not-found',{subjects:resolved.map(x=>x.d.id),followUp:{intent:'field',field,kinds}});
          return values.some(v=>v&&typeof v.then==='function')?Promise.all(values).then(merge):merge(values);
        }
      }
    }
    return a.error||this.fieldForDocument(a.d,field);
  }
  fieldForDocument(d,field){
    const get=doc=>{
      let labels=[field];
      if(field==='location'&&doc.kind==='location')return this.whereAnswer(doc.id,doc.campaign);
      if(field==='location'&&doc.kind==='item')return this.itemHolder(doc.id,doc.campaign,true);
      if(field==='discovered in')labels=['discovered in','found in'];
      if(field==='within')labels=['contained in','within','parent location'];
      if(field==='attunement status')labels=['attunement status','attunement'];
      const match=Object.entries(doc.fields||{}).find(([key])=>labels.includes(normalize(key)));
      if(!match||isUnknown(match[1]))return result(doc.title+' — '+field+': not documented in the published note.',[ref(doc)],'not-found');
      const display=shorten(fieldDisplay(doc,match[0],match[1]),900);
      return result(doc.title+' — '+match[0]+':'+(display.includes('\n')?'\n':' ')+display+
        (field==='stored holder'?' (recorded item-note value; not necessarily a verified custody transfer)':'')+
        (field==='reward'?' (recorded offer; not necessarily received)':''),[ref(doc)]);
    };
    if(d.fields&&Object.keys(d.fields).length)return get(d);
    return mapResult(this.fullDocument(d),get);
  }
  statusAnswer(name,campaign,kinds){
    const a=this.naturalChoose(name,campaign,kinds);if(a.error)return a.error;
    const d=a.d;if(isUnknown(d.status))return result('No explicit status is recorded for '+d.title+'.',[ref(d)],'not-found');
    return result(d.title+' — recorded status: '+d.status,[ref(d)]);
  }
  sectionAnswer(name,campaign,kinds,section){
    const a=this.naturalChoose(name,campaign,kinds);if(a.error)return a.error;
    const selectors={
      received:/^Quest Rewards \/ Received$/i,promised:/^Quest Rewards \/ Promised$/i,
      objectives:/^Objectives & Progress(?: \/ Objective checklist)?$/i,
      abilities:/^(?:Abilities and Properties|Overview \/ Item Abilities|Item Abilities)(?: \/|$)/i,
      participants:/^NPC\/PC Involvement$/i,
      'event-summary':/^Event Summary$/i,'location-activity':/^Events & Interactions|Encounters & Events/i,'item-activity':/^Current State|Significant Activity/i,'faction-overview':/^Current Overview$/i,
      history:/^(?:History & Lore|Historical|Backstory|Character Backstory|Current overview)(?: \/|$)/i
    };
    return mapResult(this.fullDocument(a.d),d=>{
      let ss=d.sections.filter(s=>selectors[section]?.test(s.heading));
      if(section==='objectives')ss=ss.sort((x,y)=>Number(/checklist/i.test(y.heading))-Number(/checklist/i.test(x.heading)));
      if(!ss.length)return result('No matching published '+section+' section is available for '+d.title+'.',[ref(d)],'not-found');
      const selected=ss.slice(0,2);
      const label=section==='objectives'?'Recorded objectives and progress (includes completed steps)':section==='participants'?'Recorded NPC/PC involvement (roles as recorded)':section==='history'?'Recorded history/background':section==='faction-overview'?'Recorded faction overview (leadership as described, not inferred)':section==='location-activity'?'Recorded location events and interactions':section==='item-activity'?'Recorded item state and activity (not an inferred outcome)':section==='received'?'Recorded rewards received':section==='promised'?'Recorded rewards promised':section==='abilities'?'Recorded abilities and properties':'Recorded event summary';
      const prior=section==='objectives'&&d.status?'Recorded status: '+d.status+'\n':'';
      return result(d.title+' — '+label+'\n'+prior+shorten(selected.map(present).join('\n\n'),1250)+(ss.length>selected.length?'\nMore details in the wiki.':''),selected.map(s=>ref(d,s)));
    });
  }
  sessionAnswer(campaign,date,facet){
    if(!campaign)return result('Choose Waterdeep or Candlekeep for session questions.',[],'ambiguous');
    let docs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='sessionsummary'&&d.date);
    if(date){
      const parsed=sessionDate(date);
      if(!parsed)return result('That is not a valid session date. Use a real session date such as 2026-11-21.',[],'invalid');
      docs=docs.filter(d=>parsed.date?d.date===parsed.date:d.date.slice(5)===parsed.monthDay);
      if(docs.length>1)return result('More than one published session matches that month and day. Which year?\n'+docs.map(d=>'• '+d.date).join('\n'),docs.map(d=>ref(d)),'ambiguous');
    }
    const d=latest(docs);if(!d)return result('No published session summary matches that date.',[],'not-found');
    if(facet==='recap')return this.recap(campaign,d.date);
    if(facet==='date')return result('Most recent published '+campaign+' session: '+d.date,[ref(d)]);
    return mapResult(this.fullDocument(d),doc=>{
      const overview=doc.sections.find(s=>/^\d+\. Session Overview$/i.test(s.heading));
      if(facet==='party'||facet==='location'){
        // The visible dashboard lists party and location. Never infer attendance
        // from the campaign roster or reconstruct an unrecorded location.
        const text=overview?.text||'';
        const party=/^Party\s+\d+\s+([\s\S]+?)(?=\s+(?:Location|Quests|Discovery)\b|$)/.exec(text);
        const loc=/\bLocation\s+([\s\S]+?)(?=\s+(?:Quests|Discovery)\b|$)/.exec(text);
        const value=facet==='party'?party?.[1]:loc?.[1];
        if(!value||isUnknown(value))return result('No explicit '+(facet==='party'?'party list':'session location')+' was found in the published session dashboard.',[ref(doc,overview)],'not-found');
        return result(doc.title+'\n'+(facet==='party'?'Party listed in the session dashboard: ':'Location listed in the session dashboard: ')+shorten(value,950),[ref(doc,overview)]);
      }
      const selector={loot:/Items and Loot/i,'key-events':/Key Events/i,highlights:/Session Highlights/i,timeline:/Chronological Session Timeline/i,quests:/Quest Updates/i,clues:/Clues, Mysteries|Unresolved Threads|Information, Lore, Secrets, Hints/i,'loose-ends':/Clues, Mysteries|Unresolved Threads/i,events:/Key Events|Session Highlights/i,npcs:/NPCs and Other Entities|NPC Interaction Summary/i,locations:/Related Notes \/ Locations/i,factions:/Faction Changes/i,decisions:/Decisions & Consequences/i}[facet];
      const rendered=(doc.renderers||[]).filter(r=>selector?.test(r.heading));
      if(rendered.length){
        // Key Events and Session Highlights are separate native renderers.
        // Prefer the exact requested section, not a mixture of both.
        const card=facet==='events'?(rendered.find(r=>/Key Events/i.test(r.heading))||rendered[0]):rendered[0];
        if(card.records.length){
          const label=card.heading.split(' / ').at(-1);
          return result(doc.title+' — '+card.heading+' ('+card.records.length+' recorded entries). See the cards below.',[ref(doc,card)],'lookup',{cards:{title:label+' · '+doc.title,ref:ref(doc,card),records:card.records}});
        }
      }
      const sections=doc.sections.filter(s=>selector?.test(s.heading));
      if(facet==='loose-ends')sections.sort((a,b)=>Number(/Unresolved Threads/i.test(b.heading))-Number(/Unresolved Threads/i.test(a.heading)));
      if(!sections.length)return result('No published '+facet+' section was recorded for '+doc.date+'.',[ref(doc)],'not-found');
      const selected=sections.slice(0,3);
      return result(doc.title+' — recorded '+facet+'\n'+shorten(selected.map(s=>s.heading.replace(/:$/,'')+':\n'+present(s)).join('\n\n'),1350),selected.map(s=>ref(doc,s)));
    });
  }
  entityList(campaign,kind,status){
    if(!campaign)return result('Choose a campaign for this list.',[],'ambiguous');
    const docs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind===kind&&(!status||normalize(d.status)===normalize(status)));
    if(!docs.length)return result('No matching published records were found.',[],'not-found');
    const shown=docs.slice(0,10);
    return result(campaign+' — '+(kind==='player'?'published player character roster':(status||'recorded')+' '+(kind==='faction'?'factions':kind))+'\n'+shown.map(d=>'• '+d.title+(d.fields.Party?' ('+d.fields.Party+')':'')).join('\n')+(docs.length>shown.length?'\n'+(docs.length-shown.length)+' more records in the wiki.':''),shown.map(d=>ref(d)));
  }
  countAnswer(campaign,kind,status){
    if(!campaign)return result('Choose a campaign for this count.',[],'ambiguous');
    const records=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind===kind&&(!status||normalize(d.status)===normalize(status)));
    const label=kind==='sessionsummary'?'published session summaries':kind==='player'?'published player-character profiles':(status||'published')+' quests';
    return result(campaign+' — '+records.length+' '+label+'. This counts published records only.',records.slice(0,10).map(d=>ref(d)));
  }
  levelRank(campaign,descending){
    if(!campaign)return result('Choose a campaign for this comparison.',[],'ambiguous');
    const docs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='player');
    const known=docs.filter(d=>/^\d+$/.test(String(d.fields.Level??'').trim()));
    if(!known.length)return result('No numeric character levels are documented.',docs.slice(0,10).map(d=>ref(d)),'not-found');
    const levels=known.map(d=>Number(d.fields.Level)),level=descending?Math.max(...levels):Math.min(...levels);
    const winners=known.filter(d=>Number(d.fields.Level)===level);
    return result((descending?'Highest':'Lowest')+' recorded level in '+campaign+': '+level+' — '+winners.map(d=>d.title).join(', ')+'.'+(docs.length>known.length?' '+(docs.length-known.length)+' profile(s) have no numeric recorded level.':''),winners.map(d=>ref(d)));
  }
  firstSession(campaign){
    if(!campaign)return result('Choose a campaign for session questions.',[],'ambiguous');
    const docs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='sessionsummary'&&d.date).sort((a,b)=>a.date.localeCompare(b.date));
    return docs.length?result('Earliest published '+campaign+' session: '+docs[0].date,[ref(docs[0])]):result('No dated published session summary was found.',[],'not-found');
  }
  inventoryAnswer(name,campaign,filter=null){
    if(!campaign)return result('Choose a campaign for the recorded inventory.',[],'ambiguous');
    const pcs=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='player');
    const parties=unique(pcs.map(d=>d.fields.Party).filter(v=>!isUnknown(v)));
    let holder=null,holderDoc=null;
    if(name){
      const party=parties.find(p=>partyKey(p)===partyKey(name));
      if(party)holder=party;
      else{
        const a=this.naturalChoose(name,campaign,['player','npc','faction']);if(a.error)return a.error;
        holder=a.d.title;holderDoc=a.d;
      }
    }
    const names=holder?[holder]:[...parties,...pcs.map(d=>d.title),'The Party'];
    const entries=[...this.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='item'&&(!filter||itemTypeMatches(d,filter))).filter(d=>{
      const stored=d.fields['Stored holder']??'';
      if((!holder&&/\bin party(?: s)? possession\b/.test(normalize(d.status)))||names.some(n=>hasPhrase(normalize(stored),normalize(n))))return true;
      // Only uniquely matched exact aliases in this campaign; no fuzzy custody guesses.
      const candidates=this.matches(stored,campaign,['player','npc','faction']).filter(x=>x.score===100);
      return candidates.length===1&&(holderDoc?candidates[0].d.id===holderDoc.id:!holder&&pcs.some(pc=>pc.id===candidates[0].d.id));
    });
    if(!entries.length)return result('No matching stored item-note holder is documented for '+(holder||'the party')+'. That does not establish an empty inventory.',[],'not-found');
    const shown=entries.slice(0,10);
    return result('Recorded item notes for '+(holder||campaign+' party')+' (stored holder/status; not a verified live inventory):\n'+shown.map(d=>'• '+d.title+' — '+(d.fields['Stored holder']||'holder not recorded')+(d.status?' ('+d.status+')':'')).join('\n')+(entries.length>shown.length?'\n'+(entries.length-shown.length)+' additional matching item notes.':''),shown.slice(0,10).map(d=>ref(d)));
  }
  memberAnswer(name,campaign){
    const players=[...this.docs.values()].filter(d=>d.kind==='player'&&(!campaign||d.campaign===campaign)&&partyKey(d.fields.Party)===partyKey(name));
    if(players.length)return result('Published player-character profiles listing '+players[0].fields.Party+' as party (not session attendance):\n'+players.map(d=>'• '+d.title).join('\n'),players.map(d=>ref(d)));
    return this.fieldAnswer(name,'known members',campaign,['faction']);
  }
  journalAnswer(name,campaign,date,facet){
    const a=this.naturalChoose(name,campaign,['player']);if(a.error)return a.error;
    const character=a.d,c=character.campaign;
    const dates=[...this.docs.values()].filter(d=>d.campaign===c&&d.kind==='sessionsummary'&&d.date);
    let eligible=dates;
    if(date){
      const parsed=sessionDate(date);if(!parsed)return result('Use a valid session date.',[],'invalid');
      eligible=dates.filter(d=>parsed.date?d.date===parsed.date:d.date.slice(5)===parsed.monthDay);
      if(eligible.length>1)return result('Which year? More than one session matches that day.\n'+eligible.map(d=>'• '+d.date).join('\n'),eligible.map(d=>ref(d)),'ambiguous');
    }
    const session=latest(eligible);
    if(!session)return result('No published session matches that date.',[],'not-found');
    // Journal names are linked only by the exact published character title or
    // recorded alias at the beginning of the journal's title, and the session date.
    const aliases=this.names.get(character.id);
    const journals=[...this.docs.values()].filter(d=>d.campaign===c&&d.kind==='playersummary'&&d.date===session.date&&aliases.includes(normalize(d.title.split(/ Summary - /i)[0])));
    if(journals.length!==1)return result('No uniquely matching published player journal was found for '+character.title+' on '+session.date+'.',[ref(session)],'not-found');
    return mapResult(this.fullDocument(journals[0]),d=>{
      const filter=facet==='quotes'?/Notable Quotes/i:facet==='next'?/Recorded next steps|Thinking About Next/i:/Memorable Moments(?! & Quotes \/ Notable)|What Changed for Me|Player Journal Entry|character moments/i;
      const ranked=d.sections.filter(s=>filter.test(s.heading));
      if((facet==='quotes'||facet==='next')&&!ranked.length)return result('No recorded '+(facet==='quotes'?'quotes':'next steps')+' were found in the published journal.',[ref(d)],'not-found');
      const rank=s=>/Memorable Moments$/i.test(s.heading)?0:/What Changed for Me|character moments/i.test(s.heading)?1:2;
      const ss=ranked.length?ranked.sort((a,b)=>rank(a)-rank(b)).slice(0,3):d.sections.slice(0,3);
      const label=facet==='quotes'?'recorded journal quotes':facet==='next'?'recorded next steps from the latest journal':'recorded player journal (not a complete list of actions)';
      return result(d.title+' — '+label+'\n'+shorten(ss.map(s=>s.heading.replace(/:$/,'')+':\n'+present(s)).join('\n\n'),1300),ss.map(s=>ref(d,s)));
    });
  }
  encounterAnswer(name,campaign,first=false){
    const a=this.naturalChoose(name,campaign,['npc','player']);if(a.error)return a.error;
    const get=d=>{
      const dated=d.sections.filter(s=>s.date&&/timeline/i.test(s.heading)).sort((x,y)=>x.date.localeCompare(y.date));
      const s=first?dated[0]:dated.at(-1);
      if(!s)return result('No dated timeline entry is documented for '+d.title+'.',[ref(d)],'not-found');
      return result((first?'Earliest':'Most recent')+' dated timeline entry for '+d.title+': '+s.date+'\n\n'+sentence(present(s)),[ref(d,s)]);
    };
    // First occurrence intentionally loads all dated headings. Latest can use
    // the compact verified catalog entry, not a mention in an unrelated note.
    return first?mapResult(this.fullDocument(a.d),get):get(a.d);
  }
  imageAnswer(name,campaign){
    const a=this.naturalChoose(name,campaign,['npc','player','location','item','event','quest','faction','chapter']);if(a.error)return a.error;
    return mapResult(this.fullDocument(a.d),d=>{
      const images=(d.images||[]).filter(x=>/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(x.asset));
      if(!images.length)return result('No published artwork was found for '+d.title+'.',[ref(d)],'not-found');
      return result(d.title+' — '+images.length+' published image'+(images.length===1?'':'s')+(images.length>8?'; showing the first 8.':'.'),[ref(d)],'lookup',{images:images.slice(0,8).map(x=>({...x,ref:ref(d)}))});
    });
  }
  whereAnswer(name,campaign){
    const a=this.naturalChoose(name,campaign,['location','item','npc','player','event']);
    if(a.error)return a.error;
    if(a.d.kind==='item')return this.itemHolder(a.d.id,campaign,true);
    return mapResult(this.fullDocument(a.d),async d=>{
      const field=(doc,labels)=>Object.entries(doc.fields||{}).find(([k,v])=>labels.includes(normalize(k))&&!isUnknown(v));
      if(d.kind!=='location'){
        const match=field(d,['location','current location','last known location','located in']);
        if(!match)return result('No explicit current location is documented for '+d.title+'.',[ref(d)],'not-found');
        return result(d.title+'\n\nRecorded '+match[0].toLowerCase()+': '+shorten(fieldDisplay(d,match[0],match[1]),850),[ref(d)]);
      }
      // Follow only explicitly recorded parent-location fields; exact unique
      // same-campaign target only. Never infer a ward or city from a name.
      const labels=['contained in','within','parent location','location','located in'];
      const chain=[],refs=[ref(d)],seen=new Set([d.id]);let current=d,firstParent=null;
      for(let step=0;step<4;step++){
        const parent=field(current,labels);if(!parent)break;
        const value=String(parent[1]).trim();
        const exact=[...this.docs.values()].filter(x=>x.campaign===d.campaign&&x.kind==='location'&&this.names.get(x.id)?.includes(normalize(value)));
        if(exact.length===1&&seen.has(exact[0].id))break;
        chain.push(value);if(exact.length!==1)break;
        current=field(exact[0],labels)?exact[0]:await this.fullDocument(exact[0]);seen.add(current.id);refs.push(ref(current));if(!firstParent)firstParent=current;
      }
      if(!chain.length)return result('No explicit parent location is documented for '+d.title+'.',[ref(d)],'not-found');
      const lines=[d.title,'Recorded location: '+chain.join(' → ')];
      if(firstParent?.summary)lines.push(firstParent.title+': '+sentence(firstParent.summary));
      else if(d.summary)lines.push(sentence(d.summary));
      return result(lines.join('\n\n'),refs);
    });
  }
  relationshipNatural(name,target,campaign,filter){
    const a=this.naturalChoose(name,campaign,['npc','player','faction']);if(a.error)return a.error;
    const b=target?this.naturalChoose(target,a.d.campaign,['npc','player','faction']):null;if(b?.error)return b.error;
    if(!filter)return this.relationships(a.d.id,b?.d.id,a.d.campaign);
    const rows=this.index.relationships.filter(e=>e.from===a.d.id&&e.type===filter);
    if(!rows.length)return result('No recorded outgoing '+filter+' relationship is documented for '+a.d.title+'. That is not a finding about every relationship.',[ref(a.d)],'not-found');
    const shown=rows.slice(0,8);
    return result('Recorded outgoing relationships for '+a.d.title+':\n'+shown.map(e=>'• '+this.docs.get(e.to).title+': '+(e.status||e.type)+(e.description?' — '+shorten(e.description,100):'')).join('\n'),unique(shown.map(e=>e.source)).map(id=>ref(this.docs.get(id))));
  }
  naturalRoute(query,campaign){
    // Don't let a campaign name in the question override the authorized channel.
    const normalized=normalize(query);const embedded=/\b(?:last|latest|previous|most recent) (waterdeep|candlekeep) session\b/.exec(normalized);
    if(embedded&&campaign&&embedded[1]!==normalize(campaign))return {error:result('That campaign is not selected in this channel.',[],'invalid')};
    if(embedded&&campaign)query=query.replace(/\b(last|latest|previous|most recent) (?:Waterdeep|Candlekeep) session\b/i,'$1 session');
    const other=this.index.campaigns.find(x=>campaign&&x!==campaign&&new RegExp('\\b(?:in|from|for) '+normalize(x)+'$').test(normalized));
    // Worker shards know one campaign; explicitly handle the two published scopes.
    const scopeSuffix=/\b(?:in|from|for) (waterdeep|candlekeep)$/.exec(normalized);
    if(other||scopeSuffix&&campaign&&scopeSuffix[1]!==normalize(campaign))return {error:result('That campaign is not selected in this channel. Choose a permitted campaign explicitly.',[],'invalid')};
    const q=scopeSuffix&&campaign?query.replace(/\s+(?:in|from|for) (?:Waterdeep|Candlekeep)[?.!]?\s*$/i,''):query;
    const parsed=parseNaturalQuestion(q,normalize),renderer=parseRendererQuestion(q);
    // Preserve the established typed question families. An explicit renderer
    // request or a show/list phrase otherwise swallowed by generic description
    // uses the shared catalogue, not a special command per note type.
    return {route:renderer&&(!parsed||parsed.intent==='describe'||/\b(?:renderer|view|dashboard|hub)\b/i.test(q))&&parsed?.intent!=='unavailable'?renderer:parsed,query:q};
  }
  // Keep resolved entity ids separate from raw player text. This metadata is
  // internal to the answer, never sent to the model or exposed as a citation.
  routeKinds(route,slot){
    if(route.intent==='render-view')return routeKindsForRenderer(route);
    if(Object.hasOwn(PLAYER_ROUTE_KINDS,route.intent))return PLAYER_ROUTE_KINDS[route.intent];
    if(slot==='target')return ['npc','player','faction'];
    if(route.intent==='holder')return ['item'];
    if(route.intent==='images')return ['npc','player','location','item','event','quest','faction','chapter'];
    if(route.intent==='location-people')return ['location'];
    if(route.intent==='where')return route.kinds||['location','item','npc','player','event'];
    if(route.intent==='describe')return route.kinds||['npc','player','faction','quest','item','location','event','chapter'];
    if(route.intent==='journal')return ['player'];
    if(route.intent==='relationships')return ['npc','player','faction'];
    if(route.intent==='encounter')return ['npc','player'];
    if(route.intent==='inventory'||route.intent==='members')return ['player','npc','faction'];
    return route.kinds||null;
  }
  contextRoute(route){
    // Store only operation metadata and stable public ids; no player question text.
    const safe={intent:route.intent};
    if(route.intent==='render-view'&&safeSelector(route.selector))safe.selector=safeSelector(route.selector);
    for(const key of ['field','section','facet','kind','status','filter','first','descending','explicit']){
      const v=route[key];if(typeof v==='boolean'||typeof v==='string'&&/^[a-z -]{1,40}$/i.test(v))safe[key]=v;
    }
    if(Array.isArray(route.kinds))safe.kinds=route.kinds.filter(k=>Object.hasOwn(KIND_LABEL,k));
    for(const slot of ['name','target'])if(/^n-[a-f0-9]{24}$/.test(route[slot]||'')&&this.docs.has(route[slot]))safe[slot]=route[slot];
    if(typeof route.date==='string'&&route.date.length<=32&&(sessionDate(route.date)||route.date==='latest'))safe.date=route.date;
    return safe;
  }
  resolveNatural(route,campaign,q=''){
    if(route.intent==='render-view')return rendererAnswer(this,campaign,route);
    const bound={...route},subjects=[],notes=[];
    if(route.intent==='search'){
      // Explicit search remains lookup-only. Expand a unique exact campaign
      // alias, but never turn an ambiguous keyword into an assumed entity.
      const a=this.naturalChoose(route.name,campaign,null);
      if(!a.error&&['alias','fuzzy'].includes(a.match))bound.name=a.d.title;
      return this.executeNatural(bound,campaign,q);
    }
    const slots=['name','target'].filter(k=>typeof bound[k]==='string'&&bound[k]&&['field','status','section','describe','holder','where','encounter','relationships','journal','inventory','members','images','location-people','last-contact','visit','profile-view','graph','map'].includes(route.intent));
    const finish=answer=>mapResult(answer,r=>{
      if(['lookup','not-found'].includes(r.kind)){
        const ids=subjects.length?unique(subjects):['session','first-session'].includes(route.intent)?unique((r.refs||[]).map(x=>x.id).filter(id=>this.docs.get(id)?.kind==='sessionsummary')):[];
        const saved=this.contextRoute(bound);
        if(ids.length===1&&this.docs.get(ids[0])?.kind==='sessionsummary')saved.date=this.docs.get(ids[0]).date;
        if(ids.length){r.subjects=ids;r.followUp=saved;}
      }
      if(r.kind==='ambiguous'&&route.intent==='session'){
        const choices=unique((r.refs||[]).map(x=>x.id).filter(id=>this.docs.get(id)?.kind==='sessionsummary'));
        if(choices.length>1)r.pending={slot:'date',route:this.contextRoute(bound),choices};
      }
      if(notes.length&&['lookup','not-found'].includes(r.kind))r.text=notes.join('\n')+'\n'+r.text;
      return r;
    });
    for(const slot of slots){
      // Party roster names are deliberately not guessed as faction/entity notes.
      if(slot==='name'&&['inventory','members'].includes(route.intent)&&[...this.docs.values()].some(d=>d.kind==='player'&&(!campaign||d.campaign===campaign)&&partyKey(d.fields.Party)===partyKey(bound.name)))continue;
      const a=this.naturalChoose(bound[slot],campaign,this.routeKinds(route,slot));
      if(a.error){
        if(a.error.kind==='not-found'&&route.intent==='field'&&/\band\b/.test(bound.name||''))return this.fieldAnswer(bound.name,route.field,campaign,route.kinds);
        if(a.error.choices?.length){
          // The question itself is never stored. Keep only the still-safe
          // structured operation and candidate ids for a one-turn selection.
          const other=slot==='name'?'target':'name';
          if(bound[other]&&!/^n-[a-f0-9]{24}$/.test(bound[other])){
            const b=this.naturalChoose(bound[other],campaign,this.routeKinds(route,other));if(b.error)return a.error;
            bound[other]=b.d.id;
          }
          return {...a.error,pending:{slot,route:this.contextRoute(bound),choices:a.error.choices}};
        }
        if(a.error.kind==='not-found'&&route.intent==='describe'&&!route.explicit){
          return this.clarifySubject(bound[slot],campaign,bound,slot).then(r=>r||this.evidence(q||bound.name,campaign));
        }
        if(a.error.kind==='not-found'&&route.intent==='section'&&route.section==='event-summary'){
          const loc=this.naturalChoose(bound.name,campaign,['location']);
          if(!loc.error)return this.resolveNatural({...route,name:loc.d.id,kinds:['location'],section:'location-activity'},campaign,q);
          if(normalize(bound.name)==='tavern'){
            const tavern=this.naturalChoose('our tavern',campaign,['location']);
            if(!tavern.error)return {...this.clarification([{d:tavern.d}],bound.name,true).error,pending:{slot:'name',route:{intent:'section',kinds:['location'],section:'location-activity'},choices:[tavern.d.id]}};
          }
          return this.evidence(q||bound.name,campaign);
        }
        if(a.error.kind==='not-found'&&slot==='name'&&route.intent!=='describe'&&!route.target){
          return this.clarifySubject(bound[slot],campaign,bound,slot).then(r=>r||{...a.error,text:a.error.text+' Which '+(this.routeKinds(route,slot)?.join(' or ')||'note')+' did you mean? Reply with its name or another clue.',pending:{slot:'name',route:this.contextRoute(bound),choices:[]}});
        }
        return a.error;
      }
      const original=bound[slot];bound[slot]=a.d.id;subjects.push(a.d.id);
      if(a.match==='alias'&&normalize(original)!==normalize(a.d.title))notes.push('Interpreting “'+original+'” as '+a.d.title+' (recorded or campaign alias).');
      if(a.match==='fuzzy')notes.push('Interpreting “'+original+'” as '+a.d.title+' (spelling match).');
    }
    return finish(this.executeNatural(bound,campaign,q));
  }
  naturalAnswer(query,campaign){
    const parsed=this.naturalRoute(query,campaign);if(parsed.error)return parsed.error;
    if(!parsed.route)return this.evidence(parsed.query,campaign);
    return this.resolveNatural(parsed.route,campaign,parsed.query);
  }
  executeNatural(route,campaign,q){
    const player=executePlayerQuestion(this,route,campaign);if(player!==null)return player;
    switch(route.intent){
      case 'count':return this.countAnswer(campaign,route.kind,route.status);
      case 'level-rank':return this.levelRank(campaign,route.descending);
      case 'first-session':return this.firstSession(campaign);
      case 'unavailable':return result(route.reason,[],'not-found');
      case 'field':return this.fieldAnswer(route.name,route.field,campaign,route.kinds);
      case 'status':return this.statusAnswer(route.name,campaign,route.kinds);
      case 'quest-list':return this.questList(campaign,route.status);
      case 'kind-list':return this.entityList(campaign,route.kind,route.status);
      case 'inventory':return this.inventoryAnswer(route.name,campaign,route.filter);
      case 'members':return this.memberAnswer(route.name,campaign);
      case 'journal':return this.journalAnswer(route.name,campaign,route.date,route.facet);
      case 'section':return this.sectionAnswer(route.name,campaign,route.kinds,route.section);
      case 'session':return this.sessionAnswer(campaign,route.date,route.facet);
      case 'holder':{const a=this.naturalChoose(route.name,campaign,['item']);return a.error||this.itemHolder(a.d.id,campaign);}
      case 'location-people':return mapResult(this.sectionAnswer(route.name,campaign,['location'],'location-activity'),a=>{
        if(a.kind!=='lookup')return a;
        return mapResult(this.fullDocument(this.docs.get(route.name)),d=>{
          const body=normalize(d.sections.filter(s=>/Events & Interactions|Encounters & Events/i.test(s.heading)).map(s=>s.text).join(' '));
          const choices=[...this.docs.values()].filter(x=>x.campaign===campaign&&x.kind==='npc'&&[...this.names.get(x.id),...(this.curatedAliases.get(x.id)||[])].some(n=>n.length>=5&&hasPhrase(body,n))).slice(0,6);
          return {...a,kind:'ambiguous',choices:choices.map(x=>x.id),text:'I cannot tell which person you mean from that description alone. Here are the recorded encounters at that location.\n'+a.text+(choices.length?'\nPeople mentioned (not necessarily present):\n'+choices.map((x,i)=>(i+1)+'. '+x.title).join('\n')+'\nWhich person did you mean?':'\nCan you tell me their name or another detail?'),pending:{slot:'name',route:{intent:'describe',kinds:['npc','player']},choices:choices.map(x=>x.id)}};
        });
      });
      case 'images':return this.imageAnswer(route.name,campaign);
      case 'where':return this.whereAnswer(route.name,campaign);
      case 'encounter':return this.encounterAnswer(route.name,campaign,route.first);
      case 'relationships':return this.relationshipNatural(route.name,route.target,campaign,route.filter);
      case 'search':return mapResult(this.evidence(route.name,campaign),r=>r.kind==='evidence'?{...r,kind:'search-results'}:r);
      case 'describe':{
        const a=this.naturalChoose(route.name,campaign,route.kinds||['npc','player','faction','quest','item','location','event','chapter']);
        if(a.error?.kind==='not-found')return this.evidence(q,campaign);
        if(a.error)return a.error;
        return mapResult(this.fullDocument(a.d),d=>this.describe(d));
      }
      default:return this.evidence(q,campaign);
    }
  }
  answer(command,options={}){
    const c=this.scope(options.campaign);
    if(options.campaign&&!c)return result('Unknown campaign. Select one of: '+this.index.campaigns.join(', '),[],'invalid');
    const q=String(options.question||options.name||'').trim();
    if(command==='view')return this.resolveNatural({intent:'render-view',name:q||null,selector:options.renderer||'catalogue'},c,q);
    if(command==='recap')return this.resolveNatural({intent:'session',facet:'recap',date:options.date||null},c);
    if(command==='relationships')return this.resolveNatural({intent:'relationships',name:q,target:options.target||null},c);
    if(command==='status')return result('Wiki release: '+this.index.release.vaultCommit.slice(0,12)+' · '+this.docs.size+' indexed public campaign notes. DM summaries are excluded.',[],'lookup');
    if(!q||q.length>400)return result('Enter a campaign question or name, up to 400 characters.',[],'invalid');
    if(command==='quest'&&['active','completed'].includes(normalize(q)))return this.questList(c,normalize(q)==='active'?'Active':'Completed');
    if(command==='who'||command==='quest'){
      return this.resolveNatural({intent:'describe',explicit:true,name:q,kinds:command==='who'?['npc','player','faction']:['quest']},c,q);
    }
    if(command==='search')return this.evidence(q,c);
    if(command==='ask')return this.naturalAnswer(q,c);
    return result('Unknown command.',[],'invalid');
  }
}

export function formatEvidence(hits,query){
    if(!hits.length)return result('I couldn’t locate a relevant answer in the published campaign records.',[],'not-found');
    const refs=hits.slice(0,3).map(x=>ref(x.d,x.s));
    const text='Relevant published records (not a confirmed answer):\n'+hits.slice(0,3).map(x=>'• '+x.d.title+' — '+x.s.heading+':\n'+focusExcerpt(x.s.display||x.s.text,query,350)).join('\n\n');
    return result(text,refs,'evidence',{evidence:hits.map((x,i)=>({id:'E'+(i+1),title:x.d.title,campaign:x.d.campaign,heading:x.s.heading,date:x.s.date,text:focusExcerpt(x.s.display||x.s.text,query,1100),ref:ref(x.d,x.s)}))});
}
export function bucketFor(word){
  let h=2166136261;for(let i=0;i<word.length;i++)h=Math.imul(h^word.charCodeAt(i),16777619);
  return (h>>>0)%32;
}
