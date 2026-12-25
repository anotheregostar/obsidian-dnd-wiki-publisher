import {dateKey,formatDate} from '../core/chronology.js';
import {fail,type ProjectedNote} from '../core/model.js';
import type {EntityPageContext} from './entity-pages.js';
import {isDmSummary,summaryKind} from '../core/summaries.js';
const headings=['Opening Situation','Priority DM Preparation','Session Developments','World and Entity Activity','Next Session Handoff','DM-Only Notes'];
const expected=['key_events','quests','decisions','continuity','npcs','faction_movements','mysteries','arcs','items','world_changes','locations','handoff'];
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const callouts=(s:string)=>s.replace(/^(\s*(?:>\s*)+)\[![a-z0-9_-]+\][+-]?(?:\s+(.+))?$/gim,(_,prefix,title)=>title?prefix+'**'+title.trim()+'**':prefix.trimEnd());
// Keep authored preparation distinct from the dated evidence-backed ledger;
// the retained original DM account is clearly labelled historical/private.
export async function renderDmSummary(note:ProjectedNote,c:EntityPageContext,markdown:(body:string)=>Promise<string>){
 const d=note.data,date=dateKey(d.session_date),campaign=d.campaign;
 if(!isDmSummary(note)||typeof campaign!=='string'||!date||d.session_date!==date||note.path.split('/').length!==6||!note.path.startsWith('1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/DM Summary Notes/'))fail('INVALID_DM_SUMMARY_IDENTITY');
 const body=note.body.replace(/\r\n/g,'\n').replace(/%%[\s\S]*?%%/g,'').replace(/<!--[\s\S]*?-->/g,'');
 const parts=[...body.matchAll(/^## (Opening Situation|Priority DM Preparation|Session Developments|World and Entity Activity|Next Session Handoff|DM-Only Notes)[ \t]*$/gm)];
 if(parts.map(m=>m[1]).join('|')!==headings.join('|'))fail('UNSUPPORTED_DM_SUMMARY_BODY');
 const template=d.template==null?'':String(d.template).toLowerCase();
 if(!['','dmsummarytemplate','dmsessionsummarytemplate','sessiontrackingtemplate'].includes(template))fail('UNKNOWN_DM_SUMMARY_TEMPLATE');
 const tick=String.fromCharCode(96).repeat(3);
 const blockPattern=new RegExp('^(?:>\\s*)?'+tick+'session-(?:report|embed)\\s*\\n(?:>\\s*)?(?:section|view):\\s*([a-z_]+)','gm');
 if(template==='sessiontrackingtemplate'){
  if([...body.matchAll(blockPattern)].map(m=>m[1]).join('|')!==expected.join('|'))fail('UNKNOWN_DM_SUMMARY_TEMPLATE');
  c.diagnostic('CORE_DM_SUMMARY_LEGACY_TEMPLATE_LABEL');
 }
 const related=c.notes.filter(n=>n.data.campaign===campaign&&n.data.session_date===date&&summaryKind(n)&&n.path==='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' '+(summaryKind(n)==='sessionsummary'?'Session Summary':'Long Summary')+'.md');
 const earlier=c.notes.filter(n=>isDmSummary(n)&&n.data.campaign===campaign&&dateKey(n.data.session_date)&&n.path.split('/')[4]==='DM Summary Notes').sort((a,b)=>String(a.data.session_date).localeCompare(String(b.data.session_date)));
 const pos=earlier.findIndex(n=>n.path===note.path),prev=pos>0?earlier[pos-1]:undefined,next=pos>=0?earlier[pos+1]:undefined;
 let html='<div class="dm-private-banner"><strong>DM only</strong><span>Private preparation and campaign records. This page is never included in a player export.</span></div><div class="journal-context"><div><strong>Session date</strong><span>'+formatDate(date)+'</span></div><div><strong>Campaign</strong><span>'+esc(campaign)+'</span></div>'+(related.length?'<div><strong>Related summaries</strong>'+related.map(n=>c.dateLink(n,summaryKind(n)==='sessionsummary'?'Session summary':'Long summary')).join('<br>')+'</div>':'')+'</div>';
 if(typeof d.session_title==='string'&&d.session_title.trim())html+='<div class="journal-session-title">'+await c.value(d.session_title)+'</div>';
 const preamble=body.slice(0,parts[0].index).trim();if(preamble)html+='<section class="dm-source-notice" aria-label="Source review notice">'+await markdown(callouts(preamble))+'</section>';
 for(const [i,part] of parts.entries()){
  const h=part[1],source=body.slice(part.index!+part[0].length,parts[i+1]?.index??body.length).trim();
  const privateSection=h==='DM-Only Notes';
  // Preserve the authored note, but make its private/retained archive a native disclosure.
  // Strip only decorative callout markers; their text and original body stay intact.
  const cleaned=callouts(source).replace(privateSection?/^(\s*(?:>\s*)+)#{1,6}\s+(.+)$/gm:/(?!)/g,(_,prefix,title)=>prefix+'**'+title+'**');
  const rendered=source?await markdown(cleaned):'<p class="journal-empty">No authored notes recorded.</p>';
  html+='<section class="entity-section dm-summary-section"><h2>'+h+'</h2>'+(privateSection?'<details class="session-entry dm-private-notes"><summary><span class="session-entry-title">Private preparation and retained authored notes</span></summary><div class="session-entry-inner">'+rendered+'</div></details>':rendered)+'</section>';
 }
 if(prev||next)html+='<nav class="journal-neighbors" aria-label="DM Summary navigation">'+(prev?c.dateLink(prev,'Earlier DM summary · '+formatDate(dateKey(prev.data.session_date)!)):'<span></span>')+(next?c.dateLink(next,'Later DM summary · '+formatDate(dateKey(next.data.session_date)!)):'')+'</nav>';
 return html;
}
