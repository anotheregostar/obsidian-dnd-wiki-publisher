import {safePlan,restrictedQuestion} from './interpreter.mjs';
import {rendererPage,validPage,VIEW_ID} from './renderer-catalogue.mjs';
import {presentationPlan,presentationRoute,safePresentationRoute,validPresentationContext,pageInfo} from './presentation.mjs';
import {safeCampaignRoute} from './campaign-selection.mjs';
import {sessionDate} from './natural-language.mjs';
import {normalize,result,ref,words,hasPhrase} from './engine.mjs';
const PRONOUN=/^(?:it|him|her|he|she|they|them|his|its|their|that|that thing|that person|that item|that npc|that quest|the quest|this person|that location|this thing|this person|this item|this npc|this quest|this location|the same one|the same item)$/;
const CLEAR=/^(?:clear (?:my )?(?:context|conversation|memory)|forget (?:that|my context|our conversation)|reset(?: context| conversation)?)$/;
const YES=/^(?:yes|yeah|yep|correct|that one|thats right|that s right)$/;
const NO=/^(?:no|nope|neither|none of those|something else|someone else|other|another one|none)$/;
const LAST=/\b(?:then|that session|that day)\b/;
const SUPPORTED=new Set(['quest-connections','relationship-history','quest-history','interaction-history','query-plan','field','status','section','describe','holder','where','encounter','relationships','journal','inventory','members','session','images','location-people','last-contact','visit','profile-view','graph','map','catchup','acquired','topic-clarify','render-view','former-name','profile-role','item-charges','item-profile-holder','attendance','identity-aliases']);
const ids=(engine,campaign,x)=>[...new Set((Array.isArray(x)?x:[]).filter(id=>engine.docs.get(id)?.campaign===campaign))].slice(0,6);
function clarify(engine,choices,text='Which subject did you mean?'){
  return result(text+'\n'+choices.map((id,i)=>(i+1)+'. '+engine.docs.get(id).title).join('\n')+'\nReply with the number, name, or another clue.',choices.map(id=>ref(engine.docs.get(id))),'ambiguous',{choices});
}
function choiceIndex(text,choices,engine){
  if(YES.test(text))return choices.length===1?0:-1;
  const numeric=/^(?:option |number |the )?([1-6])(?:st|nd|rd|th)?(?: one)?$/.exec(text);
  if(numeric)return +numeric[1]-1;
  const ordinal=['first','second','third','fourth','fifth','sixth'].findIndex(x=>new RegExp('^(?:the )?'+x+'(?: one)?$').test(text));
  if(ordinal>=0)return ordinal;
  const fragment=text.replace(/^(?:the|a|an) /,'');
  const canonical=choices.map((id,i)=>normalize(engine.docs.get(id).title)===fragment?i:-1).filter(i=>i>=0);
  if(canonical.length===1)return canonical[0];
  const matches=choices.map((id,i)=>{
    const d=engine.docs.get(id);
    return [d.title,...d.aliases,...(engine.curatedAliases.get(id)||[])].some(n=>[text,fragment].includes(normalize(n)))||hasPhrase(normalize(d.title),fragment)&&fragment.length>=4?i:-1;
  }).filter(i=>i>=0);
  return matches.length===1?matches[0]:-1;
}
function isChoiceText(text){return YES.test(text)||NO.test(text)||/^(?:option |number |the )?(?:[1-6]|first|second|third|fourth|fifth|sixth)(?:st|nd|rd|th)?(?: one)?$/.test(text);}
function sanitizeRoute(engine,route,campaign){
  if(!route||!SUPPORTED.has(route.intent))return null;
  if(route.intent==='query-plan')return safePlan(engine,route,campaign);
  const safe=engine.contextRoute(route);
  for(const slot of ['name','target'])if(safe[slot]&&engine.docs.get(safe[slot])?.campaign!==campaign)delete safe[slot];
  return safe;
}
function nextState(engine,campaign,answer){
  if(validPage(answer.page)&&engine.docs.get(answer.page.docId)?.campaign===campaign){
    if(!/^[a-f0-9]{32}$/.test(answer.page.nonce||''))answer.page.nonce=crypto.randomUUID().replace(/-/g,'');
    answer.page.campaign=campaign;
    return {subjects:[answer.page.docId],route:sanitizeRoute(engine,answer.followUp,campaign),pending:null,pageContext:{docId:answer.page.docId,viewId:answer.page.viewId,index:answer.page.index,total:answer.page.total,nonce:answer.page.nonce}};
  }
  if(answer.rendererChoice&&engine.docs.get(answer.rendererChoice.docId)?.campaign===campaign){
    const choices=(answer.rendererChoice.viewIds||[]).filter(x=>VIEW_ID.test(x)).slice(0,6);
    if(choices.length)return {subjects:[answer.rendererChoice.docId],route:null,pending:null,rendererChoice:{docId:answer.rendererChoice.docId,viewIds:choices}};
  }
  if(answer.pending){
    const p=answer.pending,choices=ids(engine,campaign,p.choices),route=sanitizeRoute(engine,p.route,campaign);
    if(route&&['name','target','date','topic'].includes(p.slot)&& (choices.length||p.slot==='name'||p.slot==='target'||p.slot==='topic'))return {subjects:[],route:null,pending:{slot:p.slot,route,choices}};
  }
  const subjects=ids(engine,campaign,answer.subjects);
  const route=sanitizeRoute(engine,answer.followUp,campaign);
  return subjects.length?{subjects,route,pending:null}:null;
}
function finish(engine,campaign,answer,meta={}){return {answer,state:nextState(engine,campaign,answer),...meta}}
// All presentation surfaces receive the same paragraph-preserving values.
// Split exceptionally long *single* prose lines at real sentence boundaries,
// without changing the wording, existing bullets or source paragraph breaks.
const sentenceSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
export function readableText(value){
 if(typeof value!=='string'||!sentenceSegmenter)return value;
 return value.replace(/\r\n?/g,'\n').split('\n').map(line=>{
  if(line.length<320||/^\s*(?:•|[-*] |[☐☑☒✓✔]|\d+\.)/.test(line))return line;
  const sentences=[...sentenceSegmenter.segment(line)].map(x=>x.segment.trim()).filter(Boolean);
  if(sentences.length<3)return line;
  const paragraphs=[];let curr='';
  for(const sentence of sentences){
   if(curr&&curr.length+sentence.length>275){paragraphs.push(curr);curr='';}
   curr+=(curr?' ':'')+sentence;
  }
  if(curr)paragraphs.push(curr);
  return paragraphs.join('\n\n');
 }).join('\n');
}
function formatVisibleAnswer(a){
 if(!a)return;
 a.text=readableText(a.text);if(a.presentationProse)a.presentationProse=readableText(a.presentationProse);
 for(const part of a.parts||[])part.text=readableText(part.text);
 // Avoid modifying renderer page values after their explicit pagination plan;
 // all other profile/renderer fields get the same readable layout.
 if(a.profile){a.profile.summary=readableText(a.profile.summary);for(const f of a.profile.fields||[])f.value=readableText(f.value);}
 if(!a.page)for(const r of a.cards?.records||[])for(const f of r.fields||[])f.value=readableText(f.value);
}
export async function answerConversation(engine,command,options,previous=null){
  // Presentation controls are scoped to this player's current wiki revision.
  // Rebuild from the safe structured route; never store player question text,
  // HTML, answer payloads, or arbitrary user-provided URLs in the context.
  const campaign=engine.scope(options.campaign),button=options.presentationButton,text=normalize(options.question||'');
  const prior=previous?.presentationContext,typed=/^(?:next(?: page| image| picture)?|previous(?: page| image| picture)?|prev(?: page| image| picture)?|page \d+|image \d+)$/.test(text);
  if(button||command==='ask'&&typed&&prior){
    const route=campaign&&validPresentationContext(prior)?safePresentationRoute(engine,campaign,prior.route):null;
    if(!route||button&&button.nonce!==prior.nonce)return {answer:result('This page or gallery expired or belongs to another player. Ask for it again.',[],'invalid'),state:previous,control:true};
    const index=button?button.index:/^(?:page|image) \d+$/.test(text)?Number(text.split(' ')[1])-1:/^(?:previous|prev)/.test(text)?prior.index-1:prior.index+1;
    if(!Number.isInteger(index)||index<0||index>=prior.total)return {answer:result('That page is outside the available range. Use Previous or Next.',[],'invalid'),state:previous,control:true};
    const a=await engine.resolveNatural(route,campaign,'');formatVisibleAnswer(a);const plan=presentationPlan(a);
    if(!plan||plan.kind!==prior.kind||plan.pages.length!==prior.total)return {answer:result('This view has changed. Ask for it again.',[],'invalid'),state:null,control:true};
    const context={...prior,index};
    return {answer:pageInfo(a,context,campaign),state:{...(nextState(engine,campaign,a)||{subjects:previous?.subjects||[],route:null,pending:null}),presentationContext:context},control:true};
  }
  // Choices work as text in every client, and as nonce-bound buttons in
  // Discord. Old/shared buttons cannot resolve a different player's turn.
  if(options.choiceButton){
    const p=previous?.pending,b=options.choiceButton,c=engine.scope(options.campaign);
    if(!p||!c||p.nonce!==b.nonce||!['name','target','date'].includes(p.slot)||!/^([a-f0-9]{32})$/.test(p.nonce||'')||!Number.isInteger(b.index)||b.index<0||b.index>7||b.index===7&&(p.slot!=='name'||p.route?.intent!=='describe'||p.choices.length!==2)||b.index<6&&b.index>=p.choices.length||p.choices.some(id=>engine.docs.get(id)?.campaign!==c))
      return {answer:result('This clarification expired or belongs to another player. Ask the question again.',[],'invalid'),state:previous,control:true};
    command='ask';options={...options,question:b.index===7?'both':b.index===6?'something else':String(b.index+1)};
  }
  const out=await converse(engine,command,options,previous);
  formatVisibleAnswer(out.answer);
  const p=out.state?.pending,c=engine.scope(options.campaign);
  if(p&&c&&['name','target','date'].includes(p.slot)&&p.choices?.length){
    p.nonce=crypto.randomUUID().replace(/-/g,'');
    out.answer.choices=p.choices;
    out.answer.clarification={nonce:p.nonce,campaign:c,slot:p.slot,allowBoth:p.slot==='name'&&p.route?.intent==='describe'&&p.choices.length===2};
  }
  const plan=presentationPlan(out.answer);
  if(c&&plan&&plan.pages.length>1&&plan.pages.length<=1000){
    const route=presentationRoute(engine,c,out.answer,command,options)||safePresentationRoute(engine,c,options.campaignRoute);
    if(route){const context={kind:plan.kind,route,index:0,total:plan.pages.length,nonce:crypto.randomUUID().replace(/-/g,'')};out.state={...(out.state||{subjects:[],route:null,pending:null}),presentationContext:context};pageInfo(out.answer,context,c);}
  }
  return out;
}
async function converse(engine,command,options,previous=null){
  const campaign=engine.scope(options.campaign),question=String(options.question||options.name||'').trim();
  const restrictedText=normalize(question+' '+(options.renderer||''));
  if(/\b(?:dm|gm|game master) (?:summary|summaries|only notes|notes|prep|preparation|plans)\b|\b(?:unpublished transcript|raw transcript)\b/.test(restrictedText)||command==='view'&&[normalize(options.name),normalize(options.renderer)].some(x=>['dm','gm','game master'].includes(x)))return {answer:{...result('DM summaries and private notes are not available in Companion’s player-only index. Try /recap or /view for the published player session summary.',[],'not-found'),restricted:true},state:null,control:true};
  if(restrictedQuestion(question+' '+(options.renderer||'')))return {answer:{...result('That information is not available in Companion’s published player records.',[],'not-found'),restricted:true},state:null,control:true};
  if(!campaign)return finish(engine,campaign,await engine.answer(command,options));
  if(options.campaignRoute){const route=safeCampaignRoute(engine,campaign,options.campaignRoute);if(!route)return {answer:result('That campaign choice expired. Ask the question again.',[],'invalid'),state:null,control:true};if(route.intent==='campaign-pending'){const answer=clarify(engine,route.choices);answer.pending={slot:route.slot,route:route.route,choices:route.choices};return finish(engine,campaign,answer,{continuation:true});}return finish(engine,campaign,await engine.resolveNatural(route,campaign,''),{continuation:true});}
  const text=normalize(question),known=ids(engine,campaign,previous?.subjects);
  const label=id=>engine.docs.get(id).title;
  if(command==='ask'&&CLEAR.test(text))return {answer:result('Cleared your short-lived campaign question context. This does not delete any private diagnostic log.'),state:null,control:true,...(previous?.auditChain?{continuation:true,declined:true}:{})};
  if(command==='ask'){
    const page=previous?.pageContext,button=options.pageButton,typed=/^(?:next(?: page)?|previous(?: page)?|prev(?: page)?|page \d+)$/.test(text);
    if(button||typed&&page){
      const valid=validPage(page)&&engine.docs.get(page.docId)?.campaign===campaign&&/^[a-f0-9]{32}$/.test(page.nonce||'');
      if(!valid||button&&button.nonce!==page.nonce)return {answer:result('This renderer page expired or belongs to another player. Ask for the renderer again.',[],'invalid'),state:previous,control:true};
      const target=button?button.index:/^page /.test(text)?Number(text.slice(5))-1:/^(?:previous|prev)/.test(text)?page.index-1:page.index+1;
      if(!Number.isInteger(target)||target<0||target>=page.total)return {answer:result('That is outside the available renderer pages. Choose a numbered page or use Next/Previous.',[],'invalid'),state:previous,control:true};
      return finish(engine,campaign,await rendererPage(engine,campaign,page.docId,page.viewId,target,page.nonce),{control:true});
    }
    if(button)return {answer:result('This renderer page expired. Ask for the renderer again.',[],'invalid'),state:null,control:true};
    if(previous?.rendererChoice){
      const {docId,viewIds}=previous.rendererChoice,d=engine.docs.get(docId);
      if(d?.campaign===campaign&&Array.isArray(viewIds)){
        const doc=await engine.fullDocument(d);
        const options=viewIds.filter(id=>VIEW_ID.test(id)&&doc.views?.some(v=>v.id===id));
        if(NO.test(text))return {answer:result('No problem. Ask for another renderer when ready.',[],'not-found'),state:null,continuation:true,declined:true};
        const number=/^(?:option |number |the )?([1-6])$/.exec(text);
        const exact=options.filter(id=>{const v=doc.views.find(v=>v.id===id);return [normalize(v.heading),normalize(v.heading.split(' / ').at(-1))].includes(text);});
        const selected=number?options[+number[1]-1]:exact.length===1?exact[0]:null;
        if(selected)return finish(engine,campaign,await rendererPage(engine,campaign,docId,selected,0),{continuation:true});
        if(isChoiceText(text))return {answer:result('Choose a renderer by number or exact heading.',[],'ambiguous'),state:previous,continuation:true};
      }
    }
  }
  // A reply to a numbered clarification repeats the original typed operation.
  // Pending state contains no utterance text, just permitted ids and operation fields.
  if(command==='ask'&&previous?.pending){
    const pending=previous.pending,choices=ids(engine,campaign,pending.choices),route=sanitizeRoute(engine,pending.route,campaign);
    if(route&&(choices.length||pending.slot==='name'||pending.slot==='target'||pending.slot==='topic')){
      if(NO.test(text)){
        if(['name','target'].includes(pending.slot))return {answer:result('What else do you remember? Give me a different name, description, location, or other clue. I’ll keep your original question in mind.',[],'ambiguous'),state:{subjects:[],route:null,pending:{slot:pending.slot,route,choices:[]}},continuation:true};
        return {answer:result('No problem. Ask again with the name you meant.',[],'not-found'),state:null,continuation:true,declined:true};
      }
      if(text==='both'&&pending.slot==='name'&&route.intent==='describe'&&choices.length===2){
        const answers=await Promise.all(choices.map(name=>engine.resolveNatural({...route,name},campaign,'')));
        const refs=answers.flatMap(a=>a.refs||[]),body=answers.map(a=>a.text).join('\n\n');
        return finish(engine,campaign,result(body,refs,answers.every(a=>a.kind==='lookup')?'lookup':'not-found',{parts:answers.map(a=>({text:a.text,refs:a.refs,kind:a.kind})),subjects:choices}),{continuation:true});
      }
      const choice=choiceIndex(text,choices,engine);
      const incoming=engine.naturalRoute(question,campaign);
      if(incoming.error)return finish(engine,campaign,incoming.error);
      if(pending.slot==='topic'){
        const allowed={contacts:['handoff:meetings','session:npcs'],quests:['quest-cards:','quest-list:'],rewards:['reward-review:','session:loot'],items:['item-holders:','inventory:']};
        const ir=incoming.route,operation=ir?ir.intent+':'+(ir.facet||''):'';
        if((allowed[route.facet]||[]).includes(operation))return finish(engine,campaign,await engine.resolveNatural(ir,campaign,question),{continuation:true});
        // A completely different new question is not the resolution of this
        // clarification. Let the normal parser handle it below.
      }
      if(pending.slot==='date'){
        const month=/^(?:the )?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?: (\d{4}))?(?: session)?$/.exec(text);
        if(month){
          const number=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(month[1].slice(0,3))+1;
          const ds=[...engine.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='sessionsummary'&&d.date&&+d.date.slice(5,7)===number&&(!month[2]||d.date.slice(0,4)===month[2])).sort((a,b)=>b.date.localeCompare(a.date));
          if(ds.length===1){route.date=ds[0].date;return finish(engine,campaign,await engine.resolveNatural(route,campaign,question),{continuation:true});}
          if(ds.length>1){const candidates=ds.slice(0,6).map(d=>d.id);return {answer:clarify(engine,candidates,'Which of these sessions did you mean?'),state:{subjects:[],route:null,pending:{slot:'date',route,choices:candidates}},continuation:true};}
          return {answer:clarify(engine,choices,'I couldn’t find a published session for that month. Which date did you mean?'),state:{subjects:[],route:null,pending:{slot:'date',route,choices}},continuation:true};
        }
        if(sessionDate(text)){
          route.date=text;
          const answer=await engine.resolveNatural(route,campaign,question);
          return finish(engine,campaign,answer,{continuation:true});
        }
      }
      if(['name','target'].includes(pending.slot)&&!incoming.route&&!isChoiceText(text)&&text&&choice<0){
        const slot=pending.slot;
        const named=engine.naturalChoose(text.replace(/^(?:the|a|an) /,''),campaign,engine.routeKinds(route,slot));
        // An exact new name is a legitimate answer even when not offered.
        if(!named.error&&['canonical','alias','fuzzy'].includes(named.match)){
          route[slot]=named.d.id;
          return finish(engine,campaign,await engine.resolveNatural(route,campaign,question),{continuation:true});
        }
        if(named.error?.choices?.length){
          return {answer:named.error,state:{subjects:[],route:null,pending:{slot,route,choices:named.error.choices}},continuation:true};
        }
        const clue=text.replace(/^(?:it was|it s|i mean|i meant) /,'').replace(/^(?:the )?(?:one|guy|man|woman|person|item|thing) (?:with|wearing|who had|who was wearing|who said|who told us|that|which) /,'').replace(/^(?:the |a |an )/,'').replace(/^(?:one|thing|item|guy|person) /,'').replace(/ (?:one|thing|item|guy|person)$/,'').trim();
        const proposed=await engine.clarifySubject(clue,campaign,route,slot,choices);
        if(proposed)return finish(engine,campaign,proposed,{continuation:true});
        return {answer:choices.length?clarify(engine,choices,'I couldn’t match that clue reliably. Which record did you mean?'):result('I couldn’t find a convincing match for that clue. Can you give me a different name or description?',[],'ambiguous'),state:{subjects:[],route:null,pending:{slot,route,choices}},continuation:true};
      }
      if(choice>=0&&choice<choices.length){
        const selected=choices[choice];route[pending.slot]=pending.slot==='date'?engine.docs.get(selected).date:selected;
        const answer=await engine.resolveNatural(route,campaign);
        answer.text='Confirmed: '+label(selected)+'.\n'+answer.text;
        return finish(engine,campaign,answer,{continuation:true});
      }
      if(pending.slot!=='topic'&&isChoiceText(text))return {answer:choices.length?clarify(engine,choices,'Please choose one of these records.'):result('Please give me the name you meant.',[],'ambiguous'),state:{subjects:[],route:null,pending:{...pending,route,choices}},continuation:true};
    }
  }
  if(command==='ask'&&isChoiceText(text))return {answer:result('There is no recent question waiting for clarification. Please include the name.',[],'not-found'),state:null};
  if(command==='ask'){
    const parsed=engine.naturalRoute(question,campaign);
    if(parsed.error)return finish(engine,campaign,parsed.error);
    let route=parsed.route;
    if(route?.intent==='render-view'&&!route.name&&known.length===1&&engine.routeKinds(route,'name')?.includes(engine.docs.get(known[0]).kind))return finish(engine,campaign,await engine.resolveNatural({...route,name:known[0]},campaign,question),{continuation:!!previous?.auditChain});
    if(route?.intent==='missing-subject'&&known.length===1){
      const next={intent:route.operation,name:known[0],...(route.facet?{facet:route.facet}:{})};
      const kinds=engine.routeKinds(next,'name');
      if(!kinds||kinds.includes(engine.docs.get(known[0]).kind))return finish(engine,campaign,await engine.resolveNatural(next,campaign,question),{continuation:!!previous?.auditChain});
    }
    if(!route&&known.length===1){
      const d=engine.docs.get(known[0]);
      const follow={status:{intent:'status'},history:{intent:'section',section:'history',kinds:['npc','player','item','location','faction']},pictures:{intent:'images'},artwork:{intent:'images'},location:{intent:'where'},relationships:{intent:'relationships'},timeline:{intent:'profile-view',facet:'timeline'},journals:{intent:'profile-view',facet:'journals'},powers:{intent:'section',section:'abilities',kinds:['item']}};
      if(Object.hasOwn(follow,text))route={...follow[text],name:d.id};
      if(route){const a=await engine.resolveNatural(route,campaign,question);return finish(engine,campaign,a,{continuation:!!previous?.auditChain});}
    }
    if(!route&&text.split(' ').length<=6){
      const a=engine.naturalChoose(text,campaign,['npc','player','item','quest','location','event','faction']);
      if(!a.error&&['canonical','alias'].includes(a.match))return {answer:result('What would you like to know about '+a.d.title+'? For example: status, history, location, relationships, or artwork.',[ref(a.d)],'ambiguous'),state:{subjects:[a.d.id],route:null,pending:null}};
    }
    const whatAbout=/^(?:what about|how about|and) (.+)$/.exec(text);
    if(whatAbout&&!['name','target'].some(k=>PRONOUN.test(normalize(route?.[k]||'')))){
      const prior=sanitizeRoute(engine,previous?.route,campaign);
      if(!prior||!prior.name||known.length!==1||prior.target){
        const choice=engine.naturalChoose(whatAbout[1],campaign,['npc','player','item','quest','location','event','faction']);
        if(!choice.error)return {answer:result('What would you like to know about '+choice.d.title+'? For example: status, history, location, relationships, or artwork.',[ref(choice.d)],'ambiguous'),state:{subjects:[choice.d.id],route:null,pending:null}};
        return finish(engine,campaign,choice.error);
      }
      const match=engine.naturalChoose(whatAbout[1],campaign,engine.routeKinds(prior,'name'));
      if(match.error?.kind==='not-found'){
        const other=engine.naturalChoose(whatAbout[1],campaign,['npc','player','item','quest','location','event','faction']);
        if(!other.error)return {answer:result('What would you like to know about '+other.d.title+'? The previous question concerns a different kind of record.',[ref(other.d)],'ambiguous'),state:{subjects:[other.d.id],route:null,pending:null}};
      }
      route={...prior,name:whatAbout[1]};
      const answer=await engine.resolveNatural(route,campaign,question);
      return finish(engine,campaign,answer);
    }
    // Session follow-up: recover an exact published date, not a guessed year.
    if(known.length===1&&engine.docs.get(known[0]).kind==='sessionsummary'&&LAST.test(text)){
      const d=engine.docs.get(known[0]);const q=question.replace(/\b(?:then|that session|that day)\b/i,'on '+d.date);
      const next=engine.naturalRoute(q,campaign);
      if(next.route?.intent==='session'){const a=await engine.resolveNatural(next.route,campaign,q);return finish(engine,campaign,a);}
    }
    const slots=route?['name','target'].filter(k=>PRONOUN.test(normalize(route[k]||''))):[];
    if(slots.length){
      if(slots.length!==1)return {answer:result('Please name both subjects so I don’t assume the wrong relationship.',[],'not-found'),state:null};
      if(known.length!==1){
        if(known.length>1){const candidates=known.filter(id=>engine.routeKinds(route,slots[0])?.includes(engine.docs.get(id).kind)??true);
          if(candidates.length===1){route={...route,[slots[0]]:candidates[0]};}
          else{
            const options=candidates.length?candidates:known;
            const pendingRoute={...route};delete pendingRoute[slots[0]];
            const safe=sanitizeRoute(engine,pendingRoute,campaign);
            if(!safe)return {answer:clarify(engine,options),state:null};
            return {answer:clarify(engine,options),state:{subjects:[],route:null,pending:{slot:slots[0],route:safe,choices:options}}};
          }
        }else{
          const safe=sanitizeRoute(engine,route,campaign);
          return {answer:result('Which person, item or quest do you mean? I don’t have a recent subject in this channel. Reply with the name.',[],'not-found'),state:safe?{subjects:[],route:null,pending:{slot:slots[0],route:safe,choices:[]}}:null};
        }
      }else if(slots.length!==1){
        return {answer:result('Please name both subjects so I don’t assume the wrong relationship.',[],'not-found'),state:null};
      }else{
        const kinds=engine.routeKinds(route,slots[0]);
        if(kinds&&!kinds.includes(engine.docs.get(known[0]).kind))return {answer:result('My previous subject was '+label(known[0])+'. Which '+(kinds.length===1?kinds[0]:'record')+' do you mean?',[],'not-found'),state:null};
        route={...route,[slots[0]]:known[0]};
      }
      const a=await engine.resolveNatural(route,campaign,question);
      a.text='Following up on '+label(route[slots[0]])+'.\n'+a.text;
      return finish(engine,campaign,a,{continuation:!!previous?.auditChain});
    }
    // Don't search broad words like "thing" or "it" as if they were names.
    if(!route&&/\b(?:that thing|that item|that person|this thing|this item|this person|the same one|that guy|that woman)\b/.test(text))return {answer:result('Which record do you mean? Name the person, item, event or quest.',[],'not-found'),state:null};
  }
  return finish(engine,campaign,await engine.answer(command,options));
}
export const CONTEXT_TTL_MS=10*60*1000;
export function createContextStore({clock=()=>Date.now(),ttl=CONTEXT_TTL_MS,maxEntries=256}={}){
  const memory=new Map();
  function prune(){const now=clock();for(const [k,v] of memory)if(v.expires<=now)memory.delete(k);}
  async function keyFor(scope){
    if(!scope||!/^\d{16,22}$/.test(scope.user||'')||!/^\d{16,22}$/.test(scope.guild||'')||!/^\d{16,22}$/.test(scope.channel||'')||!['Waterdeep','Candlekeep','CampaignChoice'].includes(scope.campaign))return null;
    const data=new TextEncoder().encode([scope.guild,scope.channel,scope.user,scope.campaign].join('|'));
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  return {
    async read(db,key,revision){
      if(!key)return null;prune();
      if(db){
        try{
          const row=await db.prepare('SELECT revision,state,expires,updated FROM companion_context WHERE scope=?1 AND expires>?2').bind(key,clock()).first();
          if(row){if(row.revision!==revision)return null;return JSON.parse(row.state);}
          return null;
        }catch{/* Fallback only to this isolate's bounded memory if migration is unavailable. */}
      }
      const row=memory.get(key);
      return row&&row.revision===revision?row.state:null;
    },
    async write(db,key,revision,state,started){
      if(!key)return;
      started=String(started).padStart(22,'0');
      prune();const expires=clock()+ttl;const old=memory.get(key);const value={revision,state,expires,updated:started};
      // Persist a null tombstone rather than resurrect a prior subject if an older
      // asynchronous interaction finishes after a later clear or question.
      if(!old||old.updated<=started){if(memory.size>=maxEntries&&!memory.has(key))memory.delete(memory.keys().next().value);memory.set(key,value);}
      if(db){
        try{
          await db.prepare('INSERT INTO companion_context(scope,revision,state,expires,updated) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(scope) DO UPDATE SET revision=excluded.revision,state=excluded.state,expires=excluded.expires,updated=excluded.updated WHERE companion_context.updated<=excluded.updated').bind(key,revision,JSON.stringify(state),expires,started).run();
        }catch{/* Do not expose storage errors or raw player details. */}
      }
    },
    async cleanup(db){prune();if(db)try{await db.prepare('DELETE FROM companion_context WHERE expires<=?1').bind(clock()).run();}catch{}},
    keyFor,
  };
}
