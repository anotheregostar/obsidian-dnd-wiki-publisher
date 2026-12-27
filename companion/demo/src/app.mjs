import {installAppearance} from './appearance-ui.mjs';
import {CompanionEngine} from '../../engine.mjs';
import {answerLinkSegments,kindColor} from '../../answer-links.mjs';
import {answerConversation,CONTEXT_TTL_MS} from '../../conversation.mjs';
import benchmark from './question-benchmark.json' with {type:'json'};

const WIKI='https://anotheregostar.github.io/obelisk/';
const qs=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=String(text);return e;};
const examples={
 Waterdeep:['Where is Trollskull Manor located?','Who has the Stone?','What were the key events of last Waterdeep session?','Show me pictures of Jarlaxel','What should we do next?','Who was the guy we met at the theatre?','Show me the key events renderer for last session'],
 Candlekeep:['What happened last session?','What quests are still active?','What should we do next?','Show renderers for Carric','Show me the timeline for Lumpy','Who is Old Tsu?']
};
const cache=new Map();let campaign='Waterdeep',engine=null,prior=null,priorAt=0,busy=false,seq=0,log=[];
const cmd=qs('command'),form=qs('form'),input=qs('question'),extra=qs('extra'),send=qs('send'),thread=qs('thread');
function setStatus(text,isError=false){qs('status').textContent=text;qs('status').classList.toggle('error',isError)}
function cite(r,label){if(!r||!/^n-[a-f0-9]{24}$/.test(r.id)||!engine?.docs.has(r.id)||r.anchor&&!/^read-section-\d+$/.test(r.anchor))return null;const a=el('a','',label||r.title||engine.docs.get(r.id).title);a.href=WIKI+r.id+'.html'+(r.anchor?'#'+r.anchor:'');a.target='_blank';a.rel='noopener noreferrer';return a;}
function inlineLinks(parent,text,explicit=[]){
 for(const seg of answerLinkSegments(text,engine,campaign,explicit)){
  if(!seg.ref){parent.append(document.createTextNode(seg.text));continue}
  const a=cite(seg.ref,seg.text);if(!a){parent.append(document.createTextNode(seg.text));continue}
  a.className='wiki-inline';a.dataset.kind=seg.ref.dKind||'';parent.append(a);
 }
 return parent;
}
function artwork(i,alt){
 if(!i||!/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(i.asset))return null;
 const a=el('a','profile-art');a.href=WIKI+i.asset;a.target='_blank';a.rel='noopener noreferrer';
 const im=el('img');im.src=a.href;im.alt=i.caption||alt||'Campaign illustration';im.loading='lazy';im.referrerPolicy='no-referrer';im.onerror=()=>{im.remove();a.textContent='Open published image';};a.append(im);return a;
}
function renderProfile(profile,refs){
 const card=el('section','wiki-profile');card.style.setProperty('--profile-accent','#'+kindColor(profile.kind).toString(16).padStart(6,'0'));
 const head=el('header','profile-head');const top=el('div','profile-top');top.append(el('span','profile-type',profile.label));
 if(profile.status)top.append(el('span','profile-status',profile.status));head.append(top);
 const title=el('h2','');const a=cite({...profile.ref,anchor:null},profile.title);if(a)title.append(a);else title.textContent=profile.title;head.append(title);
 card.append(head);
 const art=artwork(profile.image,profile.title);if(art)card.append(art);
 if(profile.summary)card.append(inlineLinks(el('p','profile-summary'),profile.summary,refs));
 if(profile.fields?.length){const dl=el('dl','profile-facts');for(const f of profile.fields){dl.append(el('dt','',f.label),inlineLinks(el('dd',''),f.value,refs))}card.append(dl);}
 const source=cite(profile.ref,'Open full wiki profile');if(source){source.className='profile-open';card.append(source)}return card;
}
function renderQuestionLibrary(){
 const rows=benchmark.filter(x=>x.campaign===campaign),sel=qs('question-category'),previous=sel.value;
 const categories=[...new Set(rows.map(x=>x.category))];
 sel.replaceChildren(...['All categories',...categories].map(k=>{const opt=el('option','',k);opt.value=k;return opt;}));
 if(categories.includes(previous))sel.value=previous;else sel.value='All categories';
 qs('question-count').textContent=rows.length+' of 100 test cases';
 const list=qs('library-list');list.replaceChildren(...rows.filter(x=>sel.value==='All categories'||x.category===sel.value).map(x=>{const b=el('button','library-question',x.label);b.type='button';b.disabled=busy||!engine;b.onclick=()=>{qs('question-library').open=false;ask(x.question,'ask');};return b;}));
}
qs('question-category').onchange=renderQuestionLibrary;
function renderExamples(){qs('examples').replaceChildren(...examples[campaign].map(q=>{const b=el('button','example',q);b.disabled=busy||!engine;b.onclick=()=>ask(q,'ask');return b}));}
function setBusy(v){busy=v;send.disabled=v||!engine;cmd.disabled=v;for(const id of ['waterdeep','candlekeep','reset'])qs(id).disabled=v;qs('export').disabled=!log.length;renderExamples();renderQuestionLibrary();document.querySelectorAll('.choice').forEach(b=>{b.disabled=v||b.dataset.turn!==String(log.length);});}
async function loadCampaign(c){setBusy(true);engine=null;setStatus('Loading…');qs('release').textContent='Loading the '+c+' index…';try{
 if(!cache.has(c)){const r=await fetch('data/'+c.toLowerCase()+'.json',{cache:'force-cache'});if(!r.ok)throw Error('Could not load index');const data=await r.json();if(!data.documents.every(d=>d.campaign===c&&d.kind!=='dmsummary'))throw Error('Invalid campaign scope');cache.set(c,new CompanionEngine(data));}
 engine=cache.get(c);const docs=[...engine.docs.values()],date=docs.filter(d=>d.kind==='sessionsummary'&&d.date).sort((a,b)=>b.date.localeCompare(a.date))[0]?.date;
 qs('release').textContent=docs.length+' player-visible notes · latest session '+(date||'not recorded')+' · pinned public snapshot';setStatus('Ready · 0 AI calls');
 }catch(e){qs('release').textContent='Could not load the campaign records. Refresh to retry.';setStatus('Load failed',true)}finally{setBusy(false)}}
function clearChat(){prior=null;priorAt=0;thread.replaceChildren();qs('welcome').hidden=false;input.value='';cmd.value='ask';syncCommand();setStatus('Context cleared');}
async function select(c){if(c===campaign||busy)return;campaign=c;qs('waterdeep').setAttribute('aria-pressed',String(c==='Waterdeep'));qs('candlekeep').setAttribute('aria-pressed',String(c==='Candlekeep'));clearChat();await loadCampaign(c)}
qs('waterdeep').onclick=()=>select('Waterdeep');qs('candlekeep').onclick=()=>select('Candlekeep');qs('reset').onclick=clearChat;
function syncCommand(){
 const c=cmd.value, hasExtra=['relationships','view'].includes(c);qs('extra-row').hidden=!hasExtra;extra.value='';extra.placeholder=c==='view'?'Renderer (optional, e.g. Timeline Summary)':'Second entity (optional)';extra.setAttribute('aria-label',extra.placeholder);
 input.required=!['recap','status'].includes(c);input.disabled=c==='status';input.placeholder=({ask:'Ask about the campaign…',who:'Character, NPC or faction name',quest:'Quest name, active, or completed',recap:'Date YYYY-MM-DD (blank for latest)',relationships:'First entity name',search:'Search keywords',view:'Entity, dashboard, or last session',status:'Show the current indexed release'})[c];
 qs('mode-note').textContent=c==='ask'?'Natural language, follow-ups, and citations.':'Runs the real /'+(c==='status'?'ob-status':c)+' command.';
}
cmd.onchange=syncCommand;
const category=k=>['ambiguous','suggestion','not-found','invalid'].includes(k)?({text:k==='suggestion'?'Confirm match':k==='ambiguous'?'Clarification':k==='not-found'?'Not found':'Check question',cls:'clarify'}):k==='evidence'?{text:'Evidence, not a confirmed answer',cls:'evidence'}:{text:'Recorded answer',cls:''};
function showResponse(answer,turn){
 const outer=el('article','message bot'),ava=el('span','avatar'),con=el('div','response');ava.setAttribute('aria-hidden','true');outer.append(ava,con);const by=el('div','byline','Obelisk Companion');const tag=category(answer.kind);by.append(el('span','tag '+tag.cls,tag.text));con.append(by);
 if(answer.profile&&answer.profile.ref){
  const intro=answer.text.split('\n').filter(l=>l.startsWith('Interpreting')||l.startsWith('Following up')).join('\n');
  if(intro)con.append(inlineLinks(el('div','answer profile-intro'),intro,answer.refs));con.append(renderProfile(answer.profile,answer.refs||[]));
 }else con.append(inlineLinks(el('div','answer'),answer.text||'No response.',answer.refs||[]));
 if(answer.cards?.records?.length){const wrap=el('div','cards');wrap.append(inlineLinks(el('header',''),answer.cards.title||'Recorded entries',answer.refs||[]));
 for(const row of answer.cards.records){const card=el('section','card');const h=el('h3','');const context=[...(row.links||[]),...(answer.refs||[])];
 inlineLinks(h,row.title||'Recorded entry',context);card.append(h);const dl=el('dl');for(const f of row.fields||[]){dl.append(el('dt','',f.label),inlineLinks(el('dd',''),f.value,context));}card.append(dl);
 const links=el('div','card-links');for(const l of row.links||[]){const a=cite(l,l.label);if(a)links.append(a)}const source=cite(row.source,'Open source');if(source)links.append(source);if(links.childElementCount)card.append(links);wrap.append(card)}con.append(wrap);}
 if(answer.images?.length){const g=el('div','gallery');for(const i of answer.images){if(!/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(i.asset))continue;const fig=el('figure'),a=el('a');a.href=WIKI+i.asset;a.target='_blank';a.rel='noopener noreferrer';const im=el('img');im.src=a.href;im.alt=i.caption||'Published campaign artwork';im.loading='lazy';im.referrerPolicy='no-referrer';im.onerror=()=>{im.remove();a.textContent='Open published image';};a.append(im);fig.append(a,el('figcaption','',i.caption||'Campaign artwork'));g.append(fig);}con.append(g);}
 if(answer.page&&answer.page.total>1){const p=el('div','paging'),prev=el('button','','Previous'),next=el('button','','Next');prev.disabled=answer.page.index===0;next.disabled=answer.page.index+1>=answer.page.total;prev.onclick=()=>ask('previous page','ask');next.onclick=()=>ask('next page','ask');p.append(prev,el('span','','Page '+(answer.page.index+1)+' of '+answer.page.total),next);con.append(p)}
 if(answer.choices?.length&&answer.clarification){const ch=el('div','choices');for(const [i,id] of answer.choices.slice(0,6).entries()){const title=engine.docs.get(id)?.title;if(!title)continue;const b=el('button','choice',answer.kind==='suggestion'&&answer.choices.length===1?'Yes, '+title:title);b.dataset.turn=String(log.length);b.onclick=()=>{if(prior?.pending?.nonce===answer.clarification.nonce)ask(answer.kind==='suggestion'&&answer.choices.length===1?'yes':String(i+1),'ask');};ch.append(b);}const other=el('button','choice choice-other','Something else');other.dataset.turn=String(log.length);other.onclick=()=>{if(prior?.pending?.nonce===answer.clarification.nonce){ask('something else','ask');input.focus();}};ch.append(other);con.append(ch)}
 const refs=el('div','sources'),seen=new Set();for(const r of [answer.cards?.ref,...(answer.refs||[])]){const a=cite(r,r?.title+(r?.heading?' · '+r.heading:''));if(a&&!seen.has(a.href)){seen.add(a.href);refs.append(a)}}if(refs.childElementCount){refs.prepend(el('span','sources-label','Sources from the published wiki'));con.append(refs)}
 const fb=el('div','feedback');fb.append(el('span','','Feedback for your test log:'));for(const [key,label] of [['helpful','Helpful'],['needs-work','Needs work']]){const b=el('button','',label);b.setAttribute('aria-pressed','false');b.onclick=()=>{turn.feedback=key;for(const n of fb.querySelectorAll('button'))n.setAttribute('aria-pressed',String(n===b))};fb.append(b)}con.append(fb);thread.append(outer);
}
async function ask(q,command=cmd.value,x=''){
 if(busy||!engine)return;
 q=String(q||'').trim();if(!q&&!['recap','status'].includes(command))return;
 if(q.length>400||x.length>400){setStatus('Maximum 400 characters',true);return}
 if(Date.now()-priorAt>CONTEXT_TTL_MS)prior=null;
 const run=++seq, scope=campaign;const text=command==='ask'?q:command==='status'?'/ob-status':'/'+command+' '+q+(x?' · '+x:'');
 qs('welcome').hidden=true;thread.append(el('article','message user',text));input.value='';extra.value='';setBusy(true);setStatus('Looking up…');const t=performance.now();
 try{
 const options={campaign:scope,name:q,question:q,renderer:x,target:x,date:command==='recap'?q:undefined,ai:false};
 const {answer,state}=await answerConversation(engine,command,options,prior);if(run!==seq||scope!==campaign)return;
 prior=state;priorAt=Date.now();
 const turn={campaign:scope,command,question:q||text,outcome:answer.kind,answer:answer.text,sourceTitles:(answer.refs||[]).map(r=>r.title),cards:answer.cards?.records?.length||0,images:answer.images?.length||0,elapsedMs:Math.round(performance.now()-t),feedback:null};
 log.push(turn);showResponse(answer,turn);setStatus('0 AI calls');
 }catch(err){prior=null;const turn={campaign:scope,command,question:q,outcome:'runtime-error',answer:'The test engine could not complete this question.',feedback:null};log.push(turn);showResponse({kind:'invalid',text:turn.answer,refs:[]},turn);setStatus('Test error',true);}
 finally{setBusy(false);requestAnimationFrame(()=>thread.lastElementChild?.scrollIntoView({behavior:'smooth',block:'start'}));}
}
form.onsubmit=e=>{e.preventDefault();ask(input.value,cmd.value,extra.value.trim())};
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}});
qs('export').onclick=async()=>{if(!log.length)return;const value=JSON.stringify({demo:'Companion v7 private browser test',snapshot:'61a72e0',questions:log.map(x=>({...x}))},null,2);try{await navigator.clipboard.writeText(value);setStatus('Test log copied')}catch{const url=URL.createObjectURL(new Blob([value],{type:'application/json'}));const a=el('a');a.href=url;a.download='obelisk-companion-test-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('Test log downloaded')}};
installAppearance();syncCommand();loadCampaign(campaign);
