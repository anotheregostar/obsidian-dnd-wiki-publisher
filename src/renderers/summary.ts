import { array, fail, type ProjectedNote } from '../core/model.js';
import { dateKey,linkTarget } from '../core/chronology.js';
import { summaryKind } from '../core/summaries.js';
import {normalizeSummaryCallouts} from '../core/summary-callouts.js';
/** Summaries own their Markdown body; no invented infobox or duplicated YAML sections. */
export async function renderSummary(note:ProjectedNote,markdown:(body:string)=>Promise<string>,diagnostic:(code:string)=>void,privateCore=false):Promise<string> {
 const kind=summaryKind(note);
 if(!kind)fail('UNKNOWN_SUMMARY_TYPE');
 const template=note.data.template;
 if(template!=null&&String(template).toLowerCase()!==kind+'template'){
  const date=dateKey(note.data.session_date),campaign=note.data.campaign;
  const prefix='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date;
  const fence=String.fromCharCode(96).repeat(3);
  const lines=note.body.replace(/\r\n/g,'\n').split('\n').map(l=>l.replace(/^\s*>\s*/,''));
  const blocks:string[]=[];
  for(let i=0;i<lines.length;i++)if(lines[i].trim().startsWith(fence)){
   const start=lines[i].trim();if(start===fence)continue;
   let content:string[]=[];while(++i<lines.length&&lines[i].trim()!==fence)content.push(lines[i].trim());
   if(i===lines.length)fail('UNKNOWN_SUMMARY_TEMPLATE');
   const prefixKey=content.find(x=>/^(?:view|section):/.test(x));
   blocks.push(start.slice(3)+(prefixKey?' '+prefixKey:''));
  }
  const expected=['session-dashboard','session-embed view: timeline','session-embed view: highlights','session-report section: mentions','session-report section: locations','session-report section: items','session-report section: long_events','session-report section: long_factions','session-report section: long_quests','session-report section: discoveries','session-report section: decisions','session-report section: mysteries','session-report section: npc_interactions','session-report section: player_actions','session-player-highlights','session-embed view: handoff','session-embed view: mysteries'];
  if(!privateCore||kind!=='sessionsummary'||String(template).toLowerCase()!=='sessiontrackingtemplate'||typeof campaign!=='string'||!date||note.data.session_date!==date||note.path!==prefix+' Session Summary.md'||linkTarget(note.data.session_tracking_note).replace(/\.md$/i,'')!==prefix+' Session Tracking'||blocks.join('|')!==expected.join('|'))fail('UNKNOWN_SUMMARY_TEMPLATE');
  diagnostic('CORE_SESSION_LEGACY_TEMPLATE_LABEL');
 }
 for(const date of array(note.data.session_date))if(!dateKey(date))fail('INVALID_SUMMARY_DATE');
 if(!note.body.trim())diagnostic('SUMMARY_BODY_NOT_INCLUDED');
 return markdown(privateCore&&kind==='longsummary'?normalizeSummaryCallouts(note.body):note.body);
}

