import {directLayout,withoutAlias,kindLabel,clarificationDetail,shortName} from './reply-layouts.mjs';
import {presentationPlan,recordText,escapedLength} from './presentation.mjs';
import {brandAccent,workerAppearance} from './appearance.mjs';
import {discordLinkedText,kindColor,wikiUrl} from './answer-links.mjs';
import {createReleaseLoader,citationUrl,WIKI} from './release.mjs';
import {createSynthesizer} from './ai.mjs';
import {COMMANDS} from './commands.mjs';
import {helpData} from './help.mjs';
import {permittedCampaigns,campaignFilter,isGlobalSearch,hasExactSubject,meaningful,campaignReplayRoute,safeCampaignRoute,typedCampaignChoice} from './campaign-selection.mjs';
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
export function discordMessage(answer,engine=null,campaign=null,appearance=null,{cross=false}={}){
  const accent=brandAccent(appearance),semanticColor=kind=>semanticKinds.has(kind)?kindColor(kind):accent,hasLinks=!!engine&&!!campaign;
  const format=(text,explicit,limit,links=8)=>hasLinks?discordLinkedText(text,engine,campaign,explicit,limit,links):clip(text,limit);
  const refs=(answer.refs||[]).filter(r=>!hasLinks||engine.docs.get(r.id)?.campaign===campaign);
  const mapping=answer.evidenceMapping||[...new Map(refs.map(r=>[citationUrl(r),r])).values()].map((r,i)=>({id:String(i+1),ref:r}));
  const embeds=[],components=[];let remaining=cross?2800:5750;
  const plan=presentationPlan(answer),page=answer.presentationPage;
  const index=page&&plan&&page.index<plan.pages.length?page.index:0;
  const nav=(p,prefix)=>p&&p.total>1&&/^[a-f0-9]{32}$/.test(p.nonce||'')&&['Waterdeep','Candlekeep'].includes(p.campaign)?[{type:1,components:[
    {type:2,style:2,label:'Previous',custom_id:prefix+':'+(p.campaign==='Waterdeep'?'w':'c')+':'+p.nonce+':'+Math.max(0,p.index-1),disabled:p.index===0},
    {type:2,style:2,label:'Next',custom_id:prefix+':'+(p.campaign==='Waterdeep'?'w':'c')+':'+p.nonce+':'+Math.min(p.total-1,p.index+1),disabled:p.index===p.total-1}
  ]}]:[];
  const addEmbed=e=>{const cost=(e.title||'').length+(e.description||'').length+(e.fields||[]).reduce((n,x)=>n+x.name.length+x.value.length,0)+(e.footer?.text||'').length;if(cost>remaining||embeds.length>=10)return false;embeds.push(e);remaining-=cost;return true};
  let content='',rich=false,primary=answer.profile?.ref||answer.cards?.ref||refs[0],clarifying=false;
  const clarification=answer.clarification;
  if(clarification&&/^[a-f0-9]{32}$/.test(clarification.nonce||'')&&clarification.campaign===campaign&&answer.choices?.length&&engine){
    const choices=answer.choices.slice(0,6).map((id,i)=>({d:engine.docs.get(id),i})).filter(x=>x.d?.campaign===campaign);
    const prefix='obpick:'+(campaign==='Waterdeep'?'w':'c')+':'+clarification.nonce+':';
    if(choices.length){clarifying=true;primary=null;
      const prompt=String(answer.text||'').split('\n').find(l=>l.trim()&&!/^\d+\./.test(l))||'Which one did you mean?';
      const labels=choices.map(({d,i})=>(i+1)+'. ['+esc(shortName(d))+']('+wikiUrl({id:d.id})+') · '+kindLabel(d)+'\n'+clarificationDetail(d));
      content=clip(prompt,180)+'\n\n'+labels.join('\n\n')+'\n\nChoose below, or reply with the name or another clue.';
      if(content.length>1900)content=clip(prompt,180)+'\n\n'+choices.map(({d,i})=>(i+1)+'. ['+esc(shortName(d))+']('+wikiUrl({id:d.id})+') · '+kindLabel(d)).join('\n')+'\n\nChoose below, or reply with another clue.';
      const picks=choices.map(({d,i})=>({type:2,style:1,label:clip((i+1)+'. '+d.title,80),custom_id:prefix+i}));
      if(answer.clarification.allowBoth&&choices.length===2)picks.push({type:2,style:1,label:'Both',custom_id:prefix+7});
      picks.push({type:2,style:2,label:'Something else',custom_id:prefix+6});
      for(let i=0;i<picks.length;i+=5)components.push({type:1,components:picks.slice(i,i+5)});
    }
  }
  if(!clarifying&&answer.profile&&answer.profile.ref&&(!hasLinks||engine.docs.get(answer.profile.ref.id)?.campaign===campaign)){
    const p=answer.profile,title=clip(p.title,200),description=format([p.status?'**Recorded status:** '+p.status:'',p.summary].filter(Boolean).join('\n\n'),refs,cross?850:1500,5);
    const fields=(p.fields||[]).slice(0,8).map(x=>({name:clip(x.label,80),value:format(x.value,refs,cross?220:360,3),inline:!String(x.value).includes('\n')&&String(x.value).length<75})).filter(x=>x.value);
    const image=p.image&&/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(p.image.asset)?{thumbnail:{url:WIKI+p.image.asset}}:{};
    rich=addEmbed({title,url:citationUrl(p.ref),description,color:semanticColor(p.kind),fields,footer:{text:p.label+' · Published wiki profile preview'},...image});
    if(rich)content=p.title+' · '+p.label;
  }
  if(!clarifying&&answer.cards?.ref&&Array.isArray(answer.cards.records)&&(!hasLinks||engine.docs.get(answer.cards.ref.id)?.campaign===campaign)){
    const originalTitle=answer.cards.title,summaryTitle=/Clues, Mysteries & Unanswered Questions|Unresolved Threads/.test(originalTitle)&&answer.cards.ref?.title?.match(/^(Waterdeep|Candlekeep) (\d{4}-\d{2}-\d{2}) Session Summary$/);
    const title=clip(summaryTitle?summaryTitle[1]+' · Open threads · '+summaryTitle[2]:originalTitle,200),url=citationUrl(answer.cards.ref);
    const records=plan?.kind==='cards'?plan.pages[index]:answer.cards.records;
    const catalogue=answer.cards.detailStyle==='renderer-catalogue',enriched=answer.cards.detailStyle==='player-review';
    const start=answer.page?.start?answer.page.start-1:0;
    const total=answer.page?.total||plan?.pages?.length||1,current=answer.page?.index??index;
    const grouped=!answer.page&&/^(?:Active quests|Next-session briefing|Open leads)| · timeline$|Clues, Mysteries & Unanswered Questions|Unresolved Threads/i.test(originalTitle);
    const heading=(r,i)=>answer.cards.intro||grouped||/^\d{4}-\d{2}-\d{2}$/.test(r.title)?r.title:((r.ordinal||start+i+1)+'. '+r.title);
    const prose=(records||[]).some(r=>escapedLength(recordText(r))>890||(r.fields?.length===1&&/^Journal$/i.test(r.fields[0].label)));
    const baseCard={title,url,color:semanticColor(engine?.docs.get(answer.cards.ref.id)?.kind)};
    const count=new Set((records||[]).map((r,i)=>r.ordinal||start+i+1)).size;
    const footer=(excerpt=false)=>({text:(total>1?'Page '+(current+1)+' of '+total:count+' '+(count===1?'entry':'entries'))+(excerpt?' · Contains excerpts':'')+' · Full renderer in wiki'});
    const rowLinks=r=>[...(r.links||[]),...refs];
    const extraLink=r=>{
      if(catalogue){const link=(r.links||[]).find(x=>/^n-[a-f0-9]{24}$/.test(x.id||'')&&(!hasLinks||engine.docs.get(x.id)?.campaign===campaign));if(link)return {label:esc(link.label||'Related note'),url:citationUrl({id:link.id,anchor:null})};}
      if(enriched&&r.source&&refs.some(v=>v.id===r.source.id&&v.anchor===r.source.anchor))return {label:'Source',url:citationUrl(r.source)};
      return null;
    };
    if(prose||grouped){
      // Discord descriptions can hold far more than individual embed fields.
      // A long journal/scene is rendered under one heading, with paragraphs
      // rather than numbered artificial portions. Actual page breaks alone
      // repeat the logical entry heading.
      let lastDate=null;
      const raw=(records||[]).map((r,i)=>{
        const day=grouped&&/timeline$/i.test(title)?r.fields?.find(f=>f.label==='Session')?.value:null;
        const dateHeading=day&&day!==lastDate?'**'+day+'**\n\n':'';if(day)lastDate=day;
        const row=day?{...r,fields:r.fields.filter(f=>f.label!=='Session')}:r;
        return dateHeading+'**'+heading(r,i).replace(/[*_]/g,'')+'**\n'+(recordText(row,{prose:true})||'See linked wiki record.');
      }).join('\n\n');
      const budget=Math.min(4096,remaining-title.length-100);
      if(escapedLength(raw)<=budget){
        let description=format(raw,(records||[]).flatMap(rowLinks),budget,cross?5:18);
        for(const r of records||[]){const link=extraLink(r);if(link&&!description.includes(link.url)){const suffix='\n['+link.label+']('+link.url+')';if(description.length+suffix.length<=budget)description+=suffix;}}
        rich=addEmbed({...baseCard,description,footer:footer(description.endsWith('…'))});
      }
    }else{
      const raw=(records||[]).map((r,i)=>({r,name:clip(heading(r,i),180),base:recordText(r)||'See linked wiki record.'}));
      const cost=raw.reduce((n,x)=>n+x.name.length+escapedLength(x.base),0);
      const allowance=Math.max(0,Math.floor((remaining-title.length-100-cost)/Math.max(1,raw.length)));
      const fields=raw.map(({r,name,base})=>{
        const max=Math.min(1024,escapedLength(base)+allowance);
        let value=format(base,rowLinks(r),max,cross?2:4),link=extraLink(r);
        if(link&&!value.includes(link.url)){const suffix='\n['+link.label+']('+link.url+')';if(value.length+suffix.length<=max)value+=suffix;}
        return {name,value,inline:false};
      });
      rich=addEmbed({...baseCard,fields,footer:footer(fields.some(f=>f.value.endsWith('…')))});
    }
    if(rich){
      content=grouped?'':title+(total>1?' · Page '+(current+1)+' of '+total:'')+(total>1&&!page?.nonce&&!answer.page?.nonce?' · Open the wiki for more.':'');
      if(answer.cards.intro)content+=(content?'\n':'')+format(answer.cards.intro,refs,cross?275:500,4);
      components.push(...nav(answer.page,'obview'),...nav(page,'obpres'));
    }
  }
  if(!clarifying&&plan?.kind==='gallery'&&plan.pages.length){
    const x=plan.pages[index]?.[0];if(x&&(!hasLinks||engine.docs.get(x.ref?.id)?.campaign===campaign)){
      const title=clip(x.caption||x.ref?.title||'Published artwork',180);
      rich=addEmbed({title,url:citationUrl(x.ref),color:accent,image:{url:WIKI+x.asset},footer:{text:'Image '+(index+1)+' of '+plan.pages.length}});
      if(rich){content=(x.ref?.title||'Published artwork')+' · image '+(index+1)+' of '+plan.pages.length;primary=x.ref;components.push(...nav(page,'obpres'));}
    }
  }
  if(!clarifying&&!rich){
    const layout=directLayout(answer,engine,campaign);
    if(layout&&!page&&layout.body.length<=2200){
      const links=[...(layout.links||[]),...refs];
      if(layout.noPrimary)primary=null;else if(layout.ref&&engine?.docs.get(layout.ref.id)?.campaign===campaign)primary=layout.ref;
      const t=layout.title?String(layout.title):'Published answer';
      if(layout.compact){content=format('**'+t+'**\n'+layout.body,links,cross?610:1680,12);rich=true;}
      else{
        const desc=format(layout.body,links,Math.min(cross?2000:3900,remaining-260),cross?8:30);
        const entry={title:clip(t,200),description:desc,color:semanticColor(layout.kind),...(primary?{url:citationUrl(primary)}:{})};
        if(addEmbed(entry)){content='';rich=true;}
      }
    }
    if(!rich&&plan?.kind==='prose'&&plan.pages.length){
      const prose=format(plan.pages[index],refs,cross?1500:1640,6),label=refs[0]?.title||'Published answer';
      const pageLabel='Page '+(index+1)+' of '+plan.pages.length;
      if(cross&&addEmbed({title:clip(label,200),url:primary?citationUrl(primary):WIKI,color:accent,description:prose,footer:{text:pageLabel+' · Full record in wiki'}}))content=label+' · '+pageLabel;
      else content=prose+(plan.pages.length>1?'\n\n**'+pageLabel+'**'+(page?.nonce?'':' · Open the wiki for the rest.'):'');
      if(plan.pages.length>1)components.push(...nav(page,'obpres'));
    }else if(!rich){
      // Omit the internal alias acknowledgement for exact recorded nicknames
      // when the answer itself already identifies the character. Preserve
      // fuzzy matches and all evidence/uncertainty disclaimers.
      let text=withoutAlias(answer.text);
      if(answer.cards?.records?.length)text=(answer.cards.intro?answer.cards.intro+'\n\n':'')+String(answer.cards.title)+' · Open the linked wiki for the complete renderer.';
      content=format(text,refs,cross?610:1680,8);
      if(content.endsWith('…')&&refs.length)content+='\n\nExcerpt; see the linked wiki for the full record.';
    }
    if(!rich&&Array.isArray(answer.parts)&&answer.parts.length>1&&(answer.parts.length>=3||content.endsWith('…')||answer.text.length>1100)){
      const fields=answer.parts.slice(0,4).map((part,i)=>({name:'Part '+(i+1)+(part.kind==='lookup'?'':' · not fully confirmed'),value:format(part.text,part.refs,Math.min(1000,Math.floor((remaining-220)/answer.parts.length)))||'See the linked published records.',inline:false}));
      if(addEmbed({title:'Answer by question part',color:accent,fields,footer:{text:'Full details in the linked wiki records.'}}))content='Here are the '+fields.length+' parts of your question.';
    }
  }
  const primaryUrl=wikiUrl(primary);
  if(primaryUrl&&(!hasLinks||engine.docs.get(primary.id)?.campaign===campaign)){
    const more={type:2,style:5,label:'Open wiki page',url:primaryUrl};
    if(components.length&&components[0].components.length<5)components[0].components.push(more);else components.push({type:1,components:[more]});
  }
  // A single source is already available via a rich card title or direct
  // source button. Multi-source/evidence replies retain labeled citations.
  const sourceLines=[];
  const displayed=[content,...embeds.flatMap(e=>[e.url,e.description,...(e.fields||[]).map(f=>f.value)]),primaryUrl].filter(Boolean).join('\n');
  if(!clarifying&&(refs.length>1||answer.kind==='evidence'||answer.kind==='ai-assisted'||(!primaryUrl&&refs.length))){
    for(const {id,ref} of mapping.slice(0,cross?4:10)){
      if(hasLinks&&engine.docs.get(ref.id)?.campaign!==campaign)continue;
      if(answer.kind==='lookup'&&displayed.includes(citationUrl(ref)))continue;
      const label=clip(ref.title+(ref.heading?' · '+ref.heading.split(' / ').at(-1):''),100);
      const line='['+esc(id)+'] ['+esc(label)+']('+citationUrl(ref)+')';
      if(sourceLines.join('\n').length+line.length+1>Math.min(1600,remaining-60))break;sourceLines.push(line);
    }
    if(sourceLines.length)addEmbed({title:'Published wiki sources',description:sourceLines.join('\n'),url:WIKI,color:accent});
  }else if(!rich&&!clarifying&&refs.length===1&&primaryUrl){
    // A compact direct link is more useful than a second embed.
    const suffix='\n[Source]('+primaryUrl+')';if(!content.includes(primaryUrl)&&content.length+suffix.length<=1850)content+=suffix;
  }
  return {content:content||(embeds.length?'':'See the linked published record.'),allowed_mentions:{parse:[]},...(embeds.length?{embeds}:{}),...(components.length?{components}:{})};
}
// Bound additional note/posting loads per answer, without sharing a mutable
// counter across concurrent Discord interactions. Revalidation still uses the
// actual loaded engine. A limit is not evidence that a record doesn't exist.
export async function boundedConversation(engine,command,opts,previous,limit){
  if(typeof engine.asset!=='function')return answerConversation(engine,command,opts,previous);
  const view=Object.create(engine),seen=new Set();
  const cap=new Error('Bounded Companion lookup');
  view.asset=path=>{
    if(!seen.has(path)){
      if(seen.size>=limit)throw cap;
      seen.add(path);
    }
    return engine.asset(path);
  };
  try{return await answerConversation(view,command,opts,previous);}
  catch(e){if(e!==cap)throw e;return {answer:{kind:'search-limit',text:'The safe search limit was reached before all possible records could be checked. Please specify the campaign, a name, or a more specific detail.',refs:[]},state:null};}
}
export function createWorker({fetcher=fetch,loader=createReleaseLoader({fetcher}),synthesizer=createSynthesizer(),now=()=>Date.now(),contexts=createContextStore({clock:now}),questionLogger=createQuestionLogger({clock:now}),feedbackStore=createFeedbackStore({clock:now})}={}){
  const choiceScope=body=>({guild:body.guild_id,channel:body.channel_id,user:body.member?.user?.id||body.user?.id,campaign:'CampaignChoice'});
  async function clearCampaignChoice(body,env,revision,started){
    const k=await contexts.keyFor(choiceScope(body));if(k)await contexts.write(env.DB,k,revision,null,started);
  }
  async function run(body,env,opts,campaign,started,prepared=null){
    const created=now(),command=opts.pageButton||opts.choiceButton||opts.presentationButton?'ask':body.data.name==='ob-status'?'status':body.data.name,enabled=logEnabled(env);
    let answer,linkEngine=null,state=null,key=null,revision=null,id=null,chain=null,continuation=false,declined=false,control=command==='status',operation=command==='ask'?'unknown':command;
    let delivery='failed';
    try{
      key=await contexts.keyFor({guild:body.guild_id,channel:body.channel_id,user:body.member?.user?.id||body.user?.id,campaign});
      if(enabled){id=await eventId(key,body.id);chain=id;}
      const engine=prepared?.engine||await loader(campaign);linkEngine=engine;
      revision=engine.index.release.versionSha256;
      const previous=prepared?prepared.previous:await contexts.read(env.DB,key,revision);
      await clearCampaignChoice(body,env,revision,started);
      const outcome=prepared?.outcome||await boundedConversation(engine,command,{...opts,campaign},previous,26);
      answer=outcome.answer;state=outcome.state;
      continuation=!!outcome.continuation;declined=!!outcome.declined;control=control||!!outcome.control;
      if(opts.pageButton||opts.presentationButton){operation='renderer-page';control=true;}
      else if(command==='ask'){
        const parsed=engine.naturalRoute(opts.question||'',campaign);
        operation=opts.campaignRoute?.intent||answer.followUp?.intent||parsed.route?.intent||(continuation?previous?.pending?.route?.intent:null)||'evidence';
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
      if(prepared?.auto&&linkEngine)message.content="**"+campaign+"**\n"+message.content;
      // Only stage a snapshot when private feedback is configured, the answer
      // can be bound to a verified release and there is room for the buttons.
      if(!answer.restricted&&feedbackEnabled(env)&&linkEngine&&revision&&key&&(message.components?.length||0)<5){
        try{feedbackPending=await feedbackStore.stage(env,{scope:key,campaign,revision,command,opts,answer,message,engine:linkEngine,interactionId:body.id});}catch{/* The optional feedback store never prevents an answer. */}
        if(feedbackPending){
          message.components=[...(message.components||[]),feedbackRow(campaign,feedbackPending.nonce)];
          message.content=feedbackNotice(env)+message.content;
        }
      }
      if(enabled)message.content=auditNotice(env)+message.content;
      if(opts.presentationEdit){message.embeds??=[];message.components??=[];}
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
  // Queries without an explicit campaign use every permitted campaign.
  // Candidate checks are read-only; only delivered results are logged and
  // written to their campaign-scoped context. Never load an unauthorized catalog.
  async function runAcross(body,env,opts,permitted,started){
    const created=now(),command=body.data.name==='ob-status'?'status':body.data.name,enabled=logEnabled(env);
    const scope={guild:body.guild_id,channel:body.channel_id,user:body.member?.user?.id||body.user?.id};
    let rows=[];
    try{
      rows=await Promise.all(permitted.map(async campaign=>{
        const engine=await loader(campaign);
        const revision=engine.index.release.versionSha256;
        const key=await contexts.keyFor({...scope,campaign});
        const previous=await contexts.read(env.DB,key,revision);
        return {campaign,engine,revision,key,previous};
      }));
      if(new Set(rows.map(r=>r.revision)).size!==1)throw Error('Wiki changed');
      const revision=rows[0].revision,choiceKey=await contexts.keyFor(choiceScope(body));
      const pending=choiceKey?await contexts.read(env.DB,choiceKey,revision):null;
      const requested=opts.campaignChoice?.campaign||(command==='ask'?typedCampaignChoice(opts.question):null);
      const reply=async message=>{try{return (await fetcher('https://discord.com/api/v10/webhooks/'+body.application_id+'/'+body.token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)})).ok;}catch{return false;}};
      let replay=false;
      if(requested&&(opts.campaignChoice||pending?.nonce)){
        const valid=!!pending&&/^[a-f0-9]{32}$/.test(pending.nonce)&&(!opts.campaignChoice||opts.campaignChoice.nonce===pending.nonce)&&Array.isArray(pending.routes)&&pending.routes.length>=2&&pending.routes.every(r=>permitted.includes(r.campaign));
        const chosen=valid?pending.routes.filter(x=>requested==='both'||x.campaign===requested):[];
        if(!chosen.length){await reply({content:'This campaign choice expired or belongs to another player. Ask the question again.',allowed_mentions:{parse:[]}});return;}
        const selected=rows.filter(r=>chosen.some(x=>x.campaign===r.campaign));
        for(const r of selected){
          const saved=chosen.find(x=>x.campaign===r.campaign);
          const route=safeCampaignRoute(r.engine,r.campaign,saved.route);
          if(!route){await reply({content:'This campaign choice is no longer available. Ask again.',allowed_mentions:{parse:[]}});return;}
          r.previous={...(r.previous||{}),...(saved.auditChain?{auditChain:saved.auditChain}:{})};
          r.replayOpts={question:'Selected '+r.campaign+' · '+route.intent+(route.facet?' · '+route.facet:''),campaign:r.campaign,campaignRoute:route,ai:false};
          r.outcome=await boundedConversation(r.engine,'ask',r.replayOpts,r.previous,26);
        }
        if(choiceKey)await contexts.write(env.DB,choiceKey,revision,null,started);
        if(selected.length===1){const r=selected[0];const synthetic={...body,data:{...body.data,name:'ask'}};return run(synthetic,env,r.replayOpts,r.campaign,started,{...r,auto:true});}
        rows=selected;replay=true;
      }else if(choiceKey)await contexts.write(env.DB,choiceKey,revision,null,started);
      const globalSearch=!replay&&rows.some(r=>isGlobalSearch(command,opts,r.engine,r.campaign));
      if(!replay&&!globalSearch&&!opts.allCampaigns){
        const exact=rows.filter(r=>hasExactSubject(r.engine,r.campaign,command,opts));
        if(exact.length===1){
          // A uniquely resolved entity gets the full ordinary response and
          // feedback/context of its actual campaign, not speculative logs.
          const r=exact[0];
          return run(body,env,opts,r.campaign,started,{engine:r.engine,previous:r.previous,auto:true});
        }
      }
      // Broad searches have a bounded asset budget per campaign so that
      // federated requests do not multiply the original full search cost.
      if(!replay)await Promise.all(rows.map(async r=>{
        if(globalSearch){
          const query=opts.question||opts.name||'';
          const route=r.engine.naturalRoute(query,r.campaign).route;
          const q=route?.intent==='search'?route.name:query;
          const answer=await r.engine.evidence(q,r.campaign,null,{maxTerms:6,maxNotes:4});
          r.outcome={answer,state:null};
        }else r.outcome=await boundedConversation(r.engine,command,{...opts,campaign:r.campaign},r.previous,14);
      }));
      const relevant=rows.filter(r=>meaningful(r.outcome.answer)||r.outcome.answer.kind==='search-limit');
      if(!replay&&!globalSearch&&!opts.allCampaigns){
        const strong=relevant.filter(r=>r.outcome.answer.kind==='lookup'&&(r.outcome.answer.refs||[]).length);
        if(strong.length===1&&!rows.some(r=>r.outcome.answer.kind==='search-limit')&&['recorded-name','location-roster','occupation-place','venue-parent'].includes(strong[0].engine.naturalRoute(opts.question||'',strong[0].campaign).route?.intent)){const r=strong[0];return run(body,env,opts,r.campaign,started,{...r,auto:true});}
      }
      const followup=command==='ask'&&/\b(?:it|him|her|he|she|they|them|his|its|their|that quest|the quest|that session|that day|next page|previous page)\b/i.test(opts.question||'');
      if(!replay&&!opts.allCampaigns&&followup&&!globalSearch){
        const contextual=relevant.filter(r=>r.previous?.subjects?.some(id=>(r.outcome.answer.subjects||[]).includes(id))||r.outcome.continuation);
        if(contextual.length===1){const r=contextual[0];return run(body,env,opts,r.campaign,started,{...r,auto:true});}
      }
      if(!replay&&!opts.allCampaigns&&relevant.length===1&&!globalSearch){
        const r=relevant[0];if(!['evidence','search-limit'].includes(r.outcome.answer.kind))return run(body,env,opts,r.campaign,started,{...r,auto:true});
      }
      if(!replay&&!opts.allCampaigns&&!globalSearch&&command!=='status'&&choiceKey){
        const candidates=relevant.filter(r=>['lookup','ambiguous'].includes(r.outcome.answer.kind)&&!r.outcome.answer.restricted).map(r=>({r,route:campaignReplayRoute(r.engine,r.campaign,command,opts,r.outcome.answer)}));
        if(candidates.length>1&&candidates.every(x=>x.route)){
          const current=await Promise.all(candidates.map(x=>loader(x.r.campaign)));
          if(current.some((e,i)=>e!==candidates[i].r.engine||e.index.release.versionSha256!==revision))throw Error('Wiki changed');
          const nonce=crypto.randomUUID().replace(/-/g,''),routes=candidates.map(({r,route})=>({campaign:r.campaign,route}));
          const answer={kind:'ambiguous',text:'Which campaign did you mean?',refs:[]};
          const message={content:'**Which campaign did you mean?**\nWaterdeep or Candlekeep? Choose one, or choose Both campaigns to see both. You can also reply with the campaign name.',allowed_mentions:{parse:[]},components:[{type:1,components:[...routes.map(x=>({type:2,style:2,label:x.campaign,custom_id:'obcampaign:'+nonce+':'+(x.campaign==='Waterdeep'?'w':'c')})),{type:2,style:2,label:'Both campaigns',custom_id:'obcampaign:'+nonce+':b'}]}]};
          const delivered=await reply(message);
          if(delivered){
            // The question log already supports campaign-scoped controls. Save
            // the prompt in each candidate scope as navigation, not a failure.
            if(enabled)for(const x of routes){const r=candidates.find(y=>y.r.campaign===x.campaign).r;const id=await eventId(r.key,body.id);try{if(await questionLogger.write(env,{eventId:id,chainId:id,created,campaign:r.campaign,revision,command,opts,operation:'campaign-selection',answer,state:null,delivery:'delivered',control:true}))x.auditChain=id;}catch{}}
            await contexts.write(env.DB,choiceKey,revision,{nonce,routes},started);
          }
          return;
        }
      }
      // A search ALWAYS names the examined campaign scopes, even when there is
      // only one group of hits. Ambiguous or empty results retain both groups.
      const shown=globalSearch?rows:relevant.length?relevant:rows;
      const current=await Promise.all(shown.map(r=>loader(r.campaign)));
      if(current.some((engine,i)=>engine!==shown[i].engine||engine.index.release.versionSha256!==shown[i].revision))throw Error('Wiki changed');
      let message={content:globalSearch?'**Search results by campaign**\n\n':'**Results by campaign**\n\n',allowed_mentions:{parse:[]},embeds:[],components:[]};
      const feedbackPending=[],displayed=[];
      let embedChars=0;
      const size=e=>(e.title||'').length+(e.description||'').length+(e.footer?.text||'').length+(e.fields||[]).reduce((n,f)=>n+f.name.length+f.value.length,0);
      for(const r of shown){
        const a=r.outcome.answer,individual=discordMessage(a,r.engine,r.campaign,workerAppearance(env),{cross:true});
        const refs=(a.refs||[]).filter(x=>x.campaign===r.campaign&&r.engine.docs.get(x.id)?.campaign===r.campaign);
        const ownEmbeds=(individual.embeds||[]).map(e=>({...e,title:clip(r.campaign+' · '+e.title,250)}));
        const included=[];
        for(const e of ownEmbeds){if(message.embeds.length<10&&embedChars+size(e)<=5900){message.embeds.push(e);included.push(e);embedChars+=size(e);}}
        let bodyText=individual.content;
        if(a.cards?.records?.length&&!included.some(e=>e.fields?.length||e.description))bodyText=a.cards.title+' · Open the linked wiki for the complete renderer.';
        const section='**'+r.campaign+'**\n'+bodyText;
        if(message.content.length+section.length+2>1780){
          const link=refs[0]?' [Open source]('+citationUrl(refs[0])+')':'';
          const fallback='**'+r.campaign+'** · See linked card or wiki.'+link+'\n\n';if(message.content.length+fallback.length<=1850)message.content+=fallback;
        }else message.content+=section+'\n\n';
        displayed.push(r);
        for(const row of individual.components||[]){if(message.components.length>=4)break;message.components.push({type:1,components:row.components.map(b=>({...b,label:clip(r.campaign+': '+b.label,80)}))});}
        if(!a.restricted&&feedbackEnabled(env)&&r.key&&r.revision&&message.components.length<5){
          try{
            const pending=await feedbackStore.stage(env,{scope:r.key,campaign:r.campaign,revision:r.revision,command:replay?'ask':command,opts:r.replayOpts||opts,answer:a,message:individual,engine:r.engine,interactionId:body.id});
            if(pending){feedbackPending.push(pending);const row=feedbackRow(r.campaign,pending.nonce);for(const b of row.components)b.label=clip(r.campaign+': '+b.label,80);message.components.push(row);}
          }catch{}
        }
      }
      if(!message.embeds.length)delete message.embeds;if(!message.components.length)delete message.components;
      message.content=message.content.trim();
      if(feedbackPending.length)message.content=feedbackNotice(env)+message.content;
      if(enabled)message.content=auditNotice(env)+message.content;
      let delivery='failed';
      try{
        const response=await fetcher('https://discord.com/api/v10/webhooks/'+body.application_id+'/'+body.token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)});
        if(response.ok)delivery='delivered';
      }catch{}
      if(delivery!=='delivered')for(const p of feedbackPending)if(p.created)try{await feedbackStore.discard(env,p.nonce);}catch{}
      for(const r of displayed){
        const {answer,state}=r.outcome;
        if(enabled){
          const id=await eventId(r.key,body.id),continuation=!!r.outcome.continuation;
          const chain=continuation&&/^[a-f0-9]{64}$/.test(r.previous?.auditChain||'')?r.previous.auditChain:id;
          try{
            const saved=await questionLogger.write(env,{eventId:id,chainId:chain,created,campaign:r.campaign,revision:r.revision,command:replay?'ask':command,opts:r.replayOpts||opts,operation:replay?r.replayOpts.campaignRoute.intent:globalSearch?'search':command==='ask'?'evidence':command,answer,state,delivery,continuation,declined:!!r.outcome.declined,control:command==='status'||!!r.outcome.control});
            if(saved&&state&&auditOutcome({answer,state,operation:globalSearch?'search':command,delivery})==='clarification')state.auditChain=chain;
          }catch{}
        }
        if(delivery==='delivered')await contexts.write(env.DB,r.key,r.revision,state,started);
      }
    }catch{
      // We cannot claim an exhaustive search if ANY permitted catalog failed.
      const answer={kind:'runtime-error',text:'I could not verify every permitted campaign against the current wiki release. Please try again or choose a campaign explicitly. '+WIKI,refs:[]};
      let delivery='failed';
      try{const response=await fetcher('https://discord.com/api/v10/webhooks/'+body.application_id+'/'+body.token+'/messages/@original',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:(enabled?auditNotice(env):'')+answer.text,allowed_mentions:{parse:[]}})});if(response.ok)delivery='delivered';}catch{}
      if(enabled)for(const campaign of permitted)try{
        const key=await contexts.keyFor({...scope,campaign}),id=await eventId(key,body.id);
        await questionLogger.write(env,{eventId:id,chainId:id,created,campaign,revision:null,command,opts,operation:'unknown',answer,delivery,control:false});
      }catch{}
    }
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
    const presentation=body.type===3&&typeof body.data?.custom_id==='string'?/^obpres:([wc]):([a-f0-9]{32}):(\d{1,4})$/.exec(body.data.custom_id):null;
    const pick=body.type===3&&typeof body.data?.custom_id==='string'?/^obpick:([wc]):([a-f0-9]{32}):([0-7])$/.exec(body.data.custom_id):null;
    const campaignPick=body.type===3&&typeof body.data?.custom_id==='string'?/^obcampaign:([a-f0-9]{32}):([wcb])$/.exec(body.data.custom_id):null;
    const feedback=parseFeedbackInteraction(body);
    if(!button&&!presentation&&!pick&&!campaignPick&&!feedback&&(body.type!==2||!names.has(body.data?.name)))return denied('Unsupported command.');
    if(!env.DISCORD_APPLICATION_ID||body.application_id!==env.DISCORD_APPLICATION_ID||!/^\d{16,22}$/.test(body.application_id)||!/^[-_A-Za-z0-9.]{16,512}$/.test(body.token||''))return denied('Application configuration mismatch.');
    const config=settings(env),guild=config[body.guild_id];
    if(!body.guild_id||!Object.hasOwn(config,body.guild_id)||!guild||!Object.hasOwn(guild,body.channel_id))return denied('Companion is not enabled in this channel.');
    if(!Array.isArray(body.data.options??[]))return denied('Invalid command options.');
    if(body.type===2&&body.data.name==='ob-help'){
      if((body.data.options||[]).length)return denied('Invalid help options.');
      const help=helpData(env,guild[body.channel_id],true);
      return help?json({type:4,data:help}):denied('No campaign is enabled in this channel.');
    }
    let opts=feedback?{campaign:feedback.campaign}:presentation?{question:'Page '+(Number(presentation[3])+1),campaign:presentation[1]==='w'?'Waterdeep':'Candlekeep'}:button?{question:'Page '+(Number(button[3])+1),campaign:button[1]==='w'?'Waterdeep':'Candlekeep'}:pick?{question:pick[3]==='6'?'something else':String(Number(pick[3])+1),campaign:pick[1]==='w'?'Waterdeep':'Candlekeep'}:Object.fromEntries((body.data.options||[]).map(o=>[o.name,o.value]));
    if(Object.entries(opts).some(([k,v])=>!['name','target','date','question','campaign','share','ai','renderer'].includes(k)||(k==='share'||k==='ai'?typeof v!=='boolean':typeof v!=='string'||v.length>400)))return denied('Invalid command options.');
    const permitted=permittedCampaigns(guild[body.channel_id]);
    if(!permitted.length)return denied('No campaign is enabled in this channel.');
    const filter=campaignFilter(opts,permitted);
    if(filter.error)return denied(filter.error);
    opts=filter.opts;
    if(campaignPick){opts.campaignChoice={nonce:campaignPick[1],campaign:({w:'Waterdeep',c:'Candlekeep',b:'both'})[campaignPick[2]]};if(permitted.length<2)return denied('This campaign choice is no longer available. Ask again.');}
    const campaign=campaignPick?null:filter.campaign||(permitted.length===1?permitted[0]:null);
    // A shared answer can only be rated by its original asker; confirmation
    // is always private, never a public edit or a conversation turn.
    if(feedback){
      if(!feedbackEnabled(env))return denied('Private feedback is unavailable. Nothing new was saved.');
      ctx.waitUntil(rate(body,env,feedback).catch(()=>{}));
      return json({type:5,data:{flags:64}});
    }
    // Standard slash replies are deferred immediately; work is bounded and
    // edited into the original response. Private unless player opts in.
    if(presentation){opts.presentationButton={nonce:presentation[2],index:Number(presentation[3])};
      // For a single private response, update the same message for a true
      // carousel. Shared or grouped cards stay intact; their page opens in
      // a separate private response. Discord signed message flags only.
      opts.presentationEdit=Number.isInteger(body.message?.flags)&&(body.message.flags&64)!==0&&typeof body.message.content==='string'&&!/\*\*(?:Results|Search results) by campaign\*\*/.test(body.message.content);
    }
    if(button)opts.pageButton={nonce:button[2],index:Number(button[3])};
    if(pick)opts.choiceButton={nonce:pick[2],index:Number(pick[3])};
    const order=/^\d{16,22}$/.test(body.id||'')?body.id:String(now());
    ctx.waitUntil((campaign?run(body,env,opts,campaign,order):runAcross(body,env,opts,permitted,order)).catch(()=>{}));
    return opts.presentationEdit?json({type:6}):json({type:5,data:opts.share===true?{}:{flags:64}});
  }};
}
export default createWorker();
