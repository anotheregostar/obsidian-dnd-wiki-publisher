/* Canonical identities for different notes documenting one person.
 * A claim must be explicit in the canonical person's YAML aliases and match
 * the other note's own name. No relationship or identity is inferred from prose.
 */
'use strict';
const ENTITY_TYPES = new Set(['npc', 'pc', 'player', 'character']);
function normalizeType(fm) {
  const v=String(fm?.type||'').toLowerCase();
  return v==='pc'||v==='player'||v==='character'?'player':v;
}
function normalizeName(value) {
  if(typeof value!=='string')return '';
  let v=value.trim();
  if(/^\[\[[^\]]+\]\]$/.test(v))v=v.slice(2,-2).split('|')[0].split('#')[0];
  return v.split('/').pop().replace(/\.md$/i,'').trim().toLowerCase();
}
function itemName(r){return String(r.fm?.name||r.fm?.title||r.fm?.charactername||r.path.split('/').pop().replace(/\.md$/i,'')).trim();}
function campaign(r){return String(r.fm?.campaign||'').replace(/\[\[|\]\]/g,'').trim().toLowerCase();}
function addTo(map,key,value){if(!key)return;let set=map.get(key);if(!set){set=new Set();map.set(key,set);}set.add(value);}
function buildIdentityIndex(records){
  const entities=records.filter(r=>ENTITY_TYPES.has(normalizeType(r.fm)));
  const aliases=new Map();
  const aliasesByPath=new Map();
  const byPath=new Map(entities.map(r=>[r.path,r]));
  for(const rec of entities){
    const type=normalizeType(rec.fm), camp=campaign(rec);
    if(!camp)continue;
    const declared=new Set();
    for(const alias of Array.isArray(rec.fm.aliases)?rec.fm.aliases:[]){
      const name=normalizeName(alias);
      if(name && name!==normalizeName(itemName(rec))){
        addTo(aliases,camp+'\0'+type+'\0'+name,rec.path);
        declared.add(name);
      }
    }
    aliasesByPath.set(rec.path,declared);
  }
  // Score identity hubs by the number of *other actual entity notes* named
  // in their aliases, not the raw alias-list length. A persona can have many
  // spelling variants without becoming more authoritative than its owner.
  const namesByEntity=new Map();
  for(const rec of entities){
    const labels=[itemName(rec),rec.path.split('/').pop().replace(/\.md$/i,''),rec.fm?.npc_name,
      rec.fm?.character,rec.fm?.charactername].map(normalizeName).filter(Boolean);
    namesByEntity.set(rec.path,new Set(labels));
  }
  // Index actual note labels by campaign and type. Store row indices (rather
  // than path sets) to preserve coverage counts even on duplicate inputs.
  const labelRows=new Map(),ownersByLabel=new Map();
  entities.forEach((rec,i)=>{
    const prefix=campaign(rec)+'\0'+normalizeType(rec.fm)+'\0';
    for(const name of namesByEntity.get(rec.path))addTo(labelRows,prefix+name,i);
    for(const alias of aliasesByPath.get(rec.path)||[])addTo(ownersByLabel,prefix+alias,rec.path);
  });
  const coverage=new Map();
  for(const rec of entities){
    const ownAliases=aliasesByPath.get(rec.path)||new Set(),prefix=campaign(rec)+'\0'+normalizeType(rec.fm)+'\0';
    const covered=new Set();
    for(const alias of ownAliases)for(const i of labelRows.get(prefix+alias)||[])if(entities[i].path!==rec.path)covered.add(i);
    coverage.set(rec.path,covered.size);
  }
  // Prefer a note that explicitly declares multiple identities. Actual
  // matches with other entity notes break ties, but a disguise claiming a
  // second person's name must never outweigh its stated canonical owner.
  const dominates=(a,b)=>{
    const covA=coverage.get(a)||0,covB=coverage.get(b)||0;
    if(covA>=covB+2)return true;
    if(covB>=covA+2)return false;
    const aliasesA=(aliasesByPath.get(a)||new Set()).size;
    const aliasesB=(aliasesByPath.get(b)||new Set()).size;
    return aliasesA>=aliasesB+2 || (aliasesA>aliasesB&&covA>=covB);
  };
  const redirects=new Map(),conflicts=[],conflictSeen=new Set();
  for(const rec of entities){
    const type=normalizeType(rec.fm),camp=campaign(rec);
    if(!camp)continue;
    // Own name and basename, plus canonical name fields (not prose or related_*).
    const primary=[rec.path,itemName(rec),rec.fm?.npc_name,rec.fm?.character,rec.fm?.charactername]
      .map(normalizeName).filter(Boolean);
    const claimants=new Set();
    for(const label of new Set(primary)){
      const key=camp+'\0'+type+'\0'+label;
      for(const claimant of aliases.get(key)||[])if(claimant!==rec.path)claimants.add(claimant);
    }
    // Prefer a *unique, explicit* hub: the note which actually declares the
    // most separate persona identities. This survives reciprocal alias lists
    // containing many alternate spellings. Equal-strength competing claims
    // remain conflicts, and never silently collapse real people together.
    // Ignore would-be identity owners that are themselves documented personas
    // of a stronger identity hub. For example, Fake Laeral may claim the name
    // "Laeral Silverhand" as a disguise; this must NEVER merge the genuine
    // Laeral into Jarlaxle through that intermediate persona note.
    const claimantList=[...claimants].filter(candidate=>{
      // Only owners explicitly naming this candidate could dominate it.
      for(const name of namesByEntity.get(candidate)||[]){
        for(const owner of ownersByLabel.get(camp+'\0'+type+'\0'+name)||[]){
          if(owner!==candidate&&dominates(owner,candidate))return false;
        }
      }
      return true;
    });
    if(!claimantList.length)continue;
    const better=claimantList.filter(p=>dominates(p,rec.path) &&
      claimantList.every(other=>other===p||dominates(p,other)));
    if(better.length===1){redirects.set(rec.path,better[0]);}
    else if(claimantList.length===1 && !dominates(rec.path,claimantList[0]) &&
      (aliasesByPath.get(rec.path)||new Set()).size===0){
      redirects.set(rec.path,claimantList[0]); // one-way plain alias declaration
    }else if(claimantList.length===1 && dominates(rec.path,claimantList[0])){
      continue; // this is the declaring multi-persona hub
    }else{
      const claimPaths=[rec.path,...claimantList].sort();
      const key=claimPaths.join('\0');
      if(!conflictSeen.has(key)){
        conflictSeen.add(key);
        conflicts.push({name:itemName(rec),path:rec.path,claimants:claimantList.sort(),
          reason:'Competing or reciprocal alias claims require explicit canonical identity'});
      }
    }
  }
  // A cycle means equally competing identity claims. Preserve all its notes.
  const cycles=new Map();
  for(const path of redirects.keys()){
    let cur=path;const seen=new Map();
    while(redirects.has(cur)){
      if(seen.has(cur)){
        const cycle=[...seen.keys()].slice(seen.get(cur)).sort();
        cycles.set(cycle.join('\0'),cycle);break;
      }
      seen.set(cur,seen.size);cur=redirects.get(cur);
    }
  }
  for(const cycle of cycles.values()){
    for(const path of cycle)redirects.delete(path);
    conflicts.push({name:'Conflicting reciprocal identity aliases',path:cycle[0],claimants:cycle});
  }
  const canonicalPath=path=>{
    if(!path||!redirects.has(path))return path;
    let cur=path;const seen=new Set();
    while(redirects.has(cur)){
      if(seen.has(cur))return path;
      seen.add(cur);cur=redirects.get(cur);
    }
    return cur;
  };
  const collapsed=[],personaNotes=new Map();
  for(const rec of entities){
    const dst=canonicalPath(rec.path);
    if(dst===rec.path)continue;
    if(!byPath.has(dst))continue;
    collapsed.push({path:rec.path,canonicalPath:dst,name:itemName(rec),campaign:campaign(rec)});
    if(!personaNotes.has(dst))personaNotes.set(dst,[]);
    personaNotes.get(dst).push({path:rec.path,name:itemName(rec)});
  }
  for(const items of personaNotes.values())items.sort((a,b)=>a.name.localeCompare(b.name));
  return {canonicalPath,collapsed,personaNotes,conflicts};
}
module.exports={buildIdentityIndex,normalizeName};

