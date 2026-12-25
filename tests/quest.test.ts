import test from 'node:test';
import assert from 'node:assert/strict';
import { renderQuest, questMilestones, type QuestContext } from '../src/renderers/quest.js';
import { type ProjectedNote, type Metadata } from '../src/core/model.js';
import { project } from '../src/core/visibility.js';
import { structuralBody } from '../src/core/templates.js';
import { build } from '../src/core/build.js';
import { stringify } from 'yaml';
const embed='\x60\x60\x60meta-bind-embed\n[[Quest Body]]\n\x60\x60\x60';
const note=(data:Metadata={}):ProjectedNote=>({path:'1-Campaigns/Test/Quest.md',title:'Quest',slug:'quest',body:embed,assetApprovals:[],data:{type:'quest',template:'questtemplate',campaign:'Test',...data}});
const ctx=(notes:ProjectedNote[]=[]):QuestContext=>({notes,value:async v=>v==null?'':String(v),image:async()=>'',participant:async r=>r,resolveNote:r=>notes.find(n=>n.path===r),diagnostic:()=>{},dateLink:(n,label)=>'<a href="'+n.slug+'.html">'+label+'</a>'});
test('quest sections, details, task state, rewards and involvement columns follow source order',async()=>{
 const html=await renderQuest(note({objective_summary:'Deliver',status:'Active',quest_giver:'Scholar',reward_summary:'Ten coins',given_on:'2026-01-01',last_updated:'2026-01-02',
 summary_prose:['First paragraph','Second paragraph'],matters_because:'Preserve history',key_info:['Clue'],
 objectives:['- [ ] Deliver','- [x] Collect'],timeline:['2026-01-02: Delivered'],
 npc_activity:{'2026-01-02':{Scholar:'Accepted'}},rewards_promised:['Ten coins'],rewards_received:['Five coins']}),ctx());
 const headings=[...html.matchAll(/<h2>(.*?)<\/h2>/g)].map(m=>m[1]);
 assert.deepEqual(headings,['Quest Details','Summary','Key Information &amp; Discoveries','Objectives &amp; Progress','Timeline','NPC/PC Involvement','Rewards']);
 assert.match(html,/<th>Session Date<\/th><th>Chapter<\/th><th>NPC<\/th><th>Activity<\/th>/);
 assert.match(html,/- ☐ Deliver\n- ☑ Collect/);assert.match(html,/First paragraph\nSecond paragraph/);
 assert.match(html,/<strong>Promised:<\/strong> Ten coins/);assert.match(html,/<strong>Received:<\/strong> Five coins/);
 for(const label of ['Objective','Status','Quest Giver','Reward','First Assigned','Last Activity'])assert.ok(html.includes('<th scope="row">'+label+'</th>'));
});
test('quest milestones retain order, support actual hyphens, never assign positional dates',()=>{
 const diagnostics:string[]=[];
 assert.deepEqual(questMilestones(note({session_date:'2026-01-01',timeline:['2026-02-01: Later','2026-01-01 - Earlier','Undated']}),c=>diagnostics.push(c)),[
 {date:'2026-02-01',prose:'Later'},{date:'2026-01-01',prose:'Earlier'},{date:undefined,prose:'Undated'}]);
 assert.deepEqual(diagnostics,['QUEST_TIMELINE_HYPHEN','UNDATED_QUEST_MILESTONE']);
 assert.deepEqual(questMilestones(note({session_date:'2026-01-01'}),()=>{}),[]);
 assert.throws(()=>questMilestones(note({timeline:['2026-02-30: Invalid']}),()=>{}),/INVALID_QUEST_DATE/);
 assert.throws(()=>questMilestones(note({timeline:[{}]}),()=>{}),/INVALID_QUEST_TIMELINE/);
});
test('quest chapter precedence uses own single chapter then ordered permitted related sessions',async()=>{
 const session={...note({type:'sessionsummary',session_date:'2026-01-01',chapter:['Related chapter']}),path:'1-Campaigns/Test/Session.md',slug:'session'};
 const c=ctx([session]);
 const n=note({timeline:['2026-01-01: Milestone'],chapter:['Own chapter'],related_sessions:[session.path]});
 assert.match(await renderQuest(n,c),/<td>Own chapter<\/td>/);
 n.data.chapter=['First','Second'];
 assert.match(await renderQuest(n,c),/<td>Related chapter<\/td>/);
 assert.match(await renderQuest(n,ctx([])),/<td>First<\/td>/);
 session.data.campaign='Other';
 assert.doesNotMatch(await renderQuest(n,c),/Related chapter|href=/);
});
test('quest date links prefer long summary then session then running, require explicit campaign',async()=>{
 const n=note({timeline:['2026-01-01: Milestone']});
 const session={...note({type:'sessionsummary',session_date:'2026-01-01'}),path:'1-Campaigns/Test/Session.md',slug:'session'};
 const long={...session,data:{...session.data,type:'longsummary'},path:'1-Campaigns/Test/Long.md',slug:'long'};
 const running={...note(),path:'1-Campaigns/Test/Running Test Summaries.md',slug:'running'};
 for(const [notes,slug] of [[[session,long,running],'long'],[[session,running],'session'],[[running],'running']] as [ProjectedNote[],string][]){
  assert.match(await renderQuest(n,ctx(notes)),new RegExp('href="'+slug+'.html">January 1, 2026'));
 }
 n.data.campaign=undefined;assert.doesNotMatch(await renderQuest(n,ctx([session,long,running])),/href=/);
});
test('quest projection, comments and trailing embed whitespace cannot leak denied fields',async()=>{
 const raw=note({summary_prose:['Approved'],matters_because:'WHY_SENTINEL',rewards_promised:['REWARD_SENTINEL'],
 wiki:{visibility:'players',hidden_fields:['rewards_promised'],player:{title:'Public quest',slug:'public-quest',fields:['summary_prose','rewards_promised']}}});
 raw.body='%% COMMENT_SENTINEL %%\r\n'+embed.replace(/\n/g,'  \r\n')+'  ';
 const p=project(raw,'players',[])!;
 assert.equal(p.body,embed);assert.equal(structuralBody({...raw,body:embed+'\nEXTRA'}),undefined);
 assert.doesNotMatch(await renderQuest(p,ctx()),/SENTINEL/);
});
test('restricted quest participants are discarded before their activity or chapter is rendered',async()=>{
 const n=note({npc_activity:{'2026-01-01':{Hidden:'ACTIVITY_SENTINEL',Visible:'Approved'}}});
 const c=ctx();c.participant=async r=>r==='Hidden'?undefined:'Approved actor';
 c.value=async v=>{assert.doesNotMatch(String(v),/SENTINEL/);return String(v??'');};
 const html=await renderQuest(n,c);assert.match(html,/Approved actor/);assert.doesNotMatch(html,/Hidden|SENTINEL/);
});
test('quest malformed activity, dates and objectives fail explicitly',async()=>{
 for(const npc_activity of [[],{Actor:'flat'},{'2026-02-30':{Actor:'action'}},{'2026-01-01':'flat'}])
  await assert.rejects(renderQuest(note({npc_activity}),ctx()),/INVALID_QUEST/);
 await assert.rejects(renderQuest(note({objectives:[{}]}),ctx()),/INVALID_QUEST_OBJECTIVES/);
});
test('quest missing, changed, ambiguous and unknown templates fail closed; legacy prose is diagnosed',async()=>{
 const p='1-Campaigns/Test/Quest.md';
 const text=(template='questtemplate',body=embed)=>'---\n'+stringify({type:'quest',template})+'---\n'+body;
 const run=(entries:Record<string,string>)=>build({list:async()=>Object.keys(entries),read:async p=>Buffer.from(entries[p])},{audience:'dm',notes:[p]});
 await assert.rejects(run({[p]:text()}),/MISSING_QUEST_BODY/);
 await assert.rejects(run({[p]:text(),'Templates/Quest Body.md':'changed'}),/TEMPLATE_CHANGED/);
 await assert.rejects(run({[p]:text(),'A/Quest Body.md':'a','B/Quest Body.md':'b'}),/AMBIGUOUS_TEMPLATE/);
 await assert.rejects(run({[p]:text('other')}),/UNKNOWN_QUEST_TEMPLATE/);
 const legacy=await run({[p]:text('questtemplate','Legacy prose')});
 assert.ok(legacy.diagnostics.some(d=>d.code==='LEGACY_QUEST_BODY'));
 assert.match(legacy.renderedPages[0].html,/Legacy prose/);
});

