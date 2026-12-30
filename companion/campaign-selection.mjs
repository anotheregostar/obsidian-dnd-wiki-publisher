import {investigationIntent,safeInvestigationRoute} from './investigations.mjs';
import {normalize} from './engine.mjs';
const CAMPAIGNS=['Waterdeep','Candlekeep'];
export const permittedCampaigns=config=>[...new Set((Array.isArray(config)?config:[config]).filter(x=>CAMPAIGNS.includes(x)))];
// Campaign names as actual filters, not mere mentions ("Waterdeep" is also a
// place name). Existing explicit suffix grammar is preserved.
export function campaignFilter(opts,permitted){
  const q=String(opts.question||opts.name||'');
  const recognized=[];
  const both=/\s+(?:in|from|for|across)\s+(?:both campaigns|all campaigns|waterdeep and candlekeep|candlekeep and waterdeep)[?.!]?\s*$/i.test(q);
  const patterns=[/^\s*(waterdeep|candlekeep)\s*:\s*/i,/\b(?:in|from|for)\s+(waterdeep|candlekeep)\s+campaign\b/i,/\b(?:last|latest|previous|most recent)\s+(waterdeep|candlekeep)\s+session\b/i,/\b(?:in|from|for)\s+(waterdeep|candlekeep)[?.!]?\s*$/i];
  for(const p of patterns){const m=p.exec(q);if(m)recognized.push(CAMPAIGNS.find(x=>x.toLowerCase()===m[1].toLowerCase()));}
  if(opts.campaign)recognized.push(opts.campaign);
  const unique=[...new Set(recognized)];
  if(both&&unique.length||unique.length>1||unique.some(x=>!permitted.includes(x)))return {error:'That campaign is not enabled in this channel, or the supplied campaign filters conflict.'};
  const selected=unique[0];
  const cleaned=both?q.replace(/\s+(?:in|from|for|across)\s+(?:both campaigns|all campaigns|waterdeep and candlekeep|candlekeep and waterdeep)[?.!]?\s*$/i,''):selected?q.replace(/^\s*(?:waterdeep|candlekeep)\s*:\s*/i,'').replace(/\s+(?:in|from|for)\s+(?:waterdeep|candlekeep)\s+campaign\b/i,'').replace(/\s+(?:in|from|for)\s+(?:waterdeep|candlekeep)[?.!]?\s*$/i,''):q;
  return {campaign:selected||null,opts:{...opts,...(both?{allCampaigns:true}:{}),...(opts.question?{question:cleaned}:opts.name?{name:cleaned}:{})}};
}
export function isGlobalSearch(command,opts,engine,campaign){
 return command==='search'||command==='ask'&&engine.naturalRoute(opts.question||'',campaign).route?.intent==='search';
}
// A unique exact published entity match beats an unrelated keyword search, but
// not another exact candidate. Pronouns and free-text searches never qualify.
export function hasExactSubject(engine,campaign,command,opts){
 const q=String(opts.name||opts.question||'').trim();
 let route;
 if(command==='ask'){
   route=engine.naturalRoute(q,campaign).route;
   if(!route||['search','unavailable','missing-subject','topic-clarify'].includes(route.intent)||!route.name)return false;
 }else if(command==='who')route={intent:'describe',name:q,kinds:['npc','player','faction']};
 else if(command==='quest')route={intent:'describe',name:q,kinds:['quest']};
 else if(command==='relationships')route={intent:'relationships',name:q,target:opts.target||null};
 else if(command==='view')route={intent:'render-view',name:q,selector:opts.renderer||'catalogue'};
 else return false;
 if(!q||/^(?:it|him|her|they|them|that|this|the same one)$/i.test(route.name))return false;
 for(const slot of ['name','target']){
   if(!route[slot])continue;
   const match=engine.naturalChoose(route[slot],campaign,engine.routeKinds(route,slot));
   if(match.error||!['canonical','alias'].includes(match.match))return false;
 }
 return true;
}
export const meaningful=a=>!!a&&(a.kind==='lookup'||(a.refs||[]).length>0||['search-results','evidence','ai-assisted'].includes(a.kind));

// Only replay operations whose arguments can be reduced to public record IDs
// and a finite set of structured options. Never store a player's question.
import {safePresentationRoute} from './presentation.mjs';
import {validPage} from './renderer-catalogue.mjs';
import {safePlan} from './interpreter.mjs';
const additional=new Set(['quest-connections','relationship-history','quest-history','render-view','count','kind-list','quest-list','level-rank','first-session','party-name','session-clarify']);
const requiredName=new Set(['render-view']);
const noteId=/^n-[a-f0-9]{24}$/;
export function safeCampaignRoute(engine,campaign,route){
 if(!route||typeof route!=='object')return null;
 if(route.intent==='query-plan')return safePlan(engine,route,campaign);
 if(investigationIntent(route.intent))return safeInvestigationRoute(engine,campaign,route);
 if(route.intent==='campaign-pending'){
  if(!['name','target','date'].includes(route.slot)||!Array.isArray(route.choices)||route.choices.length<1||route.choices.length>6||route.choices.some(id=>engine.docs.get(id)?.campaign!==campaign)||!route.route||route.route.intent==='campaign-pending')return null;
  const substitute=route.slot==='date'?engine.docs.get(route.choices[0]).date:route.choices[0];
  if(!substitute)return null;
  const inner=safeCampaignRoute(engine,campaign,{...route.route,[route.slot]:substitute});
  if(!inner)return null;delete inner[route.slot];
  return {intent:'campaign-pending',slot:route.slot,choices:[...new Set(route.choices)],route:inner};
 }

 const regular=safePresentationRoute(engine,campaign,route);
 if(regular)return regular;
 if(!additional.has(route.intent))return null;
 const safe=engine.contextRoute(route);
 if(!safe||safe.intent!==route.intent)return null;
 if(requiredName.has(safe.intent)&&(!noteId.test(safe.name||'')||engine.docs.get(safe.name)?.campaign!==campaign||!safe.selector))return null;
 if(['count','kind-list'].includes(safe.intent)&&!safe.kind)return null;
 for(const slot of ['name','target'])if(route[slot]&&(!noteId.test(safe[slot]||'')||engine.docs.get(safe[slot])?.campaign!==campaign))return null;
 return safe;
}
export function campaignReplayRoute(engine,campaign,command,opts,answer){
 if(!answer||answer.restricted)return null;
 if(answer.kind==='ambiguous'&&answer.pending)return safeCampaignRoute(engine,campaign,{intent:'campaign-pending',slot:answer.pending.slot,route:answer.pending.route,choices:answer.pending.choices});
 if(answer.kind!=='lookup')return null;
 if(validPage(answer.page))return safeCampaignRoute(engine,campaign,{intent:'render-view',name:answer.page.docId,selector:answer.page.viewId});
 if(answer.followUp){const safe=safeCampaignRoute(engine,campaign,answer.followUp);if(safe)return safe;}
 let route;
 if(command==='recap')route={intent:'session',facet:'recap',date:opts.date||null};
 else if(command==='who'||command==='quest'){
  if(command==='quest'&&['active','completed'].includes(normalize(opts.name)))route={intent:'quest-list',status:normalize(opts.name)==='active'?'Active':'Completed'};
  else route={intent:'describe',explicit:true,name:opts.name,kinds:command==='who'?['npc','player','faction']:['quest']};
 }else if(command==='relationships')route={intent:'relationships',name:opts.name,target:opts.target};
 else if(command==='ask')route=engine.naturalRoute(opts.question||'',campaign).route;
 if(!route)return null;
 route={...route};for(const slot of ['name','target']){
  if(route[slot]&&!noteId.test(route[slot])){const a=engine.naturalChoose(route[slot],campaign,engine.routeKinds(route,slot));if(a.error)return null;route[slot]=a.d.id;}
 }
 return safeCampaignRoute(engine,campaign,route);
}
export function typedCampaignChoice(question){
 const q=normalize(question||'').replace(/^(?:the |for |in )/,'').replace(/ campaign$/,'');
 return q==='waterdeep'?'Waterdeep':q==='candlekeep'?'Candlekeep':/^(?:both|both campaigns|all|all campaigns)$/.test(q)?'both':null;
}
