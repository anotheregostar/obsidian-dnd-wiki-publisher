import {brandAccent,workerAppearance} from './appearance.mjs';
import {discordLinkedText,kindColor,wikiUrl} from './answer-links.mjs';
import {createReleaseLoader,citationUrl,WIKI} from './release.mjs';
import {createSynthesizer} from './ai.mjs';
import {COMMANDS} from './commands.mjs';
import {helpData} from './help.mjs';
import {answerConversation,createContextStore} from './conversation.mjs';
import {createFeedbackStore,feedbackEnabled,feedbackNotice,feedbackRow,reasonRow,parseFeedbackInteraction,feedbackRetention} from './feedback.mjs';
import {createQuestionLogger,logEnabled,auditNotice,auditOutcome,eventId} from './question-log.mjs';
const names=new Set(COMMANDS.map(c=>c.name));
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const denied=text=>json({type:4,data:{content:text,flags:64,allowed_mentions:{parse:[]}}});
const hex=s=>new Uint8Array(s.match(/.{2}/g).map(h=>parseInt(h,16)));
export async function verify(req,raw,publicKey,now=Date.now()){
  const sig=req.headers.get('X-Signature-Ed25519'),ts=req.headers.get('X-Signature-Timestamp');
  if(!sig||!ts||!/^\d{10,12}$/.test(ts)||!/^([a-f0-9]{2}){64}$/i.test(sig)||!/^([a-f0-9]{2}){32}$/i.test(publicKey||'')||Math.abs(now-Number(ts)*1000)>300000)return false;
  try{const k=await crypto.subtle.importKey('raw',hex(publicKey),{name:'Ed25519'},false,['verify']);return await crypto.subtle.verify('Ed25519',k,hex(sig),new TextEncoder().encode(ts+raw))}catch{return false}
}
function settings(env){
  // Fail closed: no server or channel configured means no access.
  try{const c=JSON.parse(env.COMPANION_CHANNELS||'{}');return typeof c==='object'&&c!==null?c:{}}catch{return {}}
}
const esc=s=>String(s).replace(/[\[\]()<>`]/g,'').slice(0,100);
const clip=(s,n)=>{s=String(s??'').trim();return s.length<=n?s:s.slice(0,n-1)+'…';};
const semanticKinds=new Set(['player','npc','location','event','quest','item','faction','partydashboard','chapter','sessionsummary','longsummary','playersummary','campaignhub']);
export function discordMessage(answer,engine=null,campaign=null,appearance=null){
  const accent=brandAccent(appearance);
  const semanticColor=kind=>semanticKinds.has(kind)?kindColor(kind):accent;
  const hasLinks=!!engine&&!!campaign;
  const format=(text,explicit,limit)=>hasLinks?discordLinkedText(text,engine,campaign,explicit,limit):clip(text,limit);
  const links=new Map();for(const r of answer.refs||[])links.set(citationUrl(r),r);
  const mapping=answer.evidenceMapping||[...links.values()].map((r,i)=>({id:String(i+1),ref:r}));
  const sourceLines=[];
  for(const {id,ref} of mapping.slice(0,10)){
    if(hasLinks&&engine.docs.get(ref.id)?.campaign!==campaign)continue;
    const line='['+esc(id)+'] ['+esc(ref.title)+(ref.heading?' · '+esc(ref.heading).slice(0,55):'')+']('+citationUrl(ref)+')';
    if(sourceLines.join('\n').length+line.length+1>1800)break;sourceLines.push(line);
  }
  const embeds=[];let remaining=5800;
  const description=sourceLines.join('\n');
  if(description){embeds.push({title:'Published wiki sources',description,url:WIKI,color:accent});remaining-=description.length+22;}
  if(answer.profile&&answer.profile.ref){
    const p=answer.profile,doc=engine?.docs.get(p.ref.id);
    if(!hasLinks||doc?.campaign===campaign){
      const title=clip(p.title,200),description=format([p.status?'**Recorded status:** '+p.status:'',p.summary].filter(Boolean).join('\n'),answer.refs,1600),url=citationUrl(p.ref);
      const fields=(p.fields||[]).slice(0,8).map(x=>({name:clip(x.label,80),value:format(x.value,answer.refs,360),inline:true}));
      const image=p.image&&/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(p.image.asset)?{thumbnail:{url:WIKI+p.image.asset}}:{};
      const cost=title.length+description.length+fields.reduce((n,x)=>n+x.name.length+x.value.length,0);
      if(cost<remaining){embeds.unshift({title,url,description,color:semanticColor(p.kind),fields,footer:{text:p.label+' · Published wiki profile'},...image});remaining-=cost+50;}
    }
  }
  // Render the exact approved HTML renderer's records as Discord embed fields.
  // Discord cannot execute HTML/Obsidian plugins. Links lead to the full renderer.
  if(answer.cards?.ref&&Array.isArray(answer.cards.records)){
    const title=clip(answer.cards.title,200),url=citationUrl(answer.cards.ref),fields=[];
    let budget=Math.min(remaining-title.length-90,5100);
    const max=Math.min(answer.cards.records.length,15);
    for(const [i,rec] of answer.cards.records.slice(0,max).entries()){
      const name=clip((i+1)+'. '+rec.title,180);
      const catalogue=answer.cards.detailStyle==='renderer-catalogue',enriched=answer.cards.detailStyle==='player-review';
      // Keep all renderer labels and source paragraphs in their recorded order.
      // Limit the final field to Discord's budget rather than cutting each
      // constituent paragraph or reducing a multi-paragraph journal to one line.
      const details=rec.fields.map(x=>x.label+':'+(String(x.value).includes('\n')?'\n':' ')+x.value);
      const direct=[];
      if(catalogue){
        const link=(rec.links||[]).find(x=>/^n-[a-f0-9]{24}$/.test(x.id||'')&&(!hasLinks||engine.docs.get(x.id)?.campaign===campaign));
        if(link)direct.push('Related: ['+esc(link.label||'Wiki note')+']('+citationUrl({id:link.id,anchor:null})+')');
      }
      if(enriched&&rec.source&&answer.refs.some(r=>r.id===rec.source.id&&r.anchor===rec.source.anchor))direct.push('[Source]('+citationUrl(rec.source)+')');
      const limit=900;
      // First bound the text, then add complete Markdown links to visible note
      // IDs within the same budget. Never cut a link in half.
      const suffix=direct.length?'\n'+direct.join('\n'):'';
      const detail=format(details.filter(Boolean).join('\n')||'See linked wiki record.',[...(rec.links||[]),...(answer.refs||[])],Math.max(100,limit-suffix.length))+suffix;
      if(name.length+detail.length>budget)break;
      fields.push({name,value:detail,inline:false});budget-=name.length+detail.length;
    }
    if(fields.length){
      const footer=answer.page?'Page '+(answer.page.index+1)+' of '+answer.page.total+' · portions '+answer.page.start+'–'+answer.page.end+' of '+answer.page.totalRows+' · full renderer in wiki':fields.length===answer.cards.records.length?'All '+fields.length+' recorded entries · full detail in linked wiki':'Showing '+fields.length+' of '+answer.cards.records.length+' · full renderer in linked wiki';
      embeds.unshift({title,url,color:semanticColor(engine?.docs.get(answer.cards.ref.id)?.kind),fields,footer:{text:footer}});
      remaining-=title.length+footer.length+fields.reduce((n,x)=>n+x.name.length+x.value.length,0);
    }
  }
  for(const x of (answer.images||[]).slice(0,8)){
    if(embeds.length>=10||remaining<250||!/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(x.asset))continue;
    const title=clip(x.caption||'Published campaign artwork',180);remaining-=title.length;
    embeds.push({title,url:citationUrl(x.ref),color:accent,image:{url:WIKI+x.asset}});
  }
  const p=answer.page;
  const components=p&&p.total>1&&/^[a-f0-9]{32}$/.test(p.nonce||'')&&['Waterdeep','Candlekeep'].includes(p.campaign)?[{type:1,components:[
    {type:2,style:2,label:'Previous',custom_id:'obview:'+(p.campaign==='Waterdeep'?'w':'c')+':'+p.nonce+':'+Math.max(0,p.index-1),disabled:p.index===0},
    {type:2,style:2,label:'Next',custom_id:'obview:'+(p.campaign==='Waterdeep'?'w':'c')+':'+p.nonce+':'+Math.min(p.total-1,p.index+1),disabled:p.index===p.total-1}
  ]}]:[];
  const clarification=answer.clarification;
  if(clarification&&/^[a-f0-9]{32}$/.test(clarification.nonce||'')&&clarification.campaign===campaign&&answer.choices?.length&&engine){
    const prefix='obpick:'+(campaign==='Waterdeep'?'w':'c')+':'+clarification.nonce+':';
    const picks=answer.choices.slice(0,6).map((id,i)=>({d:engine.docs.get(id),i})).filter(x=>x.d?.campaign===campaign).map(({d,i})=>({type:2,style:1,label:clip((i+1)+'. '+d.title,80),custom_id:prefix+i}));
    picks.push({type:2,style:2,label:'Something else',custom_id:prefix+6});
    for(let i=0;i<picks.length;i+=5)components.push({type:1,components:picks.slice(i,i+5)});
  }
  const primary=answer.profile?.ref||answer.cards?.ref||answer.refs?.[0],primaryUrl=wikiUrl(primary);
  if(primaryUrl&&(!hasLinks||engine.docs.get(primary.id)?.campaign===campaign)){
    const more={type:2,style:5,label:'Open wiki page',url:primaryUrl};
    if(components.length&&components[0].components.length<5)components[0].components.push(more);else components.push({type:1,components:[more]});
  }
  const content=format(answer.text,answer.refs,1750);
  return {content,allowed_mentions:{parse:[]},...(embeds.length?{embeds}:{}),...(components.length?{components}:{})};
}
export function createWorker({fetcher=fetch,loader=createReleaseLoader({fetcher}),synthesizer=createSynthesizer(),now=()=>Date.now(),contexts=createContextStore({clock:now}),questionLogger=createQuestionLogger({clock:now}),feedbackStore=createFeedbackStore({clock:now})}={}){
  async function run(body,env,opts,campaign,started){
    const created=now(),command=opts.pageButton||opts.choiceButton?'ask':body.data.name==='ob-status'?'status':body.data.name,enabled=logEnabled(env);
    let answer,linkEngine=null,state=null,key=null,revision=null,id=null,chain=null,continuation=false,declined=false,control=command==='status',operation=command==='ask'?'unknown':command;
    let delivery='failed';
    try{
      key=await contexts.keyFor({guild:body.guild_id,channel:body.channel_id,user:body.member?.user?.id||body.user?.id,campaign});
      if(enabled){id=await eventId(key,body.id);chain=id;}
      const engine=await loader(campaign);linkEngine=engine;
      revision=engine.index.release.versionSha256;
      const previous=await contexts.read(env.DB,key,revision);
      const outcome=await answerConversation(engine,command,{...opts,campaign},previous);
      answer=outcome.answer;state=outcome.state;
      continuation=!!outcome.continuation;declined=!!outcome.declined;control=control||!!outcome.control;
      if(opts.pageButton){operation='renderer-page';control=true;}
      else if(command==='ask'){
        const parsed=engine.naturalRoute(opts.question||'',campaign);
        operation=answer.followUp?.intent||parsed.route?.intent||(continuation?previous?.pending?.route?.intent:null)||'evidence';
      }
      // Link only replies that really fill a clarification slot; a new unrelated
      // question starts a new chain. Context holds only a random-looking event
      // key for this short-lived chain, never log text or an account identifier.
      if(enabled&&continuation&&/^[a-f0-9]{64}$/.test(previous?.auditChain||''))chain=previous.auditChain;
      else continuation=false;
      if(command==='ask'&&answer.kind==='evidence'&&opts.ai!==false)answer=await synthesizer(env,opts.question,answer,engine.index.release.versionSha256,body.member?.user?.id||body.user?.id||'unknown');
      // Revalidate immediately before delivering or retaining a response derived
      // from the release, to prevent stale visibility from leaking.
      const current=await loader(campaign);
      if(current!==engine||current.index.release.versionSha256!==engine.index.release.versionSha256)throw Error('Wiki changed');
    }catch{
      answer={kind:'runtime-error',text:'The Companion index is unavailable or no longer matches the current wiki release. Please open the wiki directly; I won’t serve potentially stale answers. '+WIKI,refs:[]};
      state=null;linkEngine=null;
    }
    if(enabled&&!id){id=await eventId(key,body.id);chain=id;}
    let message,feedbackPending=null;
    try{
      message=discordMessage(answer,linkEngine,campaign,workerAppearance(env));
      // Only stage a snapshot when private feedback is configured, the answer
      // can be bound to a verified release and there is room for the buttons.
      if(feedbackEnabled(env)&&linkEngine&&revision&&key&&(message.components?.length||0)<5){
        try{feedbackPending=await feedbackStore.stage(env,{scope:key,campaign,revision,command,opts,answer,message,engine:linkEngine,interactionId:body.id});}catch{/* The optional feedback store never prevents an answer. */}
        if(feedbackPending){
          message.components=[...(message.components||[]),feedbackRow(campaign,feedbackPending.nonce)];
          message.content=feedbackNotice(env)+message.content;
        }
      }
      if(enabled)message.content=auditNotice(env)+message.content;
      const response=await fetcher('https://discord.com/api/v10/webhooks/'+body.application_id+'/'+body.token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)});
      if(response.ok)delivery='delivered';
      else console.warn('Discord response failed',response.status);
    }catch{console.warn('Discord delivery failed');}
    if(feedbackPending?.created&&delivery!=='delivered')try{await feedbackStore.discard(env,feedbackPending.nonce);}catch{}
    // Never write raw queries, tokens, user IDs or answer excerpts to console.
    // Explicit private D1 logging is independent of Discord reply success.
    if(enabled){
      const data={eventId:id,chainId:chain,created,campaign,revision,command,opts,operation,answer,state,delivery,continuation,declined,control:control&&!declined};
      let saved=false;try{saved=await questionLogger.write(env,data);}catch{/* Diagnostics must not break normal answers. */}
      if(!saved)console.warn('Companion private diagnostic write failed');
      if(saved&&state&&auditOutcome(data)==='clarification')state.auditChain=chain;
    }
    if(delivery==='delivered'&&key&&revision)await contexts.write(env.DB,key,revision,state,started);
  }
  async function rate(body,env,feedback){
    const {campaign,nonce,action,reason}=feedback;
    let result={status:'unavailable'};
    try{
      if(feedbackEnabled(env)){
        const scope=await contexts.keyFor({guild:body.guild_id,channel:body.channel_id,user:body.member?.user?.id||body.user?.id,campaign});
        if(scope){
          const engine=await loader(campaign);
          result=await feedbackStore.record(env,{scope,campaign,nonce,action,reason,revision:engine.index.release.versionSha256});
        }
      }
    }catch{/* Refuse feedback if the current publication cannot be verified. */}
    const retention=feedbackRetention(env);
    const messages={
      helpful:'Thanks! Helpful feedback saved privately.',
      flag:'Thanks. Your answer has been flagged for private review. You may optionally choose a reason below.',
      'reason-saved':'Thanks. Your reason was saved privately.',
      'already-helpful':'This answer already has a Helpful rating from you.',
      'already-reason':'A reason was already saved for this answer.',
      'already-flag':'This answer is already flagged for review.',
      'not-rated':'Flag the answer before selecting a reason.',
      expired:'This feedback expired or belongs to another player, channel or wiki revision. Ask again to rate a new answer.',
      unavailable:'Private feedback is unavailable. Nothing new was saved.'
    };
    const message={content:messages[result.status]||messages.unavailable,allowed_mentions:{parse:[]}};
    if(result.status==='helpful'||result.status==='flag'||result.status==='reason-saved')message.content+=' Ratings expire after '+retention+' days.';
    if(result.status==='flag'&&!result.reason)message.components=[reasonRow(campaign,nonce)];
    try{await fetcher('https://discord.com/api/v10/webhooks/'+body.application_id+'/'+body.token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)});}
    catch{console.warn('Discord feedback confirmation failed');}
  }
  return {async scheduled(_event,env,ctx){ctx.waitUntil(contexts.cleanup(env.DB));ctx.waitUntil(questionLogger.cleanup(env));ctx.waitUntil(feedbackStore.cleanup(env));},async fetch(req,env,ctx){
    if(new URL(req.url).pathname!=='/interactions'||req.method!=='POST')return new Response('Not found',{status:404});
    if(Number(req.headers.get('content-length'))>24000)return new Response('Too large',{status:413});
    if(!req.body)return new Response('Missing body',{status:400});
    const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let raw='',length=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>24000)return new Response('Too large',{status:413});raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode();}
    catch{return new Response('Malformed body',{status:400})}finally{await reader.cancel().catch(()=>{})}
    if(!await verify(req,raw,env.DISCORD_PUBLIC_KEY,now()))return new Response('Invalid signature',{status:401});
    let body;try{body=JSON.parse(raw)}catch{return new Response('Invalid payload',{status:400})}
    if(body.type===1)return json({type:1});
    const button=body.type===3&&typeof body.data?.custom_id==='string'?/^obview:([wc]):([a-f0-9]{32}):(\d{1,4})$/.exec(body.data.custom_id):null;
    const pick=body.type===3&&typeof body.data?.custom_id==='string'?/^obpick:([wc]):([a-f0-9]{32}):([0-6])$/.exec(body.data.custom_id):null;
    const feedback=parseFeedbackInteraction(body);
    if(!button&&!pick&&!feedback&&(body.type!==2||!names.has(body.data?.name)))return denied('Unsupported command.');
    if(!env.DISCORD_APPLICATION_ID||body.application_id!==env.DISCORD_APPLICATION_ID||!/^\d{16,22}$/.test(body.application_id)||!/^[-_A-Za-z0-9.]{16,512}$/.test(body.token||''))return denied('Application configuration mismatch.');
    const config=settings(env),guild=config[body.guild_id];
    if(!body.guild_id||!Object.hasOwn(config,body.guild_id)||!guild||!Object.hasOwn(guild,body.channel_id))return denied('Companion is not enabled in this channel.');
    if(!Array.isArray(body.data.options??[]))return denied('Invalid command options.');
    if(body.type===2&&body.data.name==='ob-help'){
      if((body.data.options||[]).length)return denied('Invalid help options.');
      const help=helpData(env,guild[body.channel_id],false);
      return help?json({type:4,data:help}):denied('No campaign is enabled in this channel.');
    }
    const opts=feedback?{campaign:feedback.campaign}:button?{question:'Page '+(Number(button[3])+1),campaign:button[1]==='w'?'Waterdeep':'Candlekeep'}:pick?{question:pick[3]==='6'?'something else':String(Number(pick[3])+1),campaign:pick[1]==='w'?'Waterdeep':'Candlekeep'}:Object.fromEntries((body.data.options||[]).map(o=>[o.name,o.value]));
    if(Object.entries(opts).some(([k,v])=>!['name','target','date','question','campaign','share','ai','renderer'].includes(k)||(k==='share'||k==='ai'?typeof v!=='boolean':typeof v!=='string'||v.length>400)))return denied('Invalid command options.');
    const configured=guild[body.channel_id];
    const permitted=Array.isArray(configured)?configured:[configured];
    const campaign=opts.campaign||permitted[0];
    if(!['Waterdeep','Candlekeep'].includes(campaign)||!permitted.includes(campaign))return denied('That campaign is not enabled in this channel.');
    // A shared answer can only be rated by its original asker; confirmation
    // is always private, never a public edit or a conversation turn.
    if(feedback){
      if(!feedbackEnabled(env))return denied('Private feedback is unavailable. Nothing new was saved.');
      ctx.waitUntil(rate(body,env,feedback).catch(()=>{}));
      return json({type:5,data:{flags:64}});
    }
    // Standard slash replies are deferred immediately; work is bounded and
    // edited into the original response. Private unless player opts in.
    if(button)opts.pageButton={nonce:button[2],index:Number(button[3])};
    if(pick)opts.choiceButton={nonce:pick[2],index:Number(pick[3])};
    const order=/^\d{16,22}$/.test(body.id||'')?body.id:String(now());
    ctx.waitUntil(run(body,env,opts,campaign,order).catch(()=>{}));
    return json({type:5,data:opts.share===true?{}:{flags:64}});
  }};
}
export default createWorker();
