import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline/promises';
import {CompanionEngine} from './engine.mjs';
import {answerConversation} from './conversation.mjs';
import {citationUrl,WIKI} from './release.mjs';
const [file,command,campaign,...args]=process.argv.slice(2);
if(!file||!command){console.error('Usage: node companion/cli.mjs <index.json> <command|chat> <campaign|all> <question/name/date>');process.exit(2);}
const engine=new CompanionEngine(JSON.parse(await readFile(file,'utf8')));
const scope=campaign==='all'?null:campaign;
function show(answer){
 console.log(answer.text);
 if(answer.cards){
  console.log('\n'+answer.cards.title);
  answer.cards.records.forEach((r,i)=>{console.log((i+1)+'. '+r.title);for(const f of r.fields)console.log('   '+f.label+': '+f.value)});
 }
 for(const x of answer.images||[])console.log('Artwork: '+x.caption+' — '+WIKI+x.asset);
 const printed=new Set();
 for(const r of answer.refs){const url=citationUrl(r);if(!printed.has(url)){printed.add(url);console.log(url+' — '+r.title);}}
}
if(command==='chat'){
 if(!scope||!engine.scope(scope)){console.error('Select one campaign for chat.');process.exit(2);}
 const rl=createInterface({input:process.stdin,output:process.stdout,terminal:!!process.stdin.isTTY});let prior=null;
 console.log('Local Companion chat. Type a question on each line, /exit to finish. Context stays in memory.');
 for await(const line of rl){
  if(line.trim()==='/exit')break;
  if(!line.trim())continue;
  const {answer,state}=await answerConversation(engine,'ask',{campaign:scope,question:line},prior);prior=state;show(answer);console.log('');
 }
 rl.close();
}else{
 const [q,target]=args.join(' ').split(' | ');
 const answer=await engine.answer(command,{campaign:scope,question:q,target,renderer:command==='view'?target:undefined,date:command==='recap'?q:null});show(answer);
}
