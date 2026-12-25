'use strict';
// Presentation models only. Never decide ownership, history, trust or write targets.
// Each descriptor retains the exact YAML field name for the caller's editor.
const QUEST_FIELDS=Object.freeze([
 ['update','update','This session','This session','update'],
 ['completed_steps','completedSteps','Confirmed steps','Completed steps','completed'],
 ['open_objectives','openObjectives','Remaining objectives','Open objectives','open'],
 ['blockers','blockers','Known blockers','Blockers','blockers']
].map(Object.freeze));
function questFields(record,{normalized=false,update=true,history=false}={}){
 return QUEST_FIELDS.filter(([key])=>update||key!=='update').map(([key,property,label,historyLabel,kind])=>({key,kind,label:history?historyLabel:label,value:record?.[normalized?property:key]}));
}
async function renderQuestSections(record,render){
 for(const field of questFields(record,{normalized:true})){
  const entries=field.kind==='update'?[field.value]:field.value;
  if(Array.isArray(entries)&&entries.length)await render(field,entries);
 }
}
function evidenceEntries(raw,read){
 if(!Array.isArray(raw))return [];
 return raw.flatMap(entry=>{
  if(typeof entry==='string'){const text=read(entry);return text?[{text,beatId:'',transcriptReference:''}]:[];}
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return [];
  const text=read(entry.text||entry.observation);
  return text?[{text,beatId:read(entry.beatId??entry.beat_id),transcriptReference:read(entry.transcriptReference??entry.transcript_reference)}]:[];
 });
}
// The two arc views intentionally differ in ordering, scope and optional fields.
function arcFields(record,{normalized=false,player=false,prior=true,next=true}={}){
 const field=(key,property,label,kind)=>({key,label,kind,value:record?.[normalized?property:key]});
 const development=field('development','development','What changed','now');
 const previous=field('prior_state','priorState',player?'Previously':'Before this session','prior');
 return player?[development,...(prior?[previous]:[])]:[
  field('known_goal','knownGoal','Established goal / concern','goal'),...(prior?[previous]:[]),development];
}
const INVENTORY_ACTIONS=new Set(['acquired','lost','updated','transferred','used','consumed','recovered','retained','not_acquired','identified','unknown']);
function actionToken(value){return String(value??'').trim().toLowerCase().replace(/[\s-]+/g,'_');}
function inventoryAction(value){const key=actionToken(value);return INVENTORY_ACTIONS.has(key)?key:'unknown';}
function inventoryDisplayAction(value){const action=inventoryAction(value);return ['acquired','recovered'].includes(action)?'acquired':action==='lost'?'lost':action==='unknown'?'unknown':'updated';}
function custodyFields(record,{normalized=false}={}){
 return [['from_holder','fromHolder','From'],['to_holder','toHolder','To'],['custody','custody','Custody']].map(([key,property,label])=>({key,label,value:record?.[normalized?property:key]}));
}
// Objective identity is used only within a single resolved Quest. No narrative
// progress statement is converted into a durable completion flag.
function objectiveKey(value){return String(value??'').trim().replace(/^[-*]\s*\[[ xX]\]\s*/,'').replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g,'$2').replace(/\[\[([^\]]+)\]\]/g,'$1').replace(/[.!?]+$/,'').replace(/\s+/g,' ').toLowerCase();}
function objectiveCompletion(values){const states=[...new Set((values||[]).filter(v=>typeof v==='boolean'))];return states.length>1?'conflict':states.length===1?(states[0]?'complete':'open'):'unknown';}
// Input is already sorted by the caller's domain chronology. Keep every
// record on the final date; ordering or conflict resolution remains domain-specific.
function latestDateGroup(sorted,dateOf=row=>row.date){const date=sorted.length?dateOf(sorted.at(-1)):null;return {date,rows:sorted.length?sorted.filter(row=>dateOf(row)===date):[]};}
function objectiveCounts(checklist){const total=checklist.length,complete=checklist.filter(o=>o.status==='complete').length,open=checklist.filter(o=>o.status==='open').length,conflict=checklist.filter(o=>o.status==='conflict').length;return {total,complete,open,conflict,unknown:total-complete-open-conflict,percent:total?100*complete/total:null};}
function objectiveReference(raw){
 let text='',completed;
 if(typeof raw==='string'){const match=raw.trim().match(/^[-*]?\s*\[([ xX])\]\s*(.+)$/s);text=match?match[2]:raw.trim();completed=match?match[1].toLowerCase()==='x':undefined;}
 else if(raw&&typeof raw==='object'&&!Array.isArray(raw)){text=String(raw.text||raw.description||'').trim();completed=typeof raw.completed==='boolean'?raw.completed:undefined;}
 return text&&!/^\[(?:none|unknown)\]$/i.test(text)?{text,completed}:null;
}
const QUEST_CHANGES=new Set(['started','advanced','unchanged','completed','setback','failed','abandoned','paused','resumed','reopened','status_changed','unknown']);
function questChangeOptions(){return [...QUEST_CHANGES];}
function questChange(value){const key=actionToken(value);const mapped=({assigned:'started',began:'started',new:'started',introduced:'started'})[key]||key;return QUEST_CHANGES.has(mapped)?mapped:'unknown';}
// Rollup projections are display-only. Callers retain the original normalized
// record (and its source session) for all writes. Chapter item activity uses
// the exact action; compact campaign cards use the grouped display category.
function questRollup(item){return {title:item.quest,status:item.status,prose:item.update,extra:item.openObjectives,change:questChange(item.change)};}
function arcRollup(item){return {title:`${item.character} · ${item.title}`,status:item.status,prose:arcFields(item,{normalized:true,player:true})[0].value,extra:item.nextStep?[item.nextStep]:[]};}
function inventoryRollup(item){return {title:item.item,prose:item.detail,action:inventoryAction(item.action),status:`${inventoryDisplayAction(item.action)}${item.quantity!==null&&item.quantity!==undefined?' · Qty '+item.quantity:''}`};}
// Relationship descriptions and status are display models, not new claims or
// write targets. Workflow statuses (active/closed) are not social statuses.
const SOCIAL_STATUS=Object.freeze({ally:'Allied',allies:'Allied',allied:'Allied',friendly:'Friendly',neutral:'Neutral',suspicious:'Suspicious',hostile:'Hostile',enemy:'Enemies',enemies:'Enemies'});
const RELATIONSHIP_STATUSES=Object.freeze(['Unknown','Allied','Friendly','Neutral','Suspicious','Hostile','Enemies']);
function recordText(value){return typeof value==='string'&&!/^(?:\[?(?:none|unknown)\]?|[-—])$/i.test(value.trim())?value.trim():'';}
function knownSocialStatus(value){const key=recordText(value).toLowerCase();return Object.hasOwn(SOCIAL_STATUS,key)?SOCIAL_STATUS[key]:null;}
function canonicalSocialStatus(value){return knownSocialStatus(value)||'Unknown';}
function socialStatusTone(value){const label=canonicalSocialStatus(value);return label==='Hostile'?'enemies':label.toLowerCase();}
function firstRecordText(record,keys,read=recordText){for(const key of keys){const value=read(record?.[key]);if(value)return {key,value};}return {key:null,value:''};}
function relationshipChange(record){return firstRecordText(record,['relationship_change','change']).value.toLowerCase();}
function isRelationshipNonChange(change){return ['interaction','mention'].includes(change);}
function relationshipCategory(change){return ['interaction','temporary'].includes(change)?'interaction':['established','introduced','unchanged','clarified','confirmed'].includes(change)?'established':['advanced','changed','improved','worsened','strained','cooperative','strengthened','weakened','resolved','setback','hostile','allied','updated','deteriorated'].includes(change)?'development':'recorded';}
function historicalRelationshipLabels(value){
 const source=recordText(value),markers=[...source.matchAll(/(?:^|[.!?]\s+|\n)\s*(Relationship|Status|Notes|(?:Recorded |Notable )?Interactions?):\s*/gi)],result={};
 for(const [index,match] of markers.entries()){const start=match.index+match[0].length,end=markers[index+1]?.index??source.length;result[match[1].toLowerCase().replace(/^(?:recorded|notable) /,'')]=source.slice(start,end).trim();}return result;
}
function relationshipFields(record,{session=false}={}){
 const labels=historicalRelationshipLabels(record?.text),change=relationshipChange(record);
 const status=firstRecordText(record,['relationship_status','current_relationship_status']);
 const description=firstRecordText(record,session?['relationship_description','relationship','current_state','nature']:['relationship_description','relationship']);
 const rawStatus=status.value||recordText(labels.status).replace(/\.$/,'');
 const interaction=firstRecordText(record,['interaction']);
 const interactions=(Array.isArray(record?.interactions)?record.interactions:[record?.interactions]).map(recordText).filter(Boolean).join('\n');
 return {change,category:relationshipCategory(change),status:knownSocialStatus(rawStatus)||rawStatus,statusKey:status.key,description:description.value||recordText(labels.relationship),descriptionKey:description.key,interaction:interaction.value||interactions||recordText(labels.interactions)||recordText(labels.interaction)||(!labels.relationship&&!Object.keys(labels).length?recordText(record?.text):''),interactionKey:interaction.key,labels};
}
// Different collections have different meanings and field priorities. The
// caller keeps the resolved source row, rank and precise field path for editing.
function activityText(record,collection,read=recordText){
 const keys={entity_details:['text','summary'],entity_activity:['summary','text','description'],timeline_beats:['summary','description'],entity_summary_updates:['summary_update']}[collection]||[];
 return firstRecordText(record,keys,read);
}
function legacyRelationshipBrief(record,read=recordText){return firstRecordText(record,['interaction','current_state','relationship_description','relationship','nature','title'],read).value;}
module.exports={RELATIONSHIP_STATUSES,recordText,knownSocialStatus,canonicalSocialStatus,socialStatusTone,firstRecordText,relationshipChange,isRelationshipNonChange,relationshipCategory,historicalRelationshipLabels,relationshipFields,activityText,legacyRelationshipBrief,questFields,renderQuestSections,evidenceEntries,arcFields,inventoryAction,inventoryDisplayAction,custodyFields,actionToken,objectiveKey,objectiveCompletion,objectiveCounts,objectiveReference,latestDateGroup,questChange,questChangeOptions,questRollup,arcRollup,inventoryRollup};
