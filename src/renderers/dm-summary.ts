import {dateKey,formatDate} from '../core/chronology.js';
import {fail,type ProjectedNote} from '../core/model.js';
import type {EntityPageContext} from './entity-pages.js';
import {isDmSummary,summaryKind} from '../core/summaries.js';
const headings=['Opening Situation','Priority DM Preparation','Session Developments','World and Entity Activity','Next Session Handoff','DM-Only Notes'];
const expected=['key_events','quests','decisions','continuity','npcs','faction_movements','mysteries','arcs','items','world_changes','locations','handoff'];
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
// The vault currently uses the default ITS/Obsidian callout treatment.
// The view is deliberately expanded for the approved reading audience; an
// optional disclosure remains for readers who prefer to collapse a section.
// This presentation choice never changes the source note or export policy.
const calloutPaths:Record<string,string>={
 summary:'<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2M8 12h8M8 16h8"/>',
 warning:'<path d="M10.3 4.1 2 18.5A1.7 1.7 0 0 0 3.5 21h17a1.7 1.7 0 0 0 1.5-2.5L13.7 4.1a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7h.01"/>',
 note:'<path d="m16 3 5 5M4 20l4.7-1.2L21 6.5 17.5 3 5.2 15.3 4 20Z"/>',
 tip:'<path d="M12 22c3.5 0 7-2.7 7-7.2 0-3-1.9-5.5-4.7-7.8.4 2.9-1 3.6-2.2 4.3C13 7.8 11 4.6 8.5 2 8.8 6.5 5 9.4 5 15c0 4 2.8 7 7 7Z"/><path d="M9.5 19c0-1.8 1.3-3 2.5-4.5 1.2 1.5 2.5 2.7 2.5 4.5"/>',
 example:'<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>'
};
const calloutIcon=(type:string)=>'<svg class="dm-callout-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(calloutPaths[type]??calloutPaths.note)+'</svg>';
// These source callouts were only disclosure controls around the Obsidian
// renderer blocks. The wiki already provides the equivalent named sections.
const rendererWrapperTitles:Readonly<Record<string,readonly string[]>>={
 'Session Developments':['Dated session developments','Recorded developments (Session Tracking)'],
 'World and Entity Activity':['Relevant entity and world records'],
 'Next Session Handoff':['Outstanding handoffs','Outstanding handoffs (authoritative Tracking)'],
};
function rendererWrapper(heading:string|undefined,title:string,body:string):boolean{
 if(!heading||!rendererWrapperTitles[heading])return false;
 const known=[heading,...rendererWrapperTitles[heading]].some(s=>s.toLowerCase()===title.toLowerCase());
 return known&&/^[ \t]*`{3}session-(?:embed|report)[ \t]*$/m.test(body);
}
async function renderCallouts(source:string,markdown:(body:string)=>Promise<string>,heading?:string){
 const lines=source.split('\n'),out:string[]=[];let pending:string[]=[];
 const flush=async()=>{if(pending.length){out.push(await markdown(pending.join('\n')));pending=[];}};
 for(let i=0;i<lines.length;i++){
  const mark=/^\s*>[ \t]*\[!([a-z0-9_-]+)\]([+-])?(?:[ \t]+(.*))?$/i.exec(lines[i]);
  if(!mark){pending.push(lines[i]);continue;}await flush();
  const block:string[]=[];while(i+1<lines.length&&/^\s*>/.test(lines[i+1])){const next=lines[i+1];if(/^\s*>[ \t]*\[![a-z0-9_-]+\]/i.test(next))break;block.push(next.replace(/^\s*>[ \t]?/,''));i++;}
  const type=mark[1].toLowerCase(),title=(mark[3]?.trim()||type[0].toUpperCase()+type.slice(1)).replace(/^Private preparation(?=\s*\(|$)/i,'Preparation');
  const sourceBody=block.join('\n');
  const body=await markdown(sourceBody);
  if(rendererWrapper(heading,title,sourceBody)){out.push(body);continue;}
  out.push('<details class="callout dm-callout" data-callout="'+esc(type)+'" open><summary class="dm-callout-title">'+calloutIcon(type)+'<span>'+esc(title)+'</span><svg class="dm-callout-fold" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="dm-callout-body">'+body+'</div></details>');
 }
 await flush();return out.join('');
}

// Keep authored preparation distinct from the dated evidence-backed ledger;
// preserve authored preparation separately from session facts without extra audience banners.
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
 let html='<div class="journal-context"><div><strong>Session date</strong><span>'+formatDate(date)+'</span></div><div><strong>Campaign</strong><span>'+esc(campaign)+'</span></div>'+(related.length?'<div><strong>Related summaries</strong>'+related.map(n=>c.dateLink(n,summaryKind(n)==='sessionsummary'?'Session summary':'Long summary')).join('<br>')+'</div>':'')+'</div>';
 if(typeof d.session_title==='string'&&d.session_title.trim())html+='<div class="journal-session-title">'+await c.value(d.session_title)+'</div>';
 const preamble=body.slice(0,parts[0].index).trim();if(preamble)html+='<section class="dm-source-notice" aria-label="Source review notice">'+await renderCallouts(preamble,markdown)+'</section>';
 for(const [i,part] of parts.entries()){
  const h=part[1],source=body.slice(part.index!+part[0].length,parts[i+1]?.index??body.length).trim();
  const privateSection=h==='DM-Only Notes';
  // Retain the actual preparation and historical notes in the visible reading
  // view. Keep the canonical heading contract above for source validation.
  const cleaned=source.replace(privateSection?/^(\s*(?:>\s*)+)#{1,6}\s+(.+)$/gm:/(?!)/g,(_,prefix,title)=>prefix+'**'+title+'**');
  const rendered=source?await renderCallouts(cleaned,markdown,h):'<p class="journal-empty">No authored notes recorded.</p>';
  html+='<section class="entity-section dm-summary-section"><h2>'+(privateSection?'DM Notes':h)+'</h2>'+rendered+'</section>';
 }
 if(prev||next)html+='<nav class="journal-neighbors" aria-label="DM Summary navigation">'+(prev?c.dateLink(prev,'Earlier DM summary · '+formatDate(dateKey(prev.data.session_date)!)):'<span></span>')+(next?c.dateLink(next,'Later DM summary · '+formatDate(dateKey(next.data.session_date)!)):'')+'</nav>';
 return html;
}
