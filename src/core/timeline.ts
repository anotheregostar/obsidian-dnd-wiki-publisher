import { array, record, fail, type ProjectedNote } from './model.js';
import { basename, linkTarget as target, campaigns, noteOrder as order, dateKey, formatDate, sessionContext } from './chronology.js';

export interface TimelineRow {
  date: string;
  formattedDate: string;
  page: ProjectedNote;
  chapter: unknown;
  dateTarget?: ProjectedNote;
  activity: unknown;
}
/** Receives projected audience notes only. No filesystem reads or vault JS evaluation. */
export function npcTimeline(note: ProjectedNote, notes: ProjectedNote[]): TimelineRow[] {
  const ownCampaigns = campaigns(note);
  if (!ownCampaigns.length) return [];
  const sameCampaign = (n: ProjectedNote) => campaigns(n).some(c => ownCampaigns.includes(c));
  const matchesNpc = (v: unknown) => {
    const t = target(v).replace(/\.md$/i, '');
    if (!t.includes('/') && new Set([note,...notes.filter(sameCampaign)].filter(n=>basename(n.path)===t).map(n=>n.path)).size>1) fail('AMBIGUOUS_TIMELINE_NPC');
    return t.includes('/') ? t === note.path.replace(/\.md$/i, '') : t === basename(note.path);
  };
  const scoped = notes.filter(sameCampaign).sort(order);
  const rows: TimelineRow[] = [];
  for (const page of scoped) {
    const p = page.data;
    if (!['event', 'quest'].includes(String(p.type)) || !array(p.related_npcs).some(matchesNpc)) continue;
    const activity = record(p.npc_activity) ? p.npc_activity : {};
    const dates = new Set(array(p.session_date).map(dateKey).filter((d): d is string => !!d));
    for (const [date, entries] of Object.entries(activity)) {
      const key = dateKey(date);
      if (key && record(entries) && Object.keys(entries).some(matchesNpc)) dates.add(key);
    }
    for (const date of [...dates].sort()) {
      const direct = Object.keys(activity).find(matchesNpc);
      const nested = record(activity[date]) ? activity[date] : {};
      const key = Object.keys(nested).find(matchesNpc);
      const action = direct ? activity[direct] : key ? nested[key] : undefined;
      if (action == null || action === '' || action === '—') continue;
      const context=sessionContext(note,scoped,date);
      rows.push({
        date, page, activity: action, chapter: context.chapter,
        dateTarget: context.dateTarget,
        formattedDate: formatDate(date),
      });
    }
  }
  return rows.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : order(a.page, b.page));
}

