import configuredAliases from './campaign-aliases.json' with {type:'json'};
// Bounded Damerau/optimal-string-alignment distance; adjacent transpositions count as one.
// Reject overlong names before any edit-distance work. No network or model calls.
export function editDistance(a,b,limit=2){
  if(a===b)return 0;if(Math.abs(a.length-b.length)>limit||a.length>80||b.length>80)return limit+1;
  let prevprev=null,prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const row=new Array(b.length+1).fill(limit+1);row[0]=i;
    let min=row[0];
    for(let j=Math.max(1,i-limit);j<=Math.min(b.length,i+limit);j++){
      let v=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,prevprev[j-2]+1);
      row[j]=v;min=Math.min(min,v);
    }
    if(min>limit)return limit+1;
    prevprev=prev;prev=row;
  }
  return Math.min(prev[b.length],limit+1);
}
const GENERIC=new Set('the a an of and in on to for with from who what where which that thing there they them their it its he him his she her character player npc item quest event faction location tower tavern manor stone staff captain lord lady party session'.split(' '));
export function buildAliases(docs,normalize,config=configuredAliases){
  if(config?.schema!==1||!Array.isArray(config.aliases))throw Error('Invalid reviewed alias configuration');
  const byDoc=new Map(),targets=new Map();
  for(const d of docs.values()){
    const key=d.campaign+'|'+d.kind+'|'+normalize(d.title);let list=targets.get(key);if(!list)targets.set(key,list=[]);list.push(d);
  }
  // Exact campaign/target/kind only. Missing or duplicate titles fail closed
  // instead of redirecting an alias to a hidden, renamed or different note.
  for(const entry of config.aliases){
    const matches=targets.get(entry.campaign+'|'+entry.kind+'|'+normalize(entry.target))||[];
    if(matches.length!==1||!Array.isArray(entry.names)||!entry.basis)continue;
    const d=matches[0],names=byDoc.get(d.id)||new Set();
    for(const n of entry.names){
      const key=normalize(n);
      if(key&&key.length<=80)names.add(key);
    }
    byDoc.set(d.id,names);
  }
  return byDoc;
}
export function fuzzyVariants(d,names,aliases,normalize){
  // Use complete canonical names/aliases and distinctive title tokens for
  // single-word queries. No approximate matching of generic labels.
  const out=new Map();
  const add=(n,kind)=>{if(n.length>=4&&n.length<=80&&!GENERIC.has(n)&&!out.has(n))out.set(n,kind);};
  for(const n of names)add(n,'name');
  for(const n of aliases||[])add(n,'alias');
  for(const t of normalize(d.title).split(' '))if(t.length>=6&&!GENERIC.has(t))add(t,'token');
  return [...out].map(([name,kind])=>({name,kind}));
}
export function fuzzyCandidates(query,documents,variants,campaign,kinds){
  if(query.length<5||query.length>72||GENERIC.has(query))return [];
  const limit=query.length>=7?2:1,out=[];
  for(const d of documents){
    if(campaign&&d.campaign!==campaign||kinds&&!kinds.includes(d.kind))continue;
    let best=null;
    for(const v of variants.get(d.id)||[]){
      const n=v.name;if(Math.abs(n.length-query.length)>limit||n.split(' ').length!==query.split(' ').length)continue;
      if(v.kind==='token'&&query.includes(' '))continue;
      const distance=editDistance(query,n,limit);
      if(distance<1||distance>limit)continue;
      const similarity=1-distance/Math.max(n.length,query.length);
      if(similarity<.74)continue;
      // Prefer complete names over token shortcuts. Ranking uses the actual
      // edit distance and a margin over competing records, not arbitrary popularity.
      const score=similarity-(v.kind==='token'?.025:0);
      if(!best||score>best.score)best={d,score,distance,similarity,variant:n,kind:v.kind};
    }
    if(best)out.push(best);
  }
  return out.sort((a,b)=>b.score-a.score||a.distance-b.distance||a.d.title.localeCompare(b.d.title));
}
export function safeFuzzy(best,next,query){
  if(!best)return false;
  const margin=next?best.score-next.score:1;
  return margin>=.09&&(best.distance===1&&best.similarity>=.80||
    best.distance===2&&query.length>=10&&best.similarity>=.82);
}
