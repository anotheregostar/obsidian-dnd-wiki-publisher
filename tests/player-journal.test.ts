import test from 'node:test';
import assert from 'node:assert/strict';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import type {Metadata} from '../src/core/model.js';
const base='1-Campaigns/Test/',date='2026-01-02',day=base+'1 - Session Summaries/'+date+'/',actor=base+'2 - The Party/Hero.md',other=base+'2 - The Party/Other.md',journal=day+'Player Summaries/Hero Summary - Test '+date+'.md',tracking=day+'Test '+date+' Session Tracking.md';
const fm=(data:Metadata,body='')=>'---\n'+stringify({campaign:'Test',...data})+'---\n'+body;
const body='## Journal\n\nAuthored account untouched. %% COMMENT_SENTINEL %%\n\n'+['changes','moments','quotes','next'].map(s=>'## '+s+'\n'+String.fromCharCode(96).repeat(3)+'session-player-detail\nsection: '+s+'\ncollapsed: true\n'+String.fromCharCode(96).repeat(3)).join('\n\n');
const fields={type:'playersummary',template:'playersummarytemplate',character:'[[Hero]]',session_date:date,session_tracking_note:'[['+tracking.replace(/\.md$/,'')+']]'};
const data:Record<string,string>={
 [actor]:fm({type:'player'}),[other]:fm({type:'player'}),
 [journal]:fm(fields,body),
 [tracking]:fm({type:'sessiontracking',session_date:date,player_spotlights:[
 {character:'[[Hero]]',source_player_summary:'[['+journal.replace(/\.md$/,'')+']]',interesting_moments:['Exact moment',{text:'Hidden nested moment',dm_only:true}],quotes:[{text:'Exact quote',context:'Exact context'},{text:'Other speaker sentinel',speaker:'[[Other]]'},{text:'Hidden quote sentinel',visibility:'private'}],next_steps:['Exact next step']},
 {character:'[[Other]]',interesting_moments:['OTHER_SPOTLIGHT_SENTINEL'],quotes:[{text:'OTHER_QUOTE_SENTINEL'}]}],
 character_arcs:[{character:'[[Hero]]',title:'Arc',change:'advanced',development:'Exact arc',evidence:[{text:'Exact evidence'},{text:'Hidden evidence',private:true}]},{character:'[[Hero]]',change:'advanced',development:'WRONG_DATE_SENTINEL',session_date:'2026-01-03'},{character:'[[Hero]]',record_scope:'current_status_snapshot',change:'advanced',development:'SNAPSHOT_SENTINEL'},{character:'[[Other]]',change:'advanced',development:'OTHER_ARC_SENTINEL'}],
 highlights:[{title:'Attendance only',participants:['[[Hero]]'],summary:'ATTENDANCE_SENTINEL'},{title:'Speaker',quote_speaker:'[[Hero]]',quote:'Exact spotlight quote',summary:'NOT_HERO_ACTION'}]})
};
const vault=(files:Record<string,string>)=>({list:async()=>Object.keys(files),read:async(p:string)=>Buffer.from(files[p])});
const options={audience:'dm' as const,notes:[],campaigns:['Test'],campaignPreview:true};
test('player journal retains body and selects only same actor/date records, exact moments and quotes',async()=>{
 const r=await build(vault(data),options);
 const html=r.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html;
 for(const s of ['Authored account untouched','Exact arc','Exact evidence','Exact moment','Exact quote','Exact context','Exact next step','Exact spotlight quote'])assert.match(html,new RegExp(s));
 assert.doesNotMatch(html,/COMMENT_SENTINEL|OTHER_|WRONG_DATE|SNAPSHOT_SENTINEL|ATTENDANCE_SENTINEL|NOT_HERO_ACTION|Hidden nested moment|Hidden quote sentinel|Hidden evidence|Other speaker sentinel|session-player-detail/);
 assert.match(html,/<details class="session-native-row session-native-journal-card">/);assert.match(html,/January 2, 2026/);
});
test('journal does not select another note owner or ambiguous spotlight; authored prose stays readable',async()=>{
 const r=await build(vault({...data,[journal]:fm({...fields,session_tracking_note:'[[Other Tracking]]'},body)}),options);
 const html=r.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html;
 assert.match(html,/Authored account untouched/);assert.match(html,/does not match this session/);assert.doesNotMatch(html,/Exact arc|Exact moment|Exact quote|Exact next step/);
 const dup=await build(vault({...data,[tracking]:fm({type:'sessiontracking',session_date:date,player_spotlights:[{character:'[[Hero]]',quotes:[{text:'DUPLICATE_ONE'}]},{character:'[[Hero]]',quotes:[{text:'DUPLICATE_TWO'}]}]})}),options);
 const h=dup.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html;
 assert.doesNotMatch(h,/DUPLICATE_ONE|DUPLICATE_TWO/);assert.match(h,/No matching recorded character spotlight/);
});
test('private journal renderer cannot be exported to players even with explicit page approval',async()=>{
 const files={...data,[journal]:fm({...fields,wiki:{visibility:'players',player:{title:'Journal',slug:'journal',fields:['character','session_date','campaign'],body:true}}},body)};
 await assert.rejects(build(vault(files),{audience:'players',notes:[journal]}),/CORE_PLAYER_REVIEW_REQUIRED/);
});
test('canonical journal with the known legacy Tracking template label renders only its recognized body',async()=>{
 const r=await build(vault({...data,[journal]:fm({...fields,template:'sessiontrackingtemplate'},body)}),options);
 assert.match(r.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html,/Exact moment/);
 assert.ok(r.diagnostics.some(d=>d.code==='CORE_JOURNAL_LEGACY_TEMPLATE_LABEL'));
 const bad=await build(vault({...data,[journal]:fm({...fields,template:'sessiontrackingtemplate'},'Not a canonical journal body')}),options);
 assert.match(bad.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html,/UNKNOWN_PLAYER_JOURNAL_TEMPLATE/);
});
test('hidden character identity prevents Tracking projection' ,async()=>{
 const r=await build(vault({...data,[actor]:fm({type:'player',wiki:{visibility:'hidden'}})}),options);
 const html=r.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html;
 assert.match(html,/Character identity unavailable/);assert.doesNotMatch(html,/Exact arc|Exact moment|Exact quote/);
});

test('native journal cards show authored moment summaries and bounded expansion without dropping any distinct account',async()=>{
 const extra={type:'sessiontracking',session_date:date,player_spotlights:[
  {id:'spot',character:'[[Hero]]',source_player_summary:'[['+journal.replace(/\.md$/,'')+']]',interesting_moments:Array.from({length:6},(_,i)=>'Recorded moment '+i),quotes:[{text:'Recorded quote',context:'Exact context'},{text:'PRIVATE_QUOTE',private:true}],next_steps:['Recorded next step']}],
  character_arcs:[{id:'arc',character:'[[Hero]]',title:'Development title',change:'advanced',development:'Development preview',evidence:[{text:'Recorded evidence'}]},{id:'dup',character:'[[Hero]]',title:'DUPLICATE_ONE',development:'Duplicate'},{id:'dup',character:'[[Hero]]',title:'DUPLICATE_TWO',development:'Duplicate'}],
  highlights:[{id:'attendance',title:'Attendance',summary:'ATTENDANCE_ONLY',participants:['[[Hero]]']},{id:'quote',title:'Quote',quote_speaker:'[[Hero]]',quote:'Hero quote',summary:'UNATTRIBUTED_ACTION'}]};
 const r=await build(vault({...data,[tracking]:fm(extra)}),options),h=r.renderedPages.find(p=>p.title==='Hero Summary - Test '+date)!.html;
 for(let i=0;i<6;i++)assert.match(h,new RegExp('Recorded moment '+i));
 assert.match(h,/data-session-more="4"/);assert.match(h,/aria-expanded="false"/);
 assert.match(h,/Development preview/);assert.match(h,/Recorded quotes \(1\)/);
 assert.doesNotMatch(h,/ATTENDANCE_ONLY|UNATTRIBUTED_ACTION|PRIVATE_QUOTE|DUPLICATE_ONE|DUPLICATE_TWO/);
 assert.ok(r.files.has('session-native.js'));
});
