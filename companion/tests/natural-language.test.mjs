import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {createReleaseLoader,citationUrl} from '../release.mjs';
import {parseNaturalQuestion,sessionDate} from '../natural-language.mjs';
import {normalize} from '../engine.mjs';
import {createSynthesizer} from '../ai.mjs';
const folder=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR;
if(!folder||!release)throw Error('Set COMPANION_INDEX_DIR and COMPANION_RELEASE_DIR');
const index=JSON.parse(await readFile(join(folder,'companion-index.json'))),engine=new CompanionEngine(index);
const W='Waterdeep',C='Candlekeep';
const version=await readFile(join(release,'version.json'));
const fetcher=async url=>{const file=new URL(url).pathname.replace(/^\/obelisk\//,'');return new Response(file==='version.json'?version:await readFile(join(folder,file)))};
const loader=createReleaseLoader({fetcher});
const compact={Waterdeep:await loader(W),Candlekeep:await loader(C)};
// Every case is evaluated against both local/offline data AND the actual
// segmented production retrieval adapter. Expectations come from real notes.
const cases=[
 [W,'How many quests do we have?','lookup',/9 published quests/,'Collect the Caches'],
 [W,'How many active quests do we have?','lookup',/4 Active quests/,'Collect the Caches'],
 [W,'How many sessions have we played?','lookup',/9 published session summaries/,'Waterdeep 2025-04-26 Session Summary'],
 [C,'How many player characters do we have?','lookup',/4 published player-character profiles/,'Carric'],
 [W,'Who has the highest level?','lookup',/Highest recorded level.*5.*Cote/,'Cote'],
 [C,'When was our first session?','lookup',/2025-04-13/,'Candlekeep 2025-04-13 Session Summary'],
 [W,'What level is Cote?','lookup',/Level: 5/,'Cote'],
 [W,'What is Cote’s level?','lookup',/Level: 5/,'Cote'],
 [W,'What is the level of Cote?','lookup',/Level: 5/,'Cote'],
 [W,'Please tell me about Cote','lookup',/Paladin/,'Cote'],
 [W,'What levels are Cote and Saman?','lookup',/Cote — Level: 5[\s\S]*Saman Mirza — Level: 4/,'Saman Mirza'],
 [W,'What are the levels of Cote and Pip?','lookup',/Cote — Level: 5[\s\S]*Pip Bellycobble — Level: 4/,'Pip Bellycobble'],
 [W,'What class is Cote?','lookup',/Class: Paladin/,'Cote'],
 [W,'What race is Pip?','lookup',/Race: Halfling/,'Pip Bellycobble'],
 [W,'What is Cote’s alignment?','lookup',/Neutral Good/,'Cote'],
 [W,'What subclass is Cote?','not-found',/not documented/,'Cote'],
 [W,'What faction does Jarlaxle belong to?','lookup',/Bregan D'aerthe/,'Jarlaxle'],
 [W,'Is Jarlaxle still alive?','lookup',/Alive/,'Jarlaxle'],
 [W,'What is the status of the Dragonstaff quest?','lookup',/Completed/,'Find the Dragonstaff of Ahghairon'],
 [W,'Is the Dragonstaff quest complete?','lookup',/Completed/,'Find the Dragonstaff of Ahghairon'],
 [W,'Have we completed the Dragonstaff quest?','lookup',/Completed/,'Find the Dragonstaff of Ahghairon'],
 [W,'What quests do we have left?','lookup',/Free Lif from the Trollskull Manor Disturbance/,'Free Lif from the Trollskull Manor Disturbance'],
 [W,'Which quests are completed?','lookup',/Find the Dragonstaff/,'Find the Dragonstaff of Ahghairon'],
 [W,'What is the goal of the Dragonstaff quest?','lookup',/Objective:/,'Find the Dragonstaff of Ahghairon'],
 [W,'Who gave us the Dragonstaff quest?','lookup',/Captain Zardoz Zord/,'Find the Dragonstaff of Ahghairon'],
 [W,'What reward were we promised for Dragonstaff?','lookup',/5,000 gp/,'Find the Dragonstaff of Ahghairon'],
 [W,'What reward did we receive for the Dragonstaff quest?','lookup',/5 gp from Jarlaxle/,'Find the Dragonstaff of Ahghairon'],
 [W,'What is left to do for the Dragonstaff quest?','lookup',/Recorded status: Completed[\s\S]*includes completed steps|includes completed steps[\s\S]*Recorded status: Completed/,'Find the Dragonstaff of Ahghairon'],
 [W,'Who has the Dragonstaff?','lookup',/Recorded item-note holder: Barok Clanghammer/,'Dragonstaff of Ahghairon'],
 [W,'Where did we find the Dragonstaff?','lookup',/Neverember's Vault/,'Dragonstaff of Ahghairon'],
 [W,'What rarity is the Dragonstaff?','lookup',/Artifact/,'Dragonstaff of Ahghairon'],
 [W,'What properties does Dragonstaff have?','lookup',/Recorded abilities and properties/,'Dragonstaff of Ahghairon'],
 [W,'What items does Pip have?','lookup',/Davil Starsong's Dagger/,"Davil Starsong's Dagger"],
 [W,'What items are we carrying?','lookup',/Bag of Holding/,'Bag of Holding'],
 [W,'Who is in Lords of the Edge?','lookup',/Cote[\s\S]*Pip Bellycobble/,'Cote'],
 [C,'Who belongs to The Line?','lookup',/Carric/,'Carric'],
 [W,'Who leads Bregan D’aerthe?','lookup',/Recorded faction overview/,"Bregan D'aerthe"],
 [W,'What is the relationship between Calian and Tinkler?','lookup',/Calian → Tinkler Rebecca Dawn: Neutral/,'Waterdeep 2026-09-12 Session Summary'],
 [W,'How does Calian feel about Tinkler?','lookup',/Calian → Tinkler Rebecca Dawn: Neutral/,'Waterdeep 2026-09-12 Session Summary'],
 [W,'Are Calian and Tinkler friends?','lookup',/Neutral/,'Waterdeep 2026-09-12 Session Summary'],
 [W,'What is Calian’s relationship with Tinkler?','lookup',/Neutral/,'Waterdeep 2026-09-12 Session Summary'],
 [W,'When did we last meet Jarlaxle?','lookup',/2026-10-17/,'Jarlaxle'],
 [W,'When did we first meet Jarlaxle?','lookup',/Earliest dated timeline entry[\s\S]*2025-07-13/,'Jarlaxle'],
 [W,'When was Jarlaxle last seen?','lookup',/2026-10-17/,'Jarlaxle'],
 [W,'Where is Seven Masks Theatre?','lookup',/recorded within: Waterdeep/,'Seven Masks Theatre'],
 [W,'What is Trollskull Manor?','lookup',/inherited manor/i,'Trollskull Manor'],
 [W,'When did Meeting at the Seven Masks Theatre happen?','lookup',/2025-07-13/,'Meeting at the Seven Masks Theatre'],
 [W,'Who participated in Meeting at the Seven Masks Theatre?','lookup',/Ronquan Astaire/,'Meeting at the Seven Masks Theatre'],
 [W,'What happened during Meeting at the Seven Masks Theatre?','lookup',/Recorded event summary/,'Meeting at the Seven Masks Theatre'],
 [W,'Where is Jarlaxle mentioned?','search-results',/Relevant published records/,null],
 [W,'Which notes mention the bronze lattice?','search-results',/Relevant published records/,null],
 [W,'What happened Nov 21?','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Are there any open quests?','lookup',/Active quests/,'Collect the Caches'],
 [W,'What factions do we know?','lookup',/Bregan D'aerthe/,"Bregan D'aerthe"],
 [W,'Is Trollskull Manor still active?','lookup',/recorded status:.*Possession/,'Trollskull Manor'],
 [C,'What items does The Line have?','lookup',/Black Dragon Scale Shield/,'Black Dragon Scale Shield'],
 [W,'Who plays Cote?','not-found',/Personal player identities/,null],
 [W,'Show me the DM summary','not-found',/cannot access DM summaries/,null],
 [W,'What happened on November 21?','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What happened on 2026-11-21?','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Recap 21st Nov 2026','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What was the last session about?','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'When was the last session?','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Who was at last session?','lookup',/Party listed in the session dashboard: Cote Pip Bellycobble Saman Mirza Tinkler Rebecca Dawn/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Who was present on November 21?','lookup',/Party listed in the session dashboard/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Where was the last session?','lookup',/Trollskull Manor/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What loot did we get on November 21?','lookup',/Items and Loot/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What did we learn last session?','lookup',/Information, Lore|Clues, Mysteries/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What did we decide last session?','lookup',/Decisions & Consequences/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Who did we meet last session?','lookup',/NPCs and Other Entities|NPC Interaction Summary/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What did Saman do last session?','lookup',/Hid the opening hatch with Minor Illusion/,'Saman Summary - Waterdeep 2026-11-21'],
 [W,'What did Pip do on November 21?','lookup',/Asked after Istrid/,'Pip Summary - Waterdeep 2026-11-21'],
 [W,'What did Pip say last session?','lookup',/Tinkler is the heart and the soul/,'Pip Summary - Waterdeep 2026-11-21'],
 [W,'What is Saman planning next?','lookup',/bronze patterns/,'Saman Summary - Waterdeep 2026-11-21'],
 [C,'When was the latest session?','lookup',/2026-08-07/,'Candlekeep 2026-08-07 Session Summary'],
 [C,'Who was present last session?','lookup',/Carric Old Tsu Traveller/,'Candlekeep 2026-08-07 Session Summary'],
 [C,'What is the status of Cursed Tomes quest?','lookup',/Completed/,'Investigate the Cursed Tomes'],
 [C,'Who has the Wand of Polymorph?','lookup',/Traveller/,'Wand of Polymorph (Damaged)'],
 [C,'What items does Carric own?','lookup',/Brass Dragon Scale Shield/,'Brass Dragon Scale Shield'],
 [C,'Who is Astra?','lookup',/Alive/,'Astra'],
 [W,'What happened on February 30, 2026?','invalid',/not a valid session date/,null],
 [W,'What happened on November 22, 2099?','not-found',/No published session/,null],
 [W,'What level is an imaginary hero zxqv?','not-found',/could not find/,null],
 [W,'Who is Astra in Candlekeep?','invalid',/campaign is not selected/,null],
];
for(const [campaign,q,kind,pattern,title] of cases)test(q,async()=>{
 for(const e of [engine,compact[campaign]]){
  const answer=await e.answer('ask',{campaign,question:q});assert.equal(answer.kind,kind,answer.text);assert.match(answer.text,pattern);
  if(title)assert(answer.refs.some(x=>x.title===title),answer.text+' | '+answer.refs.map(x=>x.title));
  for(const ref of answer.refs){assert.equal(ref.campaign,campaign);assert.match(citationUrl(ref),/^https:\/\/anotheregostar.github.io\/obelisk\//);}
 }
});
test('interpretive questions do not masquerade as deterministic facts',async()=>{
 for(const q of ['Why does Jarlaxle care about the Dragonstaff?','How has our relationship with Jarlaxle evolved?','What should we do about Trollskull Manor?','Compare Cote and Saman','What connections exist between the Dragonstaff and the Trollskull Manor mystery?']){
  assert.equal(parseNaturalQuestion(q,normalize),null);
  const r=await compact[W].answer('ask',{campaign:W,question:q});assert(['evidence','not-found'].includes(r.kind),r.text);
 }
});
test('search-only and typed answers do not enter optional AI even when enabled',async()=>{
 let calls=0;const synth=createSynthesizer({reserve:async()=>{calls++;return true}}),env={AI_ENABLED:'true',AI_FREE_PLAN_CONFIRMED:'true',DB:{},AI:{run:async()=>{calls++;throw Error('unexpected')}}};
 for(const q of ['What level is Cote?','Where is Jarlaxle mentioned?','Is the Dragonstaff quest complete?','What happened on November 21?']){
  const r=await compact[W].answer('ask',{campaign:W,question:q});
  assert.equal(await synth(env,q,r,'test-version','test-user'),r);
 }
 assert.equal(calls,0);
});
test('yearless session dates are never guessed across multiple years',()=>{
 const copy=structuredClone(index),d=structuredClone(copy.documents.find(d=>d.title==='Waterdeep 2026-11-21 Session Summary'));
 d.id='n-000000000000000000000002';d.title='Waterdeep 2025-11-21 Session Summary';d.date='2025-11-21';copy.documents.push(d);
 const e=new CompanionEngine(copy),a=e.answer('ask',{campaign:W,question:'What happened on November 21?'});
 assert.equal(a.kind,'ambiguous');assert.match(a.text,/2025-11-21/);assert.match(a.text,/2026-11-21/);
 assert.equal(sessionDate('february 30 2026'),null);assert.deepEqual(sessionDate('21st nov'),{date:null,monthDay:'11-21'});
});
test('private content and unknown status are not forced into a yes answer',async()=>{
 const unknown=await compact[W].answer('ask',{campaign:W,question:'What subclass is Cote?'});
 assert.equal(unknown.kind,'not-found');assert.match(unknown.text,/not documented/);
 assert(!engine.docs.has('n-9f95f8382dfe5a3f160e2b00'));
});
