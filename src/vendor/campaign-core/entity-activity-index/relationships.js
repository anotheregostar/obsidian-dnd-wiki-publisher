'use strict';
const policy=require('../shared/record-policy');

const domain=require('../shared/domain-presentation');
const text=domain.recordText;
const historicalLabels=domain.historicalRelationshipLabels;

function plain(value) {
  return text(value).replace(/\[\[([^\]]+)\]\]/g, (_, link) =>
    link.includes('|') ? link.split('|').at(-1) : link.split('#')[0].split('/').at(-1));
}

function fields(...values) {
  return [...new Set(values.flat().map(text).filter(Boolean))];
}

function compare(a, b) {
  return a.date.localeCompare(b.date) || (a.record.event_order ?? a.record.order ?? 0) - (b.record.event_order ?? b.record.order ?? 0)
    || a.index - b.index || a.id.localeCompare(b.id);
}

function canonicalTrackingRow(row, campaign) {
  if (row?.owner !== 'sessiontracking' || typeof row.path !== 'string' || typeof row.date !== 'string') return false;
  if (!policy.isISODate(row.date)) return false;
  const match = /^1-Campaigns\/([^/]+)\/1 - Session Summaries\/(\d{4}-\d{2}-\d{2})\/([^/]+)\.md$/i.exec(row.path);
  return Boolean(match && match[1].toLowerCase() === campaign && match[2] === row.date
    && match[3].toLowerCase() === `${campaign} ${row.date} session tracking` && typeof row.campaign === 'string' && row.campaign.toLowerCase() === campaign);
}

function aggregate(rows, {campaign, sourcePath, resolve, evidence}) {
  if (typeof campaign !== 'string' || !campaign.trim()) return [];
  const key = campaign.trim().toLowerCase();
  const groups = new Map();
  const owners = new Map();
  const candidates = new Map();
  const conflictingIds = new Set();
  for (const row of rows) {
    if (!canonicalTrackingRow(row, key)) continue;
    const record = row.record;
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const detail = row.field === 'entity_details' && text(record.section).toLowerCase() === 'relationship';
    if (!detail && row.field !== 'npc_relationships') continue;
    const id = text(record.id);
    if (!id || !policy.isDatedCandidate(record)) continue;
    const owner = owners.get(row.date);
    if (owner && owner !== row.path) owners.set(row.date, false);
    else if (!owners.has(row.date)) owners.set(row.date, row.path);
    const identity = JSON.stringify([row.path, row.field, id]);
    if (candidates.has(identity)) {
      const first = candidates.get(identity);
      if (first.row.index !== row.index || JSON.stringify(first.row.record) !== JSON.stringify(record)) conflictingIds.add(identity);
      continue;
    }
    candidates.set(identity, {row, detail, id});
  }
  for (const [identity, {row, detail, id}] of candidates) {
    if (conflictingIds.has(identity) || owners.get(row.date) !== row.path) continue;
    const record = row.record;
    if (!policy.matchesRecordDate(record,row.date)) continue;
    const tier = typeof evidence === 'function' ? evidence(row) : 'documented';
    const source = resolve(detail ? record.entity : record.npc);
    const counterpart = resolve(record.target ?? record.related_entity ?? (detail ? record.participant : record.pc ?? record.character ?? record.other_character));
    if (source?.path !== sourcePath || !counterpart || counterpart.path === sourcePath) continue;

    const model=domain.relationshipFields(record);
    const kind=model.change, labels=model.labels;
    const known=domain.knownSocialStatus(model.status);
    const status=!domain.isRelationshipNonChange(kind)&&known?[known,domain.socialStatusTone(known)]:undefined;
    const description=domain.isRelationshipNonChange(kind)?'':model.description;
    const interactions = fields(record.interactions, record.interaction, labels.interactions, labels.interaction);
    if (!interactions.length && !labels.relationship && kind !== 'mention') interactions.push(...fields(record.text));
    const change = fields(record.relationship_development, record.relationship_changes, record.kind);
    const locations = fields(record.location, record.related_locations);
    const events = fields(record.related_event, record.related_events);
    const participants = fields(record.participants, record.related_npcs, record.related_pcs, record.related_factions)
      .filter(ref => ![sourcePath, counterpart.path].includes(resolve(ref)?.path));
    const notes = fields(record.notes, labels.notes);
    const outcome = fields(record.outcome);
    if (record.relationship_duplicate_of || kind === 'mention') continue;
    if (!status && !description && !interactions.length && !change.length && !notes.length) continue;
    const group = groups.get(counterpart.path) || {counterpart, entries: []};
    group.entries.push({row, id, date: row.date, index: row.index ?? 0, record, tier, status, description,
      kind, interactions, change, locations, events, participants, notes, outcome,statusKey:model.statusKey});
    groups.set(counterpart.path, group);
  }

  return [...groups.values()].map(group => {
    const seen = new Map();
    let status;
    let description = '';
    let interactionDescription = '';
    let statusSource,descriptionSource,contextSource;
    const direct=(entry,keys,value)=>{for(const key of keys){const raw=entry.record[key];if(typeof raw==='string'&&text(raw)===value)return {row:entry.row,fieldPath:[key]};if(Array.isArray(raw)){const hits=raw.map((v,i)=>text(v)===value?i:-1).filter(i=>i>=0);if(hits.length===1)return {row:entry.row,fieldPath:[key,hits[0]]};if(hits.length>1)return null;}}return null;};
    const history = [];
    for (const entry of group.entries.sort(compare)) {
      if (entry.status) {status = entry.status; const key=entry.statusKey;statusSource=key?{row:entry.row,fieldPath:[key]}:null;}
      if (entry.description) {description = entry.description;descriptionSource=direct(entry,['relationship_description','relationship'],entry.description);}
      const context = entry.notes[0] || entry.outcome[0] || entry.interactions[0];
      if (context) {interactionDescription = context;contextSource=direct(entry,['notes','outcome','interactions','interaction','text'],context);}
      for (const interaction of entry.interactions) {
        const content = plain(interaction).normalize('NFC').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').toLowerCase();
        const fingerprint = JSON.stringify([entry.date, content]);
        const previous = seen.get(fingerprint);
        if (previous) {
          previous.contributors.push(entry.row);previous.interactionSource=null;
          for (const field of ['change', 'locations', 'events', 'participants', 'notes', 'outcome'])
            previous[field] = fields(previous[field], entry[field]);
          continue;
        }
        // Do not edit one copy of a deduplicated within-record interaction. The
        // second copy would otherwise survive and appear as a new paragraph.
        const parsed=historicalLabels(entry.record.text);
        const rawInteractions=[entry.record.interactions,entry.record.interaction,parsed.interactions,parsed.interaction].flat().map(text).filter(Boolean);
        const copies=rawInteractions.filter(v=>v===interaction).length;
        const item = {...entry, interaction, contributors:[entry.row],interactionSource:copies>1?null:direct(entry,['interactions','interaction','text'],interaction)};
        seen.set(fingerprint, item);
        history.push(item);
      }
    }
    const [statusLabel, badge] = status || ['Unknown', 'unknown'];
    return {counterpart: group.counterpart, statusLabel, badge, description: description || interactionDescription, history, statusSource, descriptionSource:description?descriptionSource:contextSource, contributors:group.entries.map(e=>e.row)};
  }).sort((a, b) => a.counterpart.basename.localeCompare(b.counterpart.basename) || a.counterpart.path.localeCompare(b.counterpart.path));
}

module.exports = {aggregate};
