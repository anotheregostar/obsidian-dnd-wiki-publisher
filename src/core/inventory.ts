import {basename,dateKey,linkTarget} from './chronology.js';
import {fail,safePath,type Audience,type Note,type VaultReader} from './model.js';
import {parseNote} from './parse.js';

export const pageKinds=['chapter','player','npc','quest','location','item','event','faction','sessionsummary','longsummary','playersummary','dmsummary'] as const;
export type PageKind=typeof pageKinds[number];
export type InventoryEntry={path:string;campaign:string;kind:string;disposition:'page'|'support'|'review';reason:string;dmOnly:boolean};
export type Inventory={entries:InventoryEntry[];notes:Note[]};
const supportTypes=new Set(['sessiontracking','session_tracking','playermetadata','session_metadata','playerembed','playerbu','dm']);
const supportFolders=new Set(['transcript','transcripts','character embeds','backstories','backup','backups','historical records','9 - historical records','test','tests']);
const aliases:Record<string,PageKind>={session_summary:'sessionsummary',long_session_summary:'longsummary',pc:'player'};
const canonicalFolders:Partial<Record<PageKind,string>>={
 npc:'3 - NPC Summaries (Player Facing)',quest:'4 - Quests',location:'5 - Locations',item:'6 - Items',event:'7 - Events',faction:'8 - Factions'
};
const labels:Record<PageKind,string>={chapter:'Chapters',player:'Party',npc:'NPCs',quest:'Quests',location:'Locations',item:'Items',event:'Events',faction:'Factions',sessionsummary:'Session Summaries',longsummary:'Long Summaries',playersummary:'Player Journals',dmsummary:'DM Summaries'};
export const kindLabel=(kind:string)=>kind==='campaignhub'?'Campaign Hub':kind==='partydashboard'?'Party Dashboard':labels[kind as PageKind]??'Other';
const normalizedType=(n:Note)=>String(n.data.type??'').toLowerCase();
export function isTranscriptPath(p:string):boolean{return p.split('/').slice(2,-1).some(s=>['transcript','transcripts'].includes(s.toLowerCase()));}
/** A private source/helper is never a player page, even if a policy is accidentally pasted onto it. */
export function isPlayerSourceOnly(n:Note):boolean{
 const type=normalizedType(n);
 const dirs=n.path.split('/').slice(2,-1).map(s=>s.toLowerCase());
 return supportTypes.has(type)||type==='dmsummary'||type==='dm_summary'||n.path.toLowerCase().endsWith(' session tracking.md')||dirs.includes('dm summary notes')||dirs.some(s=>s!=='backstories'&&supportFolders.has(s))||isTranscriptPath(n.path);
}
export function classify(n:Note):InventoryEntry {
 const [root,campaign,...rest]=n.path.split('/');
 const type=normalizedType(n),kind=Object.hasOwn(aliases,type)?aliases[type]:type;
 const out=(disposition:InventoryEntry['disposition'],reason:string):InventoryEntry=>({path:n.path,campaign:campaign??'',kind:kind||'untyped',disposition,reason,dmOnly:kind==='dmsummary'});
 if(root!=='1-Campaigns'||!campaign||rest.length<2||!n.path.endsWith('.md'))return out('review','NOT_IN_CAMPAIGN_FOLDER');
 if(supportTypes.has(type)||rest.slice(0,-1).some(s=>supportFolders.has(s.toLowerCase())))return out('support','SOURCE_OR_HELPER');
 if(!pageKinds.includes(kind as PageKind))return out('review','UNRECOGNIZED_PAGE_KIND');
 if(typeof n.data.campaign!=='string'||n.data.campaign!==campaign)return out('review','CAMPAIGN_IDENTITY_MISMATCH');
 const folder=canonicalFolders[kind as PageKind];
 if(folder)return rest[0]===folder?out('page','CANONICAL_ENTITY_FOLDER'):out('review','WRONG_ENTITY_FOLDER');
 if(kind==='player')return rest.length===2&&rest[0]==='2 - The Party'?out('page','CANONICAL_PARTY_NOTE'):out('review','WRONG_PARTY_FOLDER');
 if(kind==='chapter')return rest.length===3&&rest[0]===`0 - ${campaign} Hub`&&rest[1]==='1 - Chapters'?out('page','CANONICAL_CHAPTER_FOLDER'):out('review','WRONG_CHAPTER_FOLDER');
 const [summaryFolder,date,subfolder]=rest;
 if(summaryFolder!=='1 - Session Summaries'||dateKey(date)!==date||String(n.data.session_date??'')!==date)return out('review','SESSION_IDENTITY_MISMATCH');
 const filename=rest.at(-1);
 if(kind==='sessionsummary'||kind==='longsummary'){
  const expected=`${campaign} ${date} ${kind==='sessionsummary'?'Session Summary':'Long Summary'}.md`;
  return rest.length===3&&filename===expected?out('page','CANONICAL_SESSION_SUMMARY'):out('review','NONCANONICAL_SESSION_FILENAME');
 }
 if(kind==='dmsummary')return subfolder==='DM Summary Notes'&&rest.length===4?out('page','CANONICAL_DM_SUMMARY'):out('review','WRONG_DM_SUMMARY_FOLDER');
 const actor=typeof n.data.character==='string'?basename(linkTarget(n.data.character)):'';
 const expected=`${actor} Summary - ${campaign} ${date}.md`;
 // Both flat and character subfolders occur in the committed vault.
 const correctFolder=subfolder==='Player Summaries'&&(rest.length===4||(rest.length===5&&rest[3]===actor));
 return actor&&correctFolder&&filename===expected?out('page','CANONICAL_PLAYER_JOURNAL'):out('review','NONCANONICAL_PLAYER_JOURNAL');
}
export async function loadInventory(vault:VaultReader,paths:string[],campaigns:string[],audience:Audience='dm'):Promise<Inventory>{
 const selected=new Set(campaigns);
 if(!selected.size)fail('CAMPAIGN_SCOPE_REQUIRED');
 for(const c of selected){safePath(c);if(c.includes('/')||!paths.some(p=>p.startsWith('1-Campaigns/'+c+'/')))fail('CAMPAIGN_NOT_FOUND');}
 const entries:InventoryEntry[]=[],notes:Note[]=[];
 for(const p of paths.filter(p=>p.endsWith('.md')&&p.startsWith('1-Campaigns/')&&selected.has(p.split('/')[1])).sort()){
  safePath(p);
  // Raw transcripts are never read during bulk inventory.
  if(isTranscriptPath(p)){notes.push({path:p,data:{},body:''});entries.push({path:p,campaign:p.split('/')[1],kind:'transcript',disposition:'support',reason:'RAW_TRANSCRIPT',dmOnly:true});continue;}
  // For player scopes, do not read known private source files just to classify them.
  // Retain their exact names as non-projectable identities, so a public alias
  // cannot redirect a link intended for an excluded private note.
  const lower=p.toLowerCase(),dirs=p.split('/').slice(2,-1).map(s=>s.toLowerCase());
  if(audience==='players'&&(lower.endsWith(' session tracking.md')||dirs.includes('dm summary notes')||dirs.includes('9 - historical records')||dirs.includes('character embeds'))){
   notes.push({path:p,data:{},body:''});
   entries.push({path:p,campaign:p.split('/')[1],kind:'source',disposition:'support',reason:'PRIVATE_SOURCE_PATH',dmOnly:true});continue;
  }
  try{const n=parseNote(p,new TextDecoder().decode(await vault.read(p)));notes.push(n);entries.push(classify(n));}
  catch{entries.push({path:p,campaign:p.split('/')[1],kind:'unknown',disposition:'review',reason:'NOTE_PARSE_FAILED',dmOnly:true});}
 }
 // Multiple candidates for the same session/character identity stay in review:
 // no pick-by-directory-order or overwrite. Invalid backup filenames are already excluded.
 const byPath=new Map(notes.map(n=>[n.path,n]));
 const identities=new Map<string,InventoryEntry[]>();
 for(const e of entries.filter(e=>e.disposition==='page')){
  const n=byPath.get(e.path)!;
  if(!['sessionsummary','longsummary','dmsummary','playersummary'].includes(e.kind))continue;
  const actor=e.kind==='playersummary'?basename(linkTarget(n.data.character)):'';
  const key=JSON.stringify([e.campaign,e.kind,n.data.session_date,actor]);
  identities.set(key,[...(identities.get(key)??[]),e]);
 }
 for(const group of identities.values())if(group.length>1)for(const e of group){e.disposition='review';e.reason='DUPLICATE_SESSION_IDENTITY';}
 return {entries,notes};
}
export function inventoryCounts(entries:InventoryEntry[]){
 const byCampaign:Record<string,{page:number;support:number;review:number;dmOnlyPages:number;kinds:Record<string,number>}>=Object.create(null);
 for(const e of entries){const row=byCampaign[e.campaign]??={page:0,support:0,review:0,dmOnlyPages:0,kinds:{}};row[e.disposition]++;if(e.disposition==='page'){row.kinds[e.kind]=(row.kinds[e.kind]??0)+1;if(e.dmOnly)row.dmOnlyPages++;}}
 return byCampaign;
}
