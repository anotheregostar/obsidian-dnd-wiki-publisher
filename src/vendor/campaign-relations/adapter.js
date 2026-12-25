/* Campaign Relations: read-only graph adapter for entity notes and session tracking.
 * No runtime dependencies; safe to unit test outside Obsidian.
 */
'use strict';
const {buildIdentityIndex}=require('./identity');
const policy=require('./record-policy');

const ENTITY_TYPES = new Set(['npc', 'faction', 'player', 'pc', 'character', 'party']);
const EMPTY = new Set(['', '[none]', '[unknown]', 'none', 'unknown', 'null', 'n/a']);
const CONTEXT_FIELDS = ['related_npcs', 'related_pcs', 'related_factions'];
const LIST_FIELDS = {
  primary_allies: 'ally', primary_enemies: 'enemy',
  allies: 'ally', enemies: 'enemy', friends: 'friend', rivals: 'rival',
  spouse: 'spouse', partner: 'partner', siblings: 'family', family: 'family',
  parents: 'parent', children: 'child', mentor: 'mentor',
};
const RELATION_TYPES = {
  ally: { label: 'Allied', color: '#359e78' },
  enemy: { label: 'Hostile', color: '#df665f' },
  neutral: { label: 'Neutral', color: '#9da2aa' },
  friend: { label: 'Friends', color: '#379fcb' },
  rival: { label: 'Rivals', color: '#d28e4d' },
  suspicious: { label: 'Suspicious', color: '#d3a150' },
  friendly: { label: 'Friendly', color: '#4bbaac' },
  member: { label: 'Member of', color: '#9673cf' },
  party_peer: { label: 'Fellow party member', color: '#5ba7d7' },
  party_contact: { label: 'Dealt with party', color: '#628fb0' },
  family: { label: 'Family', color: '#d1a64f' },
  parent: { label: 'Parent of', color: '#d1a64f' },
  child: { label: 'Child of', color: '#d1a64f' },
  spouse: { label: 'Spouses', color: '#c775ba' },
  partner: { label: 'Partners', color: '#c775ba' },
  mentor: { label: 'Mentor', color: '#9673cf' },
  reference: { label: 'Referenced (not a bond)', color: '#778899' },
  unknown: { label: 'Unclassified', color: '#b6a78c' },
};

function usable(x) {
  if (x == null) return false;
  const str = String(x).trim();
  return !EMPTY.has(str.toLowerCase());
}
function string(x) { return typeof x === 'string' ? x.trim() : ''; }
function nameFromPath(path) { return path.split('/').pop().replace(/\.md$/i, ''); }
const date=policy.datePrefix;
function campaignOf(fm) { return string(fm?.campaign).replace(/\[\[|\]\]/g, '').toLowerCase(); }
function normalizeEntityType(t) { t = String(t || '').toLowerCase(); return t === 'pc' || t === 'character' ? 'player' : t; }
function isParty(fm) {
  const type=String(fm?.type||'').toLowerCase();
  return type==='party'||(!type && String(fm?.icon_type||'').toLowerCase()==='party');
}
function isEntity(fm) { return isParty(fm) || ENTITY_TYPES.has(String(fm?.type || '').toLowerCase()); }
function linkRefs(raw) {
  if (Array.isArray(raw)) return raw.flatMap(linkRefs);
  if (!usable(raw) || typeof raw !== 'string') return [];
  const links = [...raw.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1].split('|')[0].split('#')[0].trim());
  if (links.length) return links.filter(usable);
  // Plain names are accepted in link-designated fields only. Never parse prose.
  return /^[\p{L}\p{N}\p{M}_ .,'’()\/\-!&]+$/u.test(raw.trim()) ? [raw.trim()] : [];
}
function oneLink(raw) { return linkRefs(raw)[0] || ''; }
function statusKind(s) {
  s = string(s).toLowerCase().trim();
  if (/^(allied|allies|ally|friendly ally|cooperative)$/.test(s)) return 'ally';
  if (/^(enemy|enemies|hostile|adversarial|opposed)$/.test(s)) return 'enemy';
  if (/^(neutral|indifferent)$/.test(s)) return 'neutral';
  if (/^(friendly)$/.test(s)) return 'friendly';
  if (/^(friend|friends)$/.test(s)) return 'friend';
  if (/^(suspicious|suspicion|distrustful|wary)$/.test(s)) return 'suspicious';
  if (/^(rival|rivals)$/.test(s)) return 'rival';
  return 'unknown';
}
// Display a single status vocabulary regardless of inconsistent raw YAML
// variants. Keep the original value separately for provenance and diagnostics.
function canonicalStatus(raw) {
  const input=string(raw);
  if(!input)return '';
  const kind=statusKind(input);
  return RELATION_TYPES[kind]?.label||'Unclassified';
}
function outcomeOnlyStatus(raw) {
  return /^(unresolved|pending|undecided|open|under negotiation|not decided)$/i.test(string(raw));
}
const hiddenRecord=policy.isHidden;
function toList(v) { return Array.isArray(v) ? v : usable(v) ? [v] : []; }
function flatDescription(v) { return string(v).replace(/\s+/g, ' ').slice(0, 1400); }
function identityKey(raw) {
  return oneLink(raw).split('/').pop().replace(/\.md$/i, '').trim().toLowerCase();
}
function identityMatches(raw, node) {
  if (!node) return false;
  const wanted = identityKey(raw);
  if (!wanted) return false;
  const candidates = [node.name, nameFromPath(node.id), ...node.aliases];
  return candidates.some(value => identityKey(value) === wanted);
}
// Migrated npc_events and character-activity records can live in the
// npc_relationships section without actually declaring a two-party bond.
// They must not count as broken relationships or generate inferred edges.
// An explicitly relationship-typed record without an endpoint IS incomplete.
// An explicit "mention" or explicit statement that two people have no known
// personal bond is evidence *against* drawing a social relationship edge.
// It can still appear as a context-only reference if requested.
function isMentionOnly(entry) {
  const change=string(entry.relationship_change).toLowerCase();
  const description=[entry.relationship,entry.relationship_description,entry.nature,entry.notes,entry.text].map(string).join(' ');
  return change==='mention' ||
    /\bno direct (?:personal )?relationship\b|\bdirect (?:personal )?relationship (?:was |has )?not established\b|\bno evidence of (?:a )?(?:direct |personal )?relationship\b/i.test(description);
}
function directPartyEncounter(summary, name) {
  const text=string(summary);
  if (!text || !name) return false;
  const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  // Require the subject to directly act toward "the party", rather than
  // merely being named in an event that also involved the PCs.
  const pattern=new RegExp('\\b'+escaped+'\\b[\\s\\S]{0,130}\\b(?:offered|approached|diverted|addressed|warned|recruited|met with|escorted|challenged|invited|confronted|negotiated with|bargained with|spoke to)\\s+(?:the\\s+)?party\\b','i');
  return pattern.test(text);
}
function relationshipIntent(entry) {
  return !!(
    usable(entry.target) || usable(entry.related_npc) || usable(entry.related_faction) ||
    usable(entry.other_npc) || usable(entry.related_pc) ||
    usable(entry.relationship_status) || usable(entry.relationship_change) ||
    usable(entry.relationship) || usable(entry.nature) ||
    /^REL[-_]/i.test(string(entry.id))
  );
}
function rememberDiagnostic(diagnostics, reason, rec, entry, source, target, resolution = '') {
  if (diagnostics.trackingProblems.length >= 50) return;
  diagnostics.trackingProblems.push({
    reason, path: rec.path, recordId: string(entry.id),
    source: string(source) || '[Missing]', target: string(target) || '[Missing]',
    sourceEntityNote: string(entry.source_entity_note),
    sourceLocator: string(entry.source_locator),
    resolution: string(resolution),
  });
}


/**
 * Pure normalized graph builder. `resolve(link, sourcePath, campaign)` returns
 * an exact canonical file path or null. Never infers social ties from prose.
 */
function buildRelations(records, resolve, options = {}) {
  records=records.filter(r=>!hiddenRecord(r.fm));
  const config = {
    campaign: String(options.campaign || '').toLowerCase(),
    contextLinks: !!options.contextLinks,
    includePending: !!options.includePending,
    asOf: date(options.asOf),
    includeUndatedHistorical: !!options.includeUndatedHistorical,
    partyPeers: !!options.partyPeers,
  };
  const identities=buildIdentityIndex(records);
  const canonicalOf=identities.canonicalPath;
  const diagnostics = { entityNotes: 0, trackingNotes: 0, unresolved: 0,
    personaNotesCollapsed:identities.collapsed.length, identityConflicts:identities.conflicts.length,
    personaSelfLinksRemoved:0, personaMembershipClaimsSuppressed:0, personaMembershipClaims:[],
    unreviewed: 0, incompleteTracking: 0, nonRelationalActivity: 0,
    skippedCampaign: 0, duplicates: 0, unclassifiedTracking: 0,
    rawTrackingReads: 0, rawTrackingErrors: 0, trackingEntries: 0,
    trackingDated: 0, trackingAccepted: 0, trackingAdded: 0,
    trackingMissingSource: 0, trackingMissingTarget: 0, trackingSkippedDate: 0,
    trackingRecoveredSource: 0, trackingProblems: [],
    partyNotes: 0, partyRosterEntries: 0, partyMembersAdded: 0, partyPeersAdded: 0,
    partyUnresolved: 0, partyRosterDisagreements: 0, partyProblems: [],
    partyContactsAdded: 0, trackingMentionOnly: 0,
    trackingEntityDetails: 0, trackingEntityDetailsAdded: 0,
    trackingEntityDetailsUndated: 0,
    trackingDuplicateReferencesResolved:0, trackingBrokenDuplicateReferences:0,
    trackingSameDayStatusConflicts:0, statusVariantsNormalized:0, statusVariantExamples:[] };
  // Keep the source of every membership assertion. A collapsed persona note
  // may describe a *claimed* faction identity; it is not evidence that the
  // canonical person actually belongs to that faction.
  const suppressPersonaMembership=(rec,field,raw,canonical)=>{
    diagnostics.personaMembershipClaimsSuppressed++;
    if(diagnostics.personaMembershipClaims.length<80)diagnostics.personaMembershipClaims.push({
      personaNote:rec.path,canonicalNote:canonical,field,claimedTarget:String(raw),
    });
  };
  const collapsedPersonaName=new Map();
  for(const info of identities.collapsed){
    for(const n of [info.name,nameFromPath(info.path)]){
      const k=info.campaign+'\0'+String(n).trim().toLowerCase();
      if(!collapsedPersonaName.has(k))collapsedPersonaName.set(k,new Set());
      collapsedPersonaName.get(k).add(info.canonicalPath);
    }
  }
  const personaMemberReference=(raw,camp,canonical)=>{
    const k=camp+'\0'+identityKey(raw),matches=collapsedPersonaName.get(k);
    return !!(matches && matches.has(canonical));
  };
  const nodes = new Map();
  for (const rec of records) {
    const fm = rec.fm || {};
    if (!isEntity(fm)) continue;
    const camp = campaignOf(fm);
    if (config.campaign && config.campaign !== 'all' && camp !== config.campaign) continue;
    if(canonicalOf(rec.path)!==rec.path){ diagnostics.entityNotes++; continue; }
    nodes.set(rec.path, {
      id: rec.path,
      name: string(fm.name) || oneLink(fm.title) || string(fm.charactername) || nameFromPath(rec.path),
      type: isParty(fm) ? 'party' : normalizeEntityType(fm.type), campaign: camp,
      image: string(fm.primary_image) || string(fm.portrait) || string(fm.image) || string(rec.bodyImage),
      aliases: toList(fm.aliases).filter(x => typeof x === 'string'),
      personaNotes: identities.personaNotes.get(rec.path)||[],
    });
    diagnostics.entityNotes++;
  }
  // A party dashboard is an explicit membership source, not a social inference.
  // Resolve the roster before handling PC affiliations so that inconsistent
  // declarations can be reported without inventing membership or duplicating edges.
  const partyRosters=new Map();
  const noteProblem=(reason,partyId,memberName,memberId='')=>{
    if(diagnostics.partyProblems.length<50)diagnostics.partyProblems.push({reason,partyId,memberName,memberId});
  };
  for(const rec of records){
    if(!isParty(rec.fm)||!nodes.has(rec.path))continue;
    const camp=campaignOf(rec.fm);
    const members=new Set();
    diagnostics.partyNotes++;
    for(const ref of toList(rec.fm.related_pcs)){
      if(!usable(ref))continue;
      diagnostics.partyRosterEntries++;
      const name=oneLink(ref),path=canonicalOf(resolve(name,rec.path,camp));
      if(!path||!nodes.has(path)||nodes.get(path).type!=='player'){
        diagnostics.partyUnresolved++;
        noteProblem('Roster member missing, ambiguous or not a PC',rec.path,string(ref));
        continue;
      }
      members.add(path);
    }
    partyRosters.set(rec.path,members);
  }
  const collected = [];
  const documentedMentions = [];
  let index = 0;
  const add = (originalSrc, targetRaw, kind, attrs = {}) => {
    const src = canonicalOf(originalSrc);
    const srcNode = nodes.get(src);
    if (!srcNode || !usable(targetRaw)) return false;
    const rawTargetPath = nodes.has(targetRaw) ? targetRaw : resolve(oneLink(targetRaw), originalSrc, srcNode.campaign);
    const target = canonicalOf(rawTargetPath);
    if (!target || !nodes.has(target) || nodes.get(target).campaign!==srcNode.campaign) { diagnostics.unresolved++; return false; }
    if (src === target) { diagnostics.personaSelfLinksRemoved++; return false; }
    const sourceStatus=string(attrs.status);
    if(sourceStatus && statusKind(sourceStatus)!=='unknown' && canonicalStatus(sourceStatus)!==sourceStatus){
      diagnostics.statusVariantsNormalized++;
      if(diagnostics.statusVariantExamples.length<50)diagnostics.statusVariantExamples.push({
        sourceNote:attrs.recordPath||originalSrc,sourceStatus,
        displayedStatus:canonicalStatus(sourceStatus),field:attrs.field||'',
      });
    }
    collected.push({
      source: src, target, type: kind || 'unknown',
      // Normalize only the display value; preserve the original status in
      // rawStatus and the original reviewed record in the source Tracking note.
      status: canonicalStatus(attrs.status), rawStatus:string(attrs.status),
      duplicateOf:string(attrs.duplicateOf), supplemental:[],
      description: flatDescription(attrs.description),
      notes: flatDescription(attrs.notes), evidence: flatDescription(attrs.evidence),
      // Preserve the original relationship-table interactions as separate
      // entries for the expanded infobox, rather than joining them into a
      // lossy line. The list order is source order, NOT assumed chronology.
      interactions: toList(attrs.interactions).filter(x=>typeof x==='string'&&x.trim()).map(flatDescription),
      origin: attrs.origin || (originalSrc !== src ? 'persona' : 'entity'), date: attrs.date || '',
      review: string(attrs.review), recordId: string(attrs.recordId),
      recordPath: attrs.recordPath || originalSrc, transcriptRef: string(attrs.transcriptRef),
      kind: string(attrs.kind), title: string(attrs.title),
      field: attrs.field || '', order: index++,
      ...(attrs.editSource?{editSource:JSON.parse(JSON.stringify(attrs.editSource))}:{}),
      ...(attrs.membershipSource?{membershipSources:[attrs.membershipSource]}:{}),
    });
    return true;
  };

  // Roster membership is directional: PC -> party. The shared dashboard
  // related_pcs roster, rather than co-appearance or generic narrative prose,
  // is the authoritative declaration of this graph edge.
  if(!config.asOf || config.includeUndatedHistorical){
    for(const [partyId,members] of partyRosters){
      const party=nodes.get(partyId);
      for(const memberId of members){
        if(add(memberId,partyId,'member',{origin:'party_roster',description:'Listed on the party roster',field:'related_pcs',recordPath:partyId}))
          diagnostics.partyMembersAdded++;
      }
      // Fellow-PC edges can be shown on demand. They signify shared party
      // membership only: they are NOT a declaration of friendship or alliance.
      if(config.partyPeers){
        const sorted=[...members].sort();
        for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++){
          if(add(sorted[i],sorted[j],'party_peer',{origin:'party_roster',description:`Both are listed in ${party.name}'s party roster; personal relationship unspecified`,field:'related_pcs',recordPath:partyId}))
            diagnostics.partyPeersAdded++;
        }
      }
    }
  }

  // Some NPC event records explicitly describe that NPC dealing with "the
  // party" and list participating PCs. Connect that NPC to the party hub as
  // a DOCUMENTED ENCOUNTER, never an alliance or personal friendship. Only
  // direct-action summaries qualify; co-appearance alone does not.
  if (!config.asOf || config.includeUndatedHistorical) {
    for (const rec of records) {
      const npc=nodes.get(canonicalOf(rec.path));
      if(!npc || npc.id!==rec.path || npc.type!=='npc')continue;
      const events=rec.fm?.npc_events;
      if(!events || typeof events!=='object' || Array.isArray(events))continue;
      for (const [partyId,members] of partyRosters) {
        if(nodes.get(partyId)?.campaign!==npc.campaign || members.size<2)continue;
        let supportingEvent=null;
        for (const [eventName,event] of Object.entries(events)) {
          if(!event || typeof event!=='object'||Array.isArray(event)||hiddenRecord(event))continue;
          if(!directPartyEncounter(event.summary,npc.name))continue;
          const characters=new Set(toList(event.characters)
            .map(raw=>canonicalOf(resolve(oneLink(raw),rec.path,npc.campaign))).filter(Boolean));
          if(!characters.has(npc.id))continue;
          const present=[...members].filter(member=>characters.has(member));
          if(present.length<2)continue;
          supportingEvent={eventName,summary:event.summary};break;
        }
        if(supportingEvent && add(npc.id,partyId,'party_contact',{
          origin:'entity_event',field:'npc_events',recordPath:rec.path,
          description:`Direct party encounter documented in ${supportingEvent.eventName}`,
          notes:flatDescription(supportingEvent.summary),
        }))diagnostics.partyContactsAdded++;
      }
    }
  }

  // Compare each PC's affiliation to explicit party rosters. Missing reciprocal
  // claims are informational only; never silently reconcile or create an edge.
  for(const rec of records){
    const pc=nodes.get(canonicalOf(rec.path));
    if(!pc||pc.id!==rec.path||pc.type!=='player')continue;
    const claimed=new Set(toList(rec.fm.affiliations).map(x=>canonicalOf(resolve(oneLink(x),rec.path,pc.campaign))).filter(x=>partyRosters.has(x)));
    for(const [partyId,members] of partyRosters){
      if(nodes.get(partyId)?.campaign!==pc.campaign)continue;
      const listed=members.has(pc.id),affiliated=claimed.has(partyId);
      if(listed!==affiliated){
        diagnostics.partyRosterDisagreements++;
        noteProblem(listed?'Roster membership missing from PC affiliations':'PC affiliation not listed in party roster',partyId,pc.name,pc.id);
      }
    }
  }

  for (const rec of records) {
    const fm = rec.fm || {};
    const camp = campaignOf(fm);
    if (config.campaign && config.campaign !== 'all' && camp !== config.campaign) {
      diagnostics.skippedCampaign++; continue;
    }
    if (nodes.has(canonicalOf(rec.path))) {
      if (config.asOf && !config.includeUndatedHistorical) continue;
      // Strong, explicitly typed NPC relationships.
      if (fm.npc_relationships && typeof fm.npc_relationships === 'object' && !Array.isArray(fm.npc_relationships)) {
        for (const [target, info] of Object.entries(fm.npc_relationships)) {
          const obj = info && typeof info === 'object' ? info : { relationship: info };
          if(hiddenRecord(obj))continue;
          const status = string(obj.status);
          const mention=isMentionOnly({relationship:obj.relationship,notes:obj.notes});
          if(mention && !config.contextLinks)continue;
          add(rec.path, target, mention?'reference':statusKind(status), {
            status:mention?'':status, description: obj.relationship, notes: obj.notes,
            evidence: toList(obj.interactions).filter(x => typeof x === 'string').join(' • '),
            interactions: obj.interactions,
            field: 'npc_relationships',
            ...(!mention&&policy.isPublicRecord(info)?{editSource:{path:rec.path,collection:'npc_relationships',key:target,expected:info}}:{}),
          });
        }
      }
      for (const info of toList(fm.faction_relationships)) {
        if (!info || typeof info !== 'object' || Array.isArray(info) || hiddenRecord(info)) continue;
        const status = string(info.status);
        add(rec.path, info.target, statusKind(status), {
          status, description: info.nature || info.relationship,
          notes: info.notes, interactions: info.interactions, field: 'faction_relationships',
          editSource:{path:rec.path,collection:'faction_relationships',key:info.target,expected:info},
        });
      }
      // The note's source identity matters. Canonical entity notes can assert
      // memberships; a persona's affiliations/rosters cannot, because those
      // may reflect a claimed role or impersonation, not true membership.
      // Explicit npc_relationships and faction_relationships above are still
      // retained and attributed to their original persona note.
      const personaNote=canonicalOf(rec.path)!==rec.path;
      if(personaNote){
        for(const field of ['affiliations','known_members'])
          for(const raw of toList(fm[field]))
            if(usable(raw))suppressPersonaMembership(rec,field,raw,canonicalOf(rec.path));
      }else{
        for (const member of !isParty(fm)?toList(fm.known_members):[]) {
          const memberPath = canonicalOf(resolve(oneLink(member), rec.path, camp));
          if (memberPath && nodes.has(memberPath) && memberPath !== rec.path) {
            // A faction naming someone's separate persona as a member doesn't
            // establish that the real person holds that affiliation. Retain
            // it as a diagnostic instead of silently collapsing the assertion.
            if(personaMemberReference(member,camp,memberPath)){
              suppressPersonaMembership(rec,'known_members',member,memberPath);
              continue;
            }
            add(memberPath,canonicalOf(rec.path),'member',{description:'Listed member',field:'known_members',recordPath:rec.path,...(nodes.get(rec.path)?.type==='faction'&&typeof member==='string'?{membershipSource:{path:rec.path,collection:'known_members',raw:member}}:{})});
          } else if (usable(member)) diagnostics.unresolved++;
        }
        for (const faction of toList(fm.affiliations)) {
          // The party roster is authoritative. PC affiliations only corroborate.
          const affiliationPath=canonicalOf(resolve(oneLink(faction),rec.path,camp));
          if(affiliationPath&&partyRosters.has(affiliationPath))continue;
          add(rec.path,faction,'member',{description:'Affiliation',field:'affiliations',recordPath:rec.path,...(nodes.get(affiliationPath)?.type==='faction'&&typeof faction==='string'?{membershipSource:{path:rec.path,collection:'affiliations',raw:faction}}:{})});
        }
      }
      // A persona's free-form ally/enemy lists are likewise assertions under
      // that persona, not verified social relationships of the real person.
      // Keep typed relationship-table entries with their original provenance.
      if(!personaNote)for (const [field,kind] of Object.entries(LIST_FIELDS)) {
        for (const target of toList(fm[field])) {
          add(rec.path,target,kind,{description:field.replace(/_/g,' '),field,recordPath:rec.path});
        }
      }
      if (config.contextLinks) {
        for (const field of CONTEXT_FIELDS) {
          if(isParty(fm)&&field==='related_pcs')continue; // already explicit roster membership
          for (const target of toList(fm[field])) {
            add(rec.path, target, 'reference', { field, description: 'Cross-referenced in note; relationship unspecified' });
          }
        }
      }
    } else if (String(fm.type).toLowerCase() === 'sessiontracking') {
      diagnostics.trackingNotes++;
      if (rec.trackingLoadSource === 'vault') diagnostics.rawTrackingReads++;
      if (rec.trackingLoadError) diagnostics.rawTrackingErrors++;
      const sessionDate = date(fm.session_date);
      for (const section of ['npc_relationships', 'faction_relationships', 'entity_details']) {
        for (const entry of toList(fm[section])) {
          // Only explicit relationship rows are social edges. Other entity
          // details (state, involvement, location, objective) are NOT bonds.
          if(section==='entity_details' && string(entry?.section).toLowerCase()!=='relationship')continue;
          if(section==='entity_details')diagnostics.trackingEntityDetails++;
          // Legacy snapshots placed in a dated Session Tracking file have no
          // established occurrence date and must not be backdated. They
          // remain available from their entity YAML in the current view.
          if(policy.isUndatedScope(entry)){
            diagnostics.trackingEntityDetailsUndated++;continue;
          }
          if (!entry || typeof entry !== 'object' || Array.isArray(entry) || hiddenRecord(entry)) continue;
          diagnostics.trackingEntries++;
          if (!sessionDate || (entry.session_date && date(entry.session_date)!==sessionDate) || (config.asOf && sessionDate > config.asOf)) {
            diagnostics.trackingSkippedDate++; continue;
          }
          diagnostics.trackingDated++;
          diagnostics.trackingAccepted++;
          const source = oneLink(section==='entity_details'?entry.entity:(entry.npc || entry.faction || entry.character || entry.pc || entry.entity));
          const target = [entry.target,entry.related_entity,entry.participant,entry.related_npc,entry.related_faction,entry.other_npc,entry.related_pc,entry.other_character,...(entry.npc||entry.faction||entry.entity?[entry.pc,entry.character]:[])].map(oneLink).find(Boolean)||'';
          if (!source || !target) {
            if (section==='entity_details' || relationshipIntent(entry)) {
              diagnostics.incompleteTracking++;
              rememberDiagnostic(diagnostics, 'Incomplete typed relationship', rec, entry, source, target);
            } else {
              diagnostics.nonRelationalActivity++;
            }
            continue;
          }
          let sourcePath = canonicalOf(resolve(source, rec.path, camp));
          // Provenance often carries a canonical entity-note path. This is
          // safe as a secondary source locator ONLY when the explicitly named
          // participant matches the canonical note name or one of its aliases.
          // Never substitute source_entity_note blindly: that field is evidence
          // provenance, and in general is not itself a statement of relationship.
          if (!sourcePath || !nodes.has(sourcePath)) {
            const sourceHint = oneLink(entry.source_entity_note);
            const hintedPath = canonicalOf(sourceHint ? resolve(sourceHint, rec.path, camp) : '');
            if (hintedPath && nodes.has(hintedPath) && identityMatches(source, nodes.get(hintedPath))) {
              sourcePath = hintedPath;
              diagnostics.trackingRecoveredSource++;
            }
          }
          if (!sourcePath || !nodes.has(sourcePath)) {
            diagnostics.unresolved++; diagnostics.trackingMissingSource++;
            const explanation = typeof resolve.explain === 'function'
              ? resolve.explain(source, rec.path, camp) : '';
            rememberDiagnostic(diagnostics, 'Source not found or ambiguous', rec, entry, source, target, explanation);
            continue;
          }
          const status = [entry.relationship_status,entry.current_relationship_status].map(string).find(usable)||'';
          const mention=isMentionOnly(entry);
          if(mention){
            const t=canonicalOf(resolve(target,rec.path,camp));
            if(t && nodes.has(t))documentedMentions.push({source:sourcePath,target:t,date:sessionDate});
          }
          if(mention && !config.contextLinks){diagnostics.trackingMentionOnly++;continue;}
          const kind = mention?'reference':statusKind(status);
          if(mention)diagnostics.trackingMentionOnly++;
          if (add(sourcePath, target, kind, {
            origin: 'tracking', date: sessionDate, status,
            description: entry.relationship_description || entry.relationship || entry.nature || entry.text || entry.title,
            notes: entry.notes || entry.current_state,
            evidence: section==='entity_details' ? string(entry.text) : toList(entry.interactions).filter(x => typeof x === 'string').join(' • '),
            interactions: entry.interactions || entry.interaction,
            review: entry.review_status, recordId: entry.id,
            duplicateOf:entry.relationship_duplicate_of,
            recordPath: rec.path, transcriptRef: entry.transcript_reference,
            kind: entry.kind, title: entry.title, field: section,
            ...(!mention&&policy.hasStableId(entry)?{editSource:{path:rec.path,collection:section,id:entry.id,date:sessionDate,expected:entry}}:{}),
          })) {
            diagnostics.trackingAdded++;
            if (section==='entity_details')diagnostics.trackingEntityDetailsAdded++;
            if (kind === 'unknown') diagnostics.unclassifiedTracking++;
          }
          else {
            diagnostics.trackingMissingTarget++;
            const explanation = typeof resolve.explain === 'function'
              ? resolve.explain(target, rec.path, camp) : '';
            rememberDiagnostic(diagnostics, 'Target not found or ambiguous', rec, entry, source, target, explanation);
          }
        }
      }
    }
  }

  // Discard duplicates; accepted dated Tracking records are a higher-priority
  // account of the relationship than undated summary status for the same pair.
  const dedup = new Map();
  const pair = edge => [edge.source, edge.target].join('\0');
  for (const edge of collected) {
    const anonymous=edge.origin==='tracking'&&!edge.recordId?JSON.stringify([edge.recordPath,edge.field,edge.source,edge.target,edge.rawStatus,edge.description,edge.notes,edge.evidence,edge.interactions,edge.transcriptRef,edge.kind,edge.title,edge.duplicateOf]):'';
    const key = [pair(edge), edge.type === 'member' ? 'member' : edge.type === 'reference' ? 'reference' : edge.origin === 'tracking' ? 'tracked' : 'static', edge.origin === 'tracking' ? edge.date : edge.type, edge.type === 'party_peer' ? edge.recordPath : edge.recordId || anonymous].join('\0');
    if (dedup.has(key)) { const prior=dedup.get(key); if(edge.membershipSources?.length)prior.membershipSources=[...(prior.membershipSources||[]),...edge.membershipSources].filter((v,i,all)=>all.findIndex(x=>JSON.stringify(x)===JSON.stringify(v))===i); diagnostics.duplicates++; continue; }
    dedup.set(key, edge);
  }
  const unique = [...dedup.values()];
  const latestTracking = new Map(), trackingHistory = new Map();
  const pairDate = edge => pair(edge)+'\0'+edge.date;
  const datedGroups=new Map();
  for(const edge of unique){
    if(edge.origin!=='tracking'||edge.type==='reference')continue;
    const key=pairDate(edge);
    if(!datedGroups.has(key))datedGroups.set(key,[]);
    datedGroups.get(key).push(edge);
  }
  const evidenceScore=e => (e.interactions.length?4:0)+(e.description?2:0)+
    (e.transcriptRef?1:0)+(['npc_relationships','faction_relationships'].includes(e.field)?1:0);
  // Select one relationship status for each pair and session. Explicit
  // relationship_duplicate_of fields identify the canonical *relationship*
  // record; they must never replace its classification with the outcome of a
  // political proposal, interrogation, etc. Keep supplementary evidence.
  for(const group of datedGroups.values()){
    const ids=new Map(group.filter(e=>e.recordId).map(e=>[e.recordId,e]));
    const canonicalIds=new Set();
    for(const e of group){
      if(!e.duplicateOf)continue;
      if(ids.has(e.duplicateOf)){
        canonicalIds.add(e.duplicateOf);
        diagnostics.trackingDuplicateReferencesResolved++;
      }else{
        diagnostics.trackingBrokenDuplicateReferences++;
      }
    }
    const ranked=e=>(e.type!=='unknown'?2000:0)+
      (canonicalIds.has(e.recordId)?1000:0)+evidenceScore(e);
    const sorted=[...group].sort((a,b)=>ranked(b)-ranked(a)||a.order-b.order);
    const selected=sorted[0];
    if(!selected)continue;
    // No evidence is discarded, including unresolved outcome records.
    // Supplementary entries retain their own review/source/evidence metadata.
    const seenInteractions=new Set(selected.interactions);
    for(const entry of group){
      if(entry===selected)continue;
      const candidate={recordId:entry.recordId,recordPath:entry.recordPath,origin:entry.origin,
        field:entry.field,source:entry.source,target:entry.target,date:entry.date,description:entry.description,notes:entry.notes,
        interactions:[...entry.interactions],evidence:entry.evidence,
        transcriptRef:entry.transcriptRef,review:entry.review,
        kind:entry.kind,title:entry.title,
        rawStatus:entry.rawStatus,duplicateOf:entry.duplicateOf,
        outcomeStatus:outcomeOnlyStatus(entry.rawStatus)?entry.rawStatus:'',
        status:entry.status};
      selected.supplemental.push(candidate);
      for(const interaction of entry.interactions){
        if(!seenInteractions.has(interaction)){
          selected.interactions.push(interaction);seenInteractions.add(interaction);
        }
      }
      if(entry.type!=='unknown'&&selected.type!=='unknown'&&entry.type!==selected.type){
        diagnostics.trackingSameDayStatusConflicts++;
      }
    }
    const key=pair(selected);
    if(!trackingHistory.has(key))trackingHistory.set(key,[]);trackingHistory.get(key).push(selected);
    const previous=latestTracking.get(key);
    if(!previous||selected.date>previous.date)latestTracking.set(key,selected);
  }
  const latestMention=new Map();
  for(const m of documentedMentions){
    const p=pair(m),prev=latestMention.get(p);
    if(!prev||m.date>prev)latestMention.set(p,m.date);
  }
  const edges = unique.filter(edge => {
    const p=pair(edge),tracked = latestTracking.get(p);
    if (edge.origin === 'tracking') return edge.type==='reference'||tracked === edge;
    // A reviewed "mention, no direct relationship" can overrule an undated
    // Neutral/Unclassified static summary of that SAME pair. Do not turn a
    // confirmed lack of contact into a social edge. A later positive dated
    // relationship, if any, still takes priority.
    const mentionDate=latestMention.get(p);
    if(mentionDate && edge.field==='npc_relationships' &&
      (edge.type==='neutral'||edge.type==='unknown') &&
      (!tracked||tracked.date<=mentionDate))return false;
    // Date-specific tracking takes precedence over NPC/faction static status;
    // retain independently evidenced membership and explicit list entries.
    if (tracked && ['npc_relationships', 'faction_relationships'].includes(edge.field)) return false;
    return true;
  });
  // Older states are not current supplementary evidence and never affect edges.
  for(const edge of latestTracking.values())edge.historical=(trackingHistory.get(pair(edge))||[]).filter(e=>e.date<edge.date).sort((a,b)=>b.date.localeCompare(a.date));
  diagnostics.identityMerges = identities.collapsed;
  diagnostics.identityConflictsDetails = identities.conflicts;
  return { nodes: [...nodes.values()], edges, diagnostics,
    availableDates: [...new Set(collected.filter(e => e.origin === 'tracking').map(e => e.date))].sort() };
}

function extractFirstPortrait(markdown) {
  const match = String(markdown || '').slice(0, 5000).match(/!\[\[([^\]|]+\.(?:webp|png|jpe?g|gif))(?:\|[^\]]*)?\]\]/i);
  return match ? `[[${match[1]}]]` : '';
}

module.exports = { buildRelations, linkRefs, oneLink, statusKind, isEntity, isParty, isMentionOnly, directPartyEncounter,
  normalizeEntityType, campaignOf, date, extractFirstPortrait, relationshipIntent, RELATION_TYPES, canonicalStatus };

