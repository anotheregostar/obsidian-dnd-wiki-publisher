'use strict';
// Shared pure presentation functions; no Obsidian lifecycle or YAML writes.
const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const domain=require('../shared/domain-presentation');
const policy=require('../shared/record-policy');
const STATUSES=domain.RELATIONSHIP_STATUSES;
const canonicalStatus=domain.canonicalSocialStatus;
const statusTone=domain.socialStatusTone;
function manualRelationships(fm,{publicOnly=false,withPaths=false}={}){
  const allowed=data=>!publicOnly||policy.isPublicRecord(data);
  const result=[];
  if(isRecord(fm?.npc_relationships))for(const [target,data] of Object.entries(fm.npc_relationships)){
    if(!/^\[\[[^\]]+\]\]$/.test(target)||!isRecord(data)||!allowed(data))continue;
    result.push({target,kind:'entity',status:String(data.status||'Unknown'),description:String(data.relationship||''),notes:String(data.notes||''),...(withPaths?{sourcePath:['npc_relationships',target],descriptionKey:'relationship'}:{})});
  }
  if(Array.isArray(fm?.faction_relationships))for(const [index,data] of fm.faction_relationships.entries()){
    if(!isRecord(data)||typeof data.target!=='string'||!/^\[\[[^\]]+\]\]$/.test(data.target)||!allowed(data))continue;
    result.push({target:data.target,kind:'faction',status:String(data.status||'Unknown'),description:String(data.nature||''),notes:String(data.notes||''),...(withPaths?{sourcePath:['faction_relationships',index],descriptionKey:'nature'}:{})});
  }
  return result;
}
function manualName(target){return String(target).replace(/^\[\[/,'').replace(/\]\]$/,'').split('|')[0].split('/').at(-1);}
// Preserve persona-qualified wikilinks as separate source records even when both
// resolve to one canonical entity, e.g. [[Jarlaxle|Fake Laeral]] / [[Jarlaxle|Captain Zardoz Zord]].
function manualLabel(target){
  const raw=String(target);
  const match=/^\[\[([^\]\n]+)\]\]$/.exec(raw);
  return match ? (match[1].includes('|') ? match[1].split('|').slice(1).join('|') : manualName(target)) : manualName(target);
}
function groupManualByIdentity(entries,resolve){
  const groups=new Map();
  for(const entry of entries||[]){
    const identity=resolve(entry.target);
    if(!identity)continue;
    if(!groups.has(identity))groups.set(identity,[]);
    groups.get(identity).push(entry);
  }
  return [...groups.entries()].map(([counterpartPath,entries])=>({counterpartPath,entries}));
}
function isRelationshipHidden(settings,ownerPath,counterpartPath){
  if(!ownerPath||!counterpartPath)return false;
  return settings?.hiddenRelationshipRows?.[ownerPath]?.[counterpartPath]===true;
}
function isIdentityHidden(settings,ownerPath,identityKey){
  return !!(ownerPath&&identityKey&&
    settings?.hiddenRelationshipIdentities?.[ownerPath]?.[identityKey]===true);
}

// Merge note-authored reference identities into the native dated projection for
// both presentation modes. Do not elevate pending Tracking records or change the
// engine's evidence decisions. Explicit visibility remains presentation-only.
function projectReadOnly(groups,fm,resolve,ownerPath,preferences,{retainHidden=false,factionReconcile=false}={}){
  const visible=groups.map(group=>({...group,hasDated:true,manualEntries:[]}));
  const byPath=new Map(visible.map(group=>[group.counterpart.path,group]));
  const manual=manualRelationships(fm,{publicOnly:true,withPaths:true});
  const grouped=groupManualByIdentity(manual,target=>{const f=resolve(target);return f&&f.path!==ownerPath?f.path:null;});
  for(const {counterpartPath,entries} of grouped){
    const shown=entries.filter(entry=>!isIdentityHidden(preferences,ownerPath,entry.target));
    if(!shown.length&&!retainHidden)continue;
    let group=byPath.get(counterpartPath);
    if(!group){group={counterpart:resolve(entries[0].target),hasDated:false,statusLabel:'Unknown',badge:'unknown',description:'',history:[],manualEntries:[]};if(!group.counterpart)continue;visible.push(group);byPath.set(counterpartPath,group);}
    if(!shown.length){if(!group.hasDated)group.identityHidden=true;continue;}
    const storedLabel=entry=>factionReconcile&&entry.kind==='faction'&&domain.recordText(entry.status)?domain.knownSocialStatus(entry.status)||entry.status:canonicalStatus(entry.status);
    if(entries.length===1){const entry=shown[0],label=storedLabel(entry);if(factionReconcile&&group.hasDated&&group.statusLabel!=='Unknown'&&group.statusLabel!==label){group.manualEntries=[{...entry,label:'Stored reference',statusLabel:label,badge:statusTone(entry.status)}];}else{if(factionReconcile&&group.hasDated&&domain.recordText(group.description)&&group.description!==entry.description)group.datedDescription=group.description;group.manualOverride=true;group.manualSource=entry;group.statusLabel=label;group.badge=statusTone(entry.status);group.description=entry.description||'[Unknown]';}}
    else group.manualEntries=shown.map(entry=>({...entry,label:manualLabel(entry.target),statusLabel:storedLabel(entry),badge:statusTone(entry.status)}));
  }
  return visible.map(group=>({...group,hidden:!!group.identityHidden||isRelationshipHidden(preferences,ownerPath,group.counterpart.path)})).filter(group=>retainHidden||!group.hidden);
}
module.exports={STATUSES,canonicalStatus,statusTone,manualRelationships,manualName,manualLabel,groupManualByIdentity,isRelationshipHidden,isIdentityHidden,projectReadOnly};
