import {dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {isPlayerJournal,summaryKind} from '../core/summaries.js';
import {fail,type ProjectedNote} from '../core/model.js';
import type {EntityPageContext} from './entity-pages.js';
import {isCharacterNote} from './entity-pages.js';
import {normalizeSummaryCallouts} from '../core/summary-callouts.js';
/** A journal owns its authored body. The related Tracking blocks are projections,
 * not replacement narrative or evidence of private thoughts. */
export async function renderPlayerJournal(note:ProjectedNote,c:EntityPageContext,markdown:(body:string)=>Promise<string>){
 const d=note.data,date=dateKey(d.session_date);

 const campaign=String(d.campaign??''),ref=typeof d.character==='string'?linkTarget(d.character):'';
 if(!date||!campaign||note.path.split('/')[1]!==campaign||note.path.split('/')[3]!==date||!ref||ref.includes('#'))fail('INVALID_PLAYER_JOURNAL_IDENTITY');
 const template=String(d.template??'').toLowerCase();
 // One committed legacy journal is mislabeled as a Tracking template. Accept
 // only the exact canonical journal structure and four known read-only blocks.
 // Never execute the named template or treat a Tracking owner as a journal.
 if(template&&template!=='playersummarytemplate'){
  const actorName=ref.split('/').at(-1)!.replace(/\.md$/i,'');
  const filename=actorName+' Summary - '+campaign+' '+date+'.md';
  const folder='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/Player Summaries/';
  const fence=String.fromCharCode(96).repeat(3);
  const pattern=new RegExp(fence+'session-player-detail\\s*\\r?\\nsection: (changes|moments|quotes|next)\\r?\\ncollapsed: true\\r?\\n'+fence,'g');
  const sections=[...note.body.matchAll(pattern)].map(m=>m[1]);
  const rest=note.body.replace(pattern,'');
  if(template!=='sessiontrackingtemplate'||![folder+filename,folder+actorName+'/'+filename].includes(note.path)||sections.join(',')!=='changes,moments,quotes,next'||rest.includes(fence+'session-'))fail('UNKNOWN_PLAYER_JOURNAL_TEMPLATE');
  c.diagnostic('CORE_JOURNAL_LEGACY_TEMPLATE_LABEL');
 }
 const actor=c.resolve(ref);
 const canonicalActor=actor&&isCharacterNote(actor)&&actor.data.campaign===campaign&&actor.path.split('/')[2]==='2 - The Party'?actor:undefined;
 if(!canonicalActor)c.diagnostic('CORE_JOURNAL_ACTOR_UNAVAILABLE');
 let html='<div class="journal-context"><div><strong>Session date</strong><span>'+formatDate(date)+'</span></div>';
 if(canonicalActor)html+='<div><strong>Character</strong><span>'+c.dateLink(canonicalActor,canonicalActor.title)+'</span></div>';
 const sameSession=c.notes.filter(n=>n.data.campaign===campaign&&dateKey(n.data.session_date)===date&&summaryKind(n)==='sessionsummary');
 if(sameSession.length===1)html+='<div><strong>Session</strong><span>'+c.dateLink(sameSession[0],'Read session summary')+'</span></div>';
 html+='</div>';
 if(typeof d.session_title==='string'&&d.session_title.trim())html+='<div class="journal-session-title">'+await c.value(d.session_title)+'</div>';
 if(note.body.trim())html+=await markdown(normalizeSummaryCallouts(note.body));
 else if(typeof d.summary==='string'&&d.summary.trim())html+='<h2>Stored journal summary</h2>'+await c.value(d.summary);
 else c.diagnostic('CORE_JOURNAL_BODY_MISSING');
 if(canonicalActor){
  const journals=c.notes.filter(n=>isPlayerJournal(n)&&n.data.campaign===campaign&&dateKey(n.data.session_date)&&typeof n.data.character==='string'&&!linkTarget(n.data.character).includes('#')&&c.resolve(linkTarget(n.data.character))?.path===canonicalActor.path)
    .sort((a,b)=>String(a.data.session_date).localeCompare(String(b.data.session_date))||a.path.localeCompare(b.path));
  const at=journals.findIndex(n=>n.path===note.path);
  const prev=at>0?journals[at-1]:undefined,next=at>=0?journals[at+1]:undefined;
  if(prev||next)html+='<nav class="journal-neighbors" aria-label="Character journal navigation">'+(prev?c.dateLink(prev,'Earlier journal · '+formatDate(dateKey(prev.data.session_date)!)):'<span></span>')+(next?c.dateLink(next,'Later journal · '+formatDate(dateKey(next.data.session_date)!)):'')+'</nav>';
 }
 return html;
}
