import { type Note, type ProjectedNote, fail } from './model.js';
export const isPlayerJournal=(note:Note)=>String(note.data.type).toLowerCase()==='playersummary';
export const isDmSummary=(note:Note)=>['dmsummary','dm_summary'].includes(String(note.data.type).toLowerCase());
export type SummaryKind='sessionsummary'|'longsummary';
export function summaryKind(note:Note):SummaryKind|undefined {
 const type=String(note.data.type).toLowerCase();
 if(['sessionsummary','session_summary'].includes(type))return 'sessionsummary';
 if(['longsummary','long_session_summary'].includes(type))return 'longsummary';
 return undefined;
}
/** DM display identity only. Player titles always come from explicit review. */
export function summaryTitle(note:Note):string {
 const fallback=note.path.split('/').pop()!.replace(/\.md$/i,'');
 const title=note.data.title;
 if(typeof title!=='string'||!title.trim())return fallback;
 const wiki=title.trim().match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
 if(wiki)return fallback; // A self-link is an authoring value, not a literal page title.
 return title;
}
export function uniqueSummary(notes:ProjectedNote[]):ProjectedNote|undefined {
 if(notes.length>1)fail('AMBIGUOUS_SESSION_DATE');
 return notes[0];
}

