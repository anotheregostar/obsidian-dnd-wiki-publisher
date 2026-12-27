import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {build} from '../src/core/build.js';
import {stageQuartz} from '../src/adapters/quartz-stage.js';
import type {Metadata} from '../src/core/model.js';
const campaign='Test',date='2026-01-02',base='1-Campaigns/Test/1 - Session Summaries/'+date+'/',dm=base+'DM Summary Notes/Test '+date+' DM Summary.md',receiver=base+'Test '+date+' Session Summary.md',owner=base+'Test '+date+' Session Tracking.md',wrong='1-Campaigns/Test/1 - Session Summaries/2026-01-03/Test 2026-01-03 Session Tracking.md';
const fence=String.fromCharCode(96).repeat(3);
const report=(s:string)=>'> '+fence+'session-report\n> section: '+s+'\n> '+fence+'\n';
const embed=(s:string)=>'> '+fence+'session-embed\n> view: '+s+'\n'+(s==='continuity'?'> handoff: false\n':'')+'> collapsed: true\n> '+fence+'\n';
const body='> [!warning] Historical account needs review\n> WARNING_MARKER\n\n## Opening Situation\n\n> [!summary]+ Resume Here\n> OPENING_MARKER\n\n## Priority DM Preparation\n\n- PREP_MARKER\n\n## Session Developments\n> [!note]- Dated session developments\n'+report('key_events')+embed('quests')+embed('decisions')+embed('continuity')+'\n## World and Entity Activity\n> [!note]- Relevant entity and world records\n'+embed('npcs')+report('faction_movements')+embed('mysteries')+embed('arcs')+embed('items')+report('world_changes')+report('locations')+'\n## Next Session Handoff\n'+embed('handoff')+'\n## DM-Only Notes\n\n> [!example]- Private preparation\n> PRIVATE_DM_SENTINEL\n> ## Retained original\n> Historical account.\n';
const fm=(d:Metadata,b='')=>'---\n'+stringify({campaign,session_date:date,...d})+'---\n'+b;
const metadata={type:'dmsummary',template:['dmsummarytemplate'],session_tracking_note:'[['+owner.replace(/\.md$/,'')+']]',session_title:'Test session',wiki:{visibility:'players',player:{title:'DM_PRIVATE_TITLE',slug:'private-dm',fields:['session_title'],body:true,assets:[]}}};
const data:Metadata={type:'sessiontracking',timeline_beats:[{id:'scene',title:'Exact scene',summary:'SCENE_MARKER',location:'[[Visited Place]]',participants:['Hero']},{id:'scene2',title:'Independent scene',summary:'INDEPENDENT_MARKER'},{id:'hidden',title:'HIDDEN_TRACKING',private:true},{id:'snapshot',title:'SNAPSHOT_SENTINEL',record_scope:'current_status_snapshot'},{id:'dup',title:'DUPLICATE_A'},{id:'dup',title:'DUPLICATE_B'}],quest_progress:[{id:'q',quest:'Quest',update:'QUEST_MARKER',beat_ids:['scene']}],decisions:[{id:'d',title:'Decision',decision:'DECISION_MARKER',immediate_outcome:'Outcome'}],continuity_threads:[{id:'thread',title:'Thread',development:'THREAD_MARKER',next_step:'Action',status:'open'}],tracking_handoff:[{id:'h',thread_id:'thread',summary:'HANDOFF_MARKER',status:'open'},{id:'closed',summary:'CLOSED_HANDOFF',status:'closed'}],npc_relationships:[{id:'old',npc:'NPC',target:'Hero',interaction:'RELATIONSHIP_MARKER',relationship_status:'Neutral',relationship_duplicate_of:'new'}],entity_details:[{id:'new',entity:'NPC',participant:'Hero',section:'relationship',relationship_description:'RELATIONSHIP_MARKER',relationship_status:'Neutral'},{id:'reverse',entity:'Hero',participant:'NPC',section:'relationship',interaction:'REVERSE_MARKER'},{id:'orphan',entity:'NPC',participant:'Other',section:'relationship',interaction:'ORPHAN_MARKER',relationship_duplicate_of:'missing'}],entity_activity:[{id:'e',entity:'Event',activity_kind:'Event',summary:'EVENT_MARKER',beat_id:'scene'},{id:'f',entity:'Faction',activity_kind:'Faction activity',summary:'FACTION_MARKER'},{id:'w',entity:'World',activity_kind:'World change',summary:'WORLD_MARKER'}],session_entity_mentions:[{id:'mention',entity:'[[Mentioned Place]]',category:'location',role:'MENTION_MARKER',appearance:'mentioned'}],session_location_descriptions:[{id:'location',location:'[[Visited Place]]',description:'LOCATION_MARKER'}],mystery_tracker:[{id:'m',title:'Mystery',question:'MYSTERY_MARKER',clues:[{text:'Clue'},{text:'PRIVATE_NESTED',private:true}]}],character_arcs:[{id:'a',character:'Hero',title:'Arc',development:'ARC_MARKER',evidence:[{text:'Evidence'}]}],inventory_log:[{id:'i',item:'40 platinum',action:'acquired',certainty:'confirmed',details:'ITEM_MARKER',session_summary:'ITEM_MARKER'}]};
const files:Record<string,string>={[dm]:fm(metadata,body),[owner]:fm(data),[receiver]:fm({type:'sessionsummary',wiki:{visibility:'players',player:{title:'Approved player summary',slug:'public-summary',fields:[],body:true}}},'Safe text. [[Test '+date+' DM Summary|PRIVATE_LINK_SENTINEL]] ![[Test '+date+' DM Summary]]'),[wrong]:fm({...data,session_date:'2026-01-03',timeline_beats:[{id:'wrong',title:'WRONG_DAY_MARKER'}]})};
function mem(overrides:Record<string,string>={}){const all={...files,...overrides},reads:string[]=[];return {reads,vault:{list:async()=>Object.keys(all),read:async(p:string)=>{reads.push(p);return Buffer.from(all[p]);}}};}
test('DM Summary renders all twelve ledgers, preserves authored preparation, and withholds hidden, stale and duplicate records',async()=>{
 const {vault}=mem(),r=await build(vault,{audience:'dm',notes:[],campaigns:['Test'],campaignPreview:true});
 assert.equal(r.preview?.rendered,2);const h=r.renderedPages.find(x=>x.title===('Test '+date+' DM Summary'))!.html;
 for(const x of ['DM Notes','WARNING_MARKER','OPENING_MARKER','PREP_MARKER','PRIVATE_DM_SENTINEL','SCENE_MARKER','INDEPENDENT_MARKER','QUEST_MARKER','DECISION_MARKER','THREAD_MARKER','HANDOFF_MARKER','RELATIONSHIP_MARKER','REVERSE_MARKER','ORPHAN_MARKER','EVENT_MARKER','FACTION_MARKER','WORLD_MARKER','MENTION_MARKER','LOCATION_MARKER','MYSTERY_MARKER','ARC_MARKER','ITEM_MARKER','40 platinum','Explicit scene locations','Mention / reference','Read','Related continuity thread'])if(x!=='Read')assert.ok(h.includes(x),x);
 assert.equal(h.match(/class="dm-ledger"/g)?.length,12);
 assert.doesNotMatch(h,/>Dated session developments<|>Relevant entity and world records</);
 assert.match(h,/>Resume Here</);
 assert.match(h,/>Preparation</);
 assert.match(h,/>Historical account needs review</);
 assert.equal(h.split('ITEM_MARKER').length,2);assert.equal(h.split('RELATIONSHIP_MARKER').length,2);
 assert.doesNotMatch(h,/dm-private-banner|dm-private-notes|DM-Only Notes|Private preparation|This page is never included in a player export/);
 assert.ok([...h.matchAll(/<details class="callout dm-callout" data-callout="[^"]+"([^>]*)>/g)].every(m=>/\bopen\b/.test(m[1])));
 assert.match(h,/dm-callout-icon/);
 assert.doesNotMatch(h,/HIDDEN_TRACKING|SNAPSHOT_SENTINEL|DUPLICATE_A|DUPLICATE_B|WRONG_DAY_MARKER|PRIVATE_NESTED|CLOSED_HANDOFF|session-report|session-embed|\[!warning\]/);
});
test('explicit player approval, links, transclusion and Quartz staging cannot include DM pages or read their sources',async()=>{
 const {vault,reads}=mem();const out=await build(vault,{audience:'players',notes:[],campaigns:['Test']});
 assert.equal(out.pages,1);assert.ok(!reads.includes(dm)&&!reads.includes(owner));
 for(const [p,b] of out.files)assert.doesNotMatch(p+Buffer.from(b).toString(),/PRIVATE_DM_SENTINEL|DM_PRIVATE_TITLE|PRIVATE_LINK_SENTINEL|private-dm|PREP_MARKER/);
 const explicit=mem();const result=await build(explicit.vault,{audience:'players',notes:[dm,receiver]});assert.equal(result.pages,1);assert.ok(!explicit.reads.includes(dm));
 const staged=await stageQuartz(vault,{audience:'players',notes:[],campaigns:['Test']});const all=[...staged.files].map(([p,v])=>p+Buffer.from(v).toString()).join('');assert.doesNotMatch(all,/PRIVATE_DM_SENTINEL|DM_PRIVATE_TITLE|PRIVATE_LINK_SENTINEL|private-dm|PREP_MARKER/);
});
test('wrong explicit Tracking source leaves authored DM prep intact and withholds all projection; unknown template fails closed',async()=>{
 const {vault}=mem({[dm]:fm({...metadata,session_tracking_note:'[['+wrong+']]'},body)});
 const out=await build(vault,{audience:'dm',notes:[dm]});const h=out.renderedPages[0].html;
 assert.match(h,/PREP_MARKER/);assert.match(h,/Tracking identity does not match/);assert.doesNotMatch(h,/SCENE_MARKER|WRONG_DAY_MARKER/);
 const bad=mem({[dm]:fm({...metadata,template:'unsupported'},body)});
 await assert.rejects(build(bad.vault,{audience:'dm',notes:[dm]}),/UNKNOWN_DM_SUMMARY_TEMPLATE/);
 const legacy=mem({[dm]:fm({...metadata,template:'sessiontrackingtemplate'},body)});
 assert.equal((await build(legacy.vault,{audience:'dm',notes:[dm]})).pages,1);
});

test('DM-only asset is rendered privately but excluded from player HTML and Quartz even with approval on the private note',async()=>{
 const asset='z-Assets/DM-only-art.png',png=await sharp({create:{width:8,height:8,channels:3,background:'#c05482'}}).png().toBuffer();
 const approval={path:asset,sha256:createHash('sha256').update(png).digest('hex')};
 const privateMetadata={...metadata,wiki:{visibility:'players',player:{title:'DM_PRIVATE_TITLE',slug:'private-dm',fields:[],body:true,assets:[approval]}}};
 const content={...files,[dm]:fm(privateMetadata,body+'\n![[DM-only-art.png]]')};
 const reads:string[]=[];
 const vault={list:async()=>[...Object.keys(content),asset],read:async(p:string)=>{reads.push(p);return p===asset?png:Buffer.from(content[p]);}};
 const privateBuild=await build(vault,{audience:'dm',notes:[dm]});assert.ok([...privateBuild.files.keys()].some(p=>p.startsWith('assets/')));assert.ok(reads.includes(asset));
 reads.length=0;
 const player=await build(vault,{audience:'players',notes:[],campaigns:['Test']});
 assert.ok(![...player.files.keys()].some(p=>p.startsWith('assets/')));assert.ok(!reads.includes(asset));
 const stage=await stageQuartz(vault,{audience:'players',notes:[],campaigns:['Test']});
 assert.ok(![...stage.files.keys()].some(p=>p.startsWith('assets/')));assert.ok(!reads.includes(dm));
});

test('only redundant renderer wrappers flatten; authored warning and non-renderer callouts remain',async()=>{
 const modern=body.replace('Dated session developments','Recorded developments (Session Tracking)').replace('> ```session-report\n> section: key_events','> An authored introduction.\n> ```session-report\n> section: key_events').replace('## Next Session Handoff\n','## Next Session Handoff\n> [!tip]- Outstanding handoffs (authoritative Tracking)\n').replace('## DM-Only Notes\n','## DM-Only Notes\n> [!note]- Relevant entity and world records\n> AUTHORED_CONTEXT_MARKER\n\n');
 const {vault}=mem({[dm]:fm(metadata,modern)});
 const r=await build(vault,{audience:'dm',notes:[dm]});
 const h=r.renderedPages[0].html;
 assert.equal(h.match(/class="dm-ledger"/g)?.length,12);
 assert.match(h,/An authored introduction/);
 assert.doesNotMatch(h,/>Recorded developments \(Session Tracking\)<|>Outstanding handoffs \(authoritative Tracking\)</);
 assert.equal(h.match(/>Relevant entity and world records</g)?.length,1);
 assert.match(h,/AUTHORED_CONTEXT_MARKER/);
});
