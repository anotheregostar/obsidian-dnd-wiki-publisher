import { summaryKind, uniqueSummary } from './summaries.js';
import { array, type ProjectedNote } from './model.js';
export const basename=(s:string)=>s.split('/').pop()!.replace(/\.md$/i,'');
export const linkTarget=(v:unknown)=>String(v??'').trim().replace(/^\[\[/,'').replace(/\]\]$/,'').split('|')[0].trim();
export const campaigns=(n:ProjectedNote)=>array(n.data.campaign).map(v=>basename(linkTarget(v)).toLowerCase());
export const noteOrder=(a:ProjectedNote,b:ProjectedNote)=>a.path<b.path?-1:a.path>b.path?1:0;
export function dateKey(v:unknown):string|undefined {
 const s=String(v??'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return undefined;
 const d=new Date(s+'T00:00:00Z');
 return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===s?s:undefined;
}
export const formatDate=(date:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}).format(new Date(date+'T00:00:00Z'));
/** Only projected notes are eligible, with explicit overlapping campaign values. */
export function sessionContext(note:ProjectedNote,notes:ProjectedNote[],date:string) {
 const own=campaigns(note);
 const scoped=notes.filter(n=>campaigns(n).some(c=>own.includes(c))).sort(noteOrder);
 const matches=(n:ProjectedNote,type:string)=>summaryKind(n)===type&&array(n.data.session_date).some(d=>dateKey(d)===date);
 const session=uniqueSummary(scoped.filter(n=>matches(n,'sessionsummary')));
 const long=uniqueSummary(scoped.filter(n=>matches(n,'longsummary')));
 const running=scoped.find(n=>own.some(c=>basename(n.path).toLowerCase()==='running '+c+' summaries'));
 return {chapter:array(session?.data.chapter)[0],dateTarget:long??running};
}


