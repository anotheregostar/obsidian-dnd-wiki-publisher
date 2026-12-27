// Source-reviewed 100-question acceptance benchmark. Expected facts were transcribed
// from approved public wiki index/records, independently of the engine's outputs.
// Run: COMPANION_INDEX_DIR=formatted-index node companion/tests/player-benchmark.mjs
// Optional --json emits a full result report, --strict exits nonzero on any failure.
import fs from 'node:fs';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {answerConversation} from '../conversation.mjs';
import {createReleaseLoader} from '../release.mjs';
const dir=process.env.COMPANION_INDEX_DIR || new URL('../../formatted-index/',import.meta.url).pathname;
const data=JSON.parse(fs.readFileSync(join(dir,'companion-index.json'),'utf8'));
const engine=new CompanionEngine(data);
const segmented=process.argv.includes('--segmented');
const loader=segmented?createReleaseLoader({fetcher:async url=>{
 const path=new URL(url).pathname.replace(/^\/obelisk\//,'');
 return new Response(fs.readFileSync(path==='version.json'?join(process.env.COMPANION_RELEASE_DIR||'approved-public','version.json'):join(dir,path)));
}}):null;
const fixtures=fs.readFileSync(new URL('./player-benchmark-cases.txt',import.meta.url),'utf8').split(/\r?\n/).filter(line=>line.trim()&&!line.startsWith('#')).map((line,i)=>{
 const [campaign,category,question,refs,facts,count,outcome='lookup']=line.split('|');
 return {id:i+1,campaign,category,question,refs:refs.split(';'),facts:facts.split(';'),count:count?Number(count):null,outcome};
});
if(fixtures.length!==100)throw new Error('Expected exactly 100 questions: '+fixtures.length);
const normalize=s=>String(s??'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').replace(/\s+([,.!?:;])/g,'$1').trim();
const ask=async(c,question,prior=null)=>answerConversation(segmented?await loader(c):engine,'ask',{campaign:c,question,ai:false},prior);
const all=[];
for(const f of fixtures){
 let response,first,numerical,otherChoice,pronoun;
 try {
  if(f.outcome==='followup'){
   first=await ask(f.campaign,'Who has the stone?');
   response=await ask(f.campaign,'Ioun Stone of Reserve',first.state);
   const choices=first.state?.pending?.choices||[];
   const option=t=>choices.findIndex(id=>engine.docs.get(id)?.title===t)+1;
   if(option('Ioun Stone of Reserve'))numerical=await ask(f.campaign,String(option('Ioun Stone of Reserve')),first.state);
   if(option('Stone of Golorr'))otherChoice=await ask(f.campaign,String(option('Stone of Golorr')),first.state);
   pronoun=await ask(f.campaign,'Who has it now?',response.state);
  }else response=await ask(f.campaign,f.question);
  const a=response.answer;
  // Inspect actual answer text and all visible payloads, not references alone.
  const values=[a.text,a.profile?.summary,...(a.profile?.fields||[]).flatMap(x=>[x.label,x.value]),
    a.cards?.title,...(a.cards?.records||[]).flatMap(r=>[r.title,...(r.fields||[]).flatMap(x=>[x.label,x.value])]), ...(a.images||[]).map(i=>i.caption)].filter(Boolean);
  const whole=normalize(values.join('\n'));
  const titles=new Set((a.refs||[]).map(x=>x.title));
  const missingRefs=f.refs.filter(r=>!titles.has(r));
  const missingFacts=f.facts.filter(v=>!whole.includes(normalize(v)));
  const problems=[];
  if(/\b(?:transcript_reference|beat_id)\b|final transcript\.md:/i.test(whole))problems.push('raw transcript bookkeeping shown in answer');
  const expected=f.outcome==='followup'?'lookup':f.outcome;
  if(a.kind!==expected)problems.push('kind '+a.kind+' != '+expected);
  if(missingRefs.length)problems.push('missing refs: '+missingRefs.join(', '));
  if(missingFacts.length)problems.push('missing facts: '+missingFacts.join(', '));
  const outputCount=f.category==='NPCs'&&f.question.startsWith('Show pictures')?a.images?.length:a.cards?.records?.length;
  if(f.count!==null&&outputCount!==f.count)problems.push('records/images '+(outputCount??0)+' != '+f.count);
  if((a.refs||[]).some(r=>r.campaign!==f.campaign||!engine.docs.has(r.id)))problems.push('unapproved or cross-campaign source');
  if((a.cards?.records||[]).flatMap(r=>r.links||[]).some(l=>engine.docs.get(l.id)?.campaign!==f.campaign))problems.push('unapproved or cross-campaign record link');
  if((a.images||[]).some(i=>!/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(i.asset)||i.ref?.campaign!==f.campaign))problems.push('unsafe image reference');
  if(f.outcome==='ambiguous' && !response.state?.pending?.choices?.length)problems.push('no resumable pending selection');
  if(f.outcome==='followup'){
   if(first?.answer?.kind!=='ambiguous')problems.push('initial turn did not clarify');
   if(numerical?.answer?.kind!=='lookup'||!normalize(numerical?.answer?.text).includes('lords of the edge'))problems.push('number selection did not answer original Ioun Stone operation');
   if(otherChoice?.answer?.kind!=='lookup'||!normalize(otherChoice?.answer?.text).includes('laeral silverhand'))problems.push('alternative Stone of Golorr selection did not retain original holder operation');
   if(pronoun?.answer?.kind!=='lookup'||!normalize(pronoun?.answer?.text).includes('lords of the edge'))problems.push('pronoun follow-up did not retain selected item');
  }
  all.push({...f,pass:!problems.length,problems,actual:{kind:a.kind,text:a.text,refs:[...titles],cards:a.cards?.records?.map(r=>r.title),initialKind:first?.answer?.kind}});
 }catch(err){all.push({...f,pass:false,problems:[String(err)]})}
}
const passed=all.filter(x=>x.pass).length;
if(process.argv.includes('--json'))console.log(JSON.stringify({release:data.release,passed,total:all.length,results:all},null,2));
else{
 for(const f of all)if(!f.pass)console.log(f.id,f.campaign,f.question,'=>',f.problems.join(' | '));
 console.log('PASS',passed,'/',all.length);
}
if(process.argv.includes('--strict')&&passed!==all.length)process.exitCode=1;
