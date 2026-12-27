import fs from 'node:fs';import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';import {answerConversation} from '../conversation.mjs';import {createReleaseLoader} from '../release.mjs';
const dir=process.env.COMPANION_INDEX_DIR||'formatted-index';
const index=JSON.parse(fs.readFileSync(join(dir,'companion-index.json'))),e=new CompanionEngine(index);
const segmented=process.argv.includes('--segmented');
const loader=segmented?createReleaseLoader({fetcher:async u=>{const p=new URL(u).pathname.replace(/^\/obelisk\//,'');return new Response(fs.readFileSync(p==='version.json'?join(process.env.COMPANION_RELEASE_DIR||'approved-public',p):join(dir,p)))}}):null;
const norm=s=>String(s??'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const ask=async(c,q,p=null)=>answerConversation(segmented?await loader(c):e,'ask',{campaign:c,question:q,ai:false},p);
const output=a=>norm([a.text,a.profile?.summary,...(a.profile?.fields||[]).map(x=>x.value),...(a.cards?.records||[]).flatMap(x=>[x.title,...x.fields.map(f=>f.value)])].join(' '));
let cases=0,pass=0;
for(const l of fs.readFileSync(new URL('./player-variant-cases.txt',import.meta.url),'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#'))){
 cases++;const [c,q,k,src,facts]=l.split('|'),r=await ask(c,q),a=r.answer,t=output(a),refs=a.refs.map(x=>x.title);
 const problems=[...(a.kind!==k?['kind '+a.kind+' wanted '+k]:[]),...src.split(';').filter(x=>!refs.includes(x)).map(x=>'missing source '+x),...facts.split(';').filter(x=>!t.includes(norm(x))).map(x=>'missing fact '+x)];
 if(k==='ambiguous'&&!r.state?.pending?.choices?.length)problems.push('no resumable clarification');
 if(a.refs.some(x=>x.campaign!==c)||/\b(?:transcript_reference|beat_id)\b|final transcript\.md:/i.test(t))problems.push('scope or internal-reference failure');
 if(problems.length)console.log(q,problems.join(', '),'=>',a.text.replace(/\n/g,' ').slice(0,230));else pass++;
}
// Different entity families, actions and follow-up paths. In every case
// the expected source and facts come from the same approved wiki records.
const exchanges=[
 ['Candlekeep','Who has the shield?',['Black Dragon Scale Shield','Brass Dragon Scale Shield'],['the brass one','yes','Who has it now?'],'Brass Dragon Scale Shield','Carric'],
 ['Candlekeep','What can the sword do?',['Thorn of Last Muster','Weapon of Warning (Longsword)'],['Weapon of Warning','Who has it now?'],'Weapon of Warning (Longsword)','Lumpy'],
 ['Waterdeep','Who is the captain?',['Captain Lorith Farn','Jarlaxle'],['Jarlaxle','What race is he?'],'Jarlaxle','Drow'],
 ['Waterdeep','Where is the ward?',['Castle Ward','Dock Ward','Sea Ward'],['Dock Ward','Where is it?'],'Dock Ward','Waterdeep'],
 ['Candlekeep','Who has the shield?',['Black Dragon Scale Shield','Brass Dragon Scale Shield'],['something else','the one fashioned from a brass dragon scale','yes'],'Brass Dragon Scale Shield','Carric'],
 ['Waterdeep','Who has the stone?',['Stone of Golorr','Ioun Stone of Reserve'],['something else','the one that stores spells','yes'],'Ioun Stone of Reserve','Lords of the Edge']
];
for(const [c,q,choices,follow,source,fact] of exchanges){
 cases++;let r=await ask(c,q),p=r.state,errors=[];
 const names=r.answer.choices?.map(id=>e.docs.get(id)?.title)||[];
 if(r.answer.kind!=='ambiguous'||!choices.every(n=>names.includes(n)))errors.push('initial choices');
 for(const f of follow){r=await ask(c,f,p);p=r.state;if(r.answer.refs.some(x=>x.campaign!==c))errors.push('scope');}
 if(r.answer.kind!=='lookup'||!r.answer.refs.some(x=>x.title===source)||!output(r.answer).includes(norm(fact)))errors.push('final fact or source');
 if(errors.length)console.log(q,follow,'=>',errors.join(', '),r.answer.text.slice(0,180));else pass++;
}
console.log('PASS',pass,'/',cases);if(pass!==cases)process.exitCode=1;
