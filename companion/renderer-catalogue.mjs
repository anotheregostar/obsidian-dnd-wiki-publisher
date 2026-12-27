// One shared query and display path for public wiki renderer records.
// The catalogue is generated from visible rendered HTML, not raw vault notes.
import {normalize,result,ref} from './engine.mjs';
import {sessionDate} from './natural-language.mjs';
export const VIEW_ID=/^(?:catalogue|infobox|overview|heading-\d+|read-section-\d+)(?:-group-\d+)?$/;
const KINDS=['npc','player','quest','event','location','item','faction','chapter','sessionsummary','longsummary','playersummary','campaignhub','partydashboard'];
const ALIASES={
 'renderer catalogue':['catalogue'],'renderer':['catalogue'],'renderers':['catalogue'],'view':['catalogue'],'views':['catalogue'],'all views':['catalogue'],'sections':['catalogue'],'all renderers':['catalogue'],
 'infobox':['infobox'],'profile':['character profile','current overview','infobox'],'overview':['current overview','character overview','chapter overview','campaign overview','overview','summary'],
 'quest checklist':['objective checklist'],'checklist':['objective checklist'],'objectives':['objective checklist','objectives progress'],'objective checklist':['objective checklist'],
 'quest progress':['objectives progress','significant quest activity'],'next steps':['next steps','recorded next steps','what i m thinking about next'],
 'quest activity':['significant quest activity'],'quest history':['narrative history','significant quest activity'],'quest rewards':['quest rewards'],'promised rewards':['promised'],'received rewards':['received'],
 'quest discoveries':['key information discoveries'],'quest involvement':['quest involvement','npc pc involvement'],
 'npc overview':['current overview'],'npc status':['current status'],'appearance':['appearance and personality','character profile'],'appearance and personality':['appearance and personality'],
 'quotes':['recorded quotes','notable quotes'],'abilities':['abilities','abilities and skills','abilities and properties'],'properties':['properties'],'inventory':['inventory and assets','current state'],'current state':['current state'],
 'item history':['history lore','significant activity'],'item activity':['significant activity'],'powers':['abilities and properties','abilities','properties'],'history':['history lore','narrative history','historical source references'],'item properties':['properties'],'stored holders':['earlier recorded holders undated','current state'],
 'relationships':['relationships','recorded directional relationships','relationships toward this character','character profile relationships','faction relationships'],
 'relationship graph':['graph'],'relationship network':['graph'],'directional relationships':['recorded directional relationships'],
 'npc encounters':['events and interactions'],'encounters':['events and interactions'],'events and interactions':['events and interactions'],'location events':['events interactions'],
 'location history':['history lore'],'location discoveries':['player discoveries'],'physical features':['physical features'],'points of interest':['points of interest'],'sensory details':['sensory details'],
 'faction activity':['significant faction activity'],'faction membership':['membership and affiliations'],'members':['known members faction note','membership and affiliations'],
 'faction roles':['npc pc involvement'],'event participants':['npc pc involvement'],'participants':['npc pc involvement'],'event timeline':['event timeline'],'event consequences':['consequences and significance'],'event summary':['event summary'],'hooks':['hooks and threads','plot hooks'],
 'timeline':['timeline summary','event timeline','chronological session timeline'],'pc timeline':['timeline summary'],'npc timeline':['timeline summary'],'session timeline':['chronological session timeline'],'key events':['key events'],'highlights':['session highlights'],'session highlights':['session highlights'],
 'loot':['items and loot new or significant'],'quest updates':['quest updates'],'faction changes':['faction changes'],'decisions':['decisions consequences'],'unresolved threads':['unresolved threads'],'clues':['clues mysteries unanswered questions','information lore secrets hints'],
 'session overview':['1 session overview','overview'],'session summary':['prose summary','longform narrative summary'],'long summary':['longform narrative summary'],
 'chapter overview':['chapter overview'],'chapter sessions':['sessions and progression'],'chapter scenes':['significant scenes'],'major events':['major events'],'chapter quests':['quest developments'],'discoveries':['recorded discoveries','player discoveries','key information discoveries'],'chapter locations':['locations visited'],'chapter end state':['chapter end state'],
 'journals':['player journals'],'journal entries':['player journals'],'player journals':['player journals'],'journal':['player journal entry'],'memorable moments':['memorable moments'],'notable quotes':['notable quotes'],'character changes':['what changed for me'],'backstory':['character profile','character overview'],
 'party roster':['current party','the adventurers'],'roster':['current party','the adventurers'],'party details':['current party','the adventurers'],'campaign journal':['campaign journal'],'recent sessions':['recent sessions','campaign journal'],'chapters':['chapters'],'recent campaign activity':['recent campaign activity'],'recent quests':['recent quests'],'recent items':['recent items'],'recent events':['recent events'],
 'campaign dashboard':['catalogue'],'party dashboard':['catalogue'],'vault hub':['catalogue'],'artwork':['images'],'pictures':['images'],'images':['images']
};
const SUBJECT_KIND={'objective checklist':['quest'],'quest checklist':['quest'],'quest progress':['quest'],'quest activity':['quest'],'quest rewards':['quest'],'promised rewards':['quest'],'received rewards':['quest'],'npc overview':['npc'],'npc timeline':['npc'],'pc timeline':['player'],'location events':['location'],'location discoveries':['location'],'item properties':['item'],'item activity':['item'],'stored holders':['item'],'faction membership':['faction'],'faction activity':['faction'],'event participants':['event'],'event timeline':['event'],'chapter sessions':['chapter'],'chapter scenes':['chapter'],'chapter quests':['chapter'],'chapter locations':['chapter'],'journal entries':['player'],'player journals':['player'],'recent quests':['partydashboard'],'recent items':['partydashboard'],'recent events':['partydashboard'],'recent campaign activity':['partydashboard'],'campaign journal':['campaignhub'],'party roster':['partydashboard','campaignhub'],'party details':['partydashboard','campaignhub']};
const headingKey=s=>normalize(s).replace(/^\d+ /,'').replace(/\s+and\s+/g,' ').trim();
const phrase=(a,b)=>(' '+a+' ').includes(' '+b+' ');
const own=(o,k)=>Object.hasOwn(o,k);
let aliasMap;const aliasesFor=()=>aliasMap??=new Map(Object.entries(ALIASES).map(([k,v])=>[headingKey(k),v.map(headingKey)]));
const clean=s=>String(s||'').replace(/^(?:the|a|an) /,'').trim();
export function safeSelector(s){
 const k=headingKey(s);return aliasesFor().has(k)?k:VIEW_ID.test(s||'')?s:null;
}
export function routeKindsForRenderer(route){return SUBJECT_KIND[headingKey(route.selector)]||KINDS;}
export function parseRendererQuestion(raw){
 const q=normalize(raw).replace(/^(?:please |can you |could you |would you |hey obelisk )+/,'').replace(/ please$/,'');
 let m;
 if(/^(?:show(?: me| us)?|open|display|pull up) (?:the |our )?(?:campaign|waterdeep campaign|candlekeep campaign) (?:dashboard|hub)$/.test(q))return {intent:'render-view',name:q.includes('candlekeep')?'Candlekeep Campaign Hub':q.includes('waterdeep')?'Waterdeep Campaign Hub':'campaign dashboard',selector:'catalogue'};
 if(/^(?:show(?: me| us)?|open|display|pull up) (?:the |our )?(?:party dashboard|party hub|vault hub)$/.test(q))return {intent:'render-view',name:q.includes('vault')?'campaign dashboard':'party dashboard',selector:'catalogue'};
 if(/^(?:show(?: me| us)?|list|display) (?:our |the )?(?:recent quests|recent items|recent events|recent campaign activity|party roster|party details|recent sessions)$/.test(q))return {intent:'render-view',name:'party dashboard',selector:clean(q.replace(/^(?:show(?: me| us)?|list|display) /,'').replace(/^our /,''))};
 m=/^(?:what (?:renderers|views|sections) (?:does|do) (.+?) have|(?:show(?: me| us)?|list|display) (?:the )?(?:all renderers|renderers|views|sections|renderer catalogue) (?:for|of|on) (.+))$/.exec(q);
 if(m)return {intent:'render-view',name:clean(m[1]||m[2]),selector:'catalogue'};
 m=/^(?:show(?: me| us)?|list|display|pull up|open) (.+?) s (.+?)(?: renderer| view)?$/.exec(q);
 if(m&&m[2].length<=120)return {intent:'render-view',name:clean(m[1]),selector:clean(m[2])};
 m=/^(?:show(?: me| us)?|list|display|pull up|open) (?:the )?(.+?)(?: renderer| view)? (?:for|of|on|from) (.+)$/.exec(q);
 if(m&&(aliasesFor().has(headingKey(m[1]))||/\b(?:renderer|view)\b/.test(q)||m[1].split(' ').length<=6))return {intent:'render-view',name:clean(m[2]),selector:clean(m[1])};
 m=/^(?:show(?: me| us)?|list|display|pull up|open) (?:the )?(.+?)(?: renderer| view)?$/.exec(q);
 if(m&&aliasesFor().has(headingKey(m[1])))return {intent:'render-view',name:null,selector:clean(m[1])};
 return null;
}
function getSubject(e,c,name,selector){
 if(!name)return null;
 const n=normalize(name);
 if((n.includes('waterdeep campaign hub')&&c!=='Waterdeep')||(n.includes('candlekeep campaign hub')&&c!=='Candlekeep'))return {error:result('That campaign is not selected in this channel.',[],'invalid')};
 if(n==='campaign dashboard'||n==='campaign hub'||n==='vault hub'||n==='campaign'){
  const d=[...e.docs.values()].find(x=>x.campaign===c&&x.kind==='campaignhub');return d?{d}:null;
 }
 if(n==='party dashboard'||n==='party hub'||n==='party'){
  const d=[...e.docs.values()].find(x=>x.campaign===c&&x.kind==='partydashboard');return d?{d}:null;
 }
 if(/^(?:the )?(?:last|latest|most recent|previous) (?:session|session summary|long summary)$/.test(n)){
  const kind=n.endsWith('long summary')?'longsummary':'sessionsummary';
  const d=[...e.docs.values()].filter(x=>x.campaign===c&&x.kind===kind&&x.date).sort((a,b)=>b.date.localeCompare(a.date))[0];return d?{d}:null;
 }
 const session=/^(?:the )?(session|session summary|long summary) (?:on |from )?(.+)$/.exec(n);
 if(session){
  const parsed=sessionDate(session[2]);
  if(parsed){
   const docs=[...e.docs.values()].filter(d=>d.campaign===c&&d.kind===(session[1]==='long summary'?'longsummary':'sessionsummary')&&d.date&&(parsed.date?d.date===parsed.date:d.date.slice(5)===parsed.monthDay));
   if(docs.length===1)return {d:docs[0]};
   if(docs.length>1)return {error:result('Which session year did you mean?\n'+docs.slice(0,6).map((d,i)=>(i+1)+'. '+d.date).join('\n'),docs.map(d=>ref(d)),'ambiguous',{choices:docs.slice(0,6).map(d=>d.id)})};
   return {error:result('No published session matches that date.',[],'not-found')};
  }
 }
 // Exact/partial entity match is shared with all other bot operations.
 return e.naturalChoose(name,c,routeKindsForRenderer({selector}));
}
function viewScore(v,selector){
 const query=headingKey(selector),full=headingKey(v.heading),leaf=headingKey(v.heading.split(' / ').at(-1)),aliases=aliasesFor().get(query)||[];
 if(v.id===selector)return 200;
 if(full===query)return 110;
 if(leaf===query)return 100;
 if(aliases.some(a=>a===leaf))return 90;
 if(aliases.some(a=>a===full))return 85;
 if(phrase(leaf,query)||aliases.some(a=>phrase(leaf,a)))return 60;
 if(phrase(full,query)||aliases.some(a=>phrase(full,a)))return 50;
 return 0;
}
const split=(value,max=540)=>{
 const out=[];let remain=String(value||'');
 while(remain.length>max){let i=remain.lastIndexOf('\n',max);if(i<max*.55)i=remain.lastIndexOf(' ',max);if(i<max*.55)i=max;out.push(remain.slice(0,i).trim());remain=remain.slice(i).trim();}
 if(remain)out.push(remain);return out;
};
function units(records){
 const rows=[];
 for(const row of records){
  let fields=[],count=0,parts=[];
  const flush=()=>{if(fields.length)parts.push(fields);fields=[];count=0;};
  for(const f of row.fields||[]){
   for(const [i,part] of split(f.value).entries()){
    const label=String(f.label||'Recorded content').slice(0,80)+(i?' (continued)':'');
    const cost=label.length+part.length+3;
    if(fields.length&&count+cost>690)flush();
    fields.push({label,value:part});count+=cost;
   }
  }
  flush();
  for(const [i,part] of parts.entries())if(part.length)rows.push({title:row.title+(parts.length>1?' · part '+(i+1)+'/'+parts.length:''),fields:part,links:i===0?row.links||[]:[]});
 }
 return rows;
}
function listView(e,d){
 const records=(d.views||[]).map(v=>({title:v.heading,fields:[{label:'Format',value:v.format},{label:'Entries',value:String(v.records.length)}],links:[]}));
 if(d.images?.length)records.push({title:'Artwork',fields:[{label:'Format',value:'published image gallery'},{label:'Images',value:String(d.images.length)}],links:[]});
 if(['npc','player','faction'].includes(d.kind)){
  const edges=e.index.relationships.filter(r=>r.from===d.id||r.to===d.id);
  if(edges.length)records.push({title:'Relationship graph',fields:[{label:'Format',value:'Discord connection preview and interactive wiki link'},{label:'Directions',value:String(edges.length)}],links:[]});
 }
 return {id:'catalogue',heading:'Available renderers',anchor:null,format:'directory',records};
}
export function validPage(p){return p&&/^n-[a-f0-9]{24}$/.test(p.docId||'')&&VIEW_ID.test(p.viewId||'')&&Number.isInteger(p.index)&&p.index>=0&&p.index<10000;}
export async function rendererPage(e,c,docId,viewId,index=0,nonce=null){
 const summary=e.docs.get(docId);if(!summary||summary.campaign!==c||!VIEW_ID.test(viewId)||!Number.isInteger(index)||index<0)return result('That renderer page is not available in this campaign.',[],'invalid');
 const d=await e.fullDocument(summary),view=viewId==='catalogue'?listView(e,d):d.views?.find(v=>v.id===viewId);
 if(!view||!view.records.length)return result('This published note has no matching renderer data. The wiki source is available here.',[ref(d)],'not-found');
 const children=view.id!=='catalogue'&&view.format==='directory'?(d.views||[]).filter(x=>x.heading.startsWith(view.heading+' / ')&&x.format!=='directory'):[];
 const records=children.length?children.flatMap(child=>child.records.map(r=>({...r,title:child.heading.split(' / ').at(-1)+' · '+r.title}))):view.records;
 const rows=units(records),size=4,total=Math.max(1,Math.ceil(rows.length/size));if(index>=total)return result('That renderer page is outside the available range.',[ref(d,view)],'invalid');
 const start=index*size,end=Math.min(start+size,rows.length),source=ref(d,view),page={docId:d.id,viewId:view.id,index,total,start:start+1,end,totalRows:rows.length,records:records.length,nonce:nonce||null};
 const text=d.title+' — '+view.heading+' · '+(children.length?'section collection':view.format)+' · '+records.length+' recorded entries. Page '+(index+1)+' of '+total+'.'+(total>1?' Use Next/Previous or ask “next page”.':'')+' Open the linked wiki for the full renderer.';
 return result(text,[source],'lookup',{cards:{title:docId===d.id?d.title+' · '+view.heading:view.heading,ref:source,records:rows.slice(start,end),detailStyle:'renderer-catalogue'},page,subjects:[d.id],followUp:{intent:'render-view',name:d.id,selector:view.id}});
}
export async function rendererAnswer(e,c,route){
 const selector=route.selector||'catalogue';
 if(!c)return result('Select Waterdeep or Candlekeep for this renderer.',[],'ambiguous');
 if(!route.name){
  return result('Which note, character, location, quest, item, faction, event or session should I show '+selector+' for?',[],'ambiguous',{pending:{slot:'name',route:{intent:'render-view',selector:safeSelector(selector)||'catalogue'},choices:[]}});
 }
 const subject=getSubject(e,c,route.name,selector);
 if(!subject)return result('No matching published dashboard or note. Name the note or session.',[],'not-found');
 if(subject.error){const a=subject.error;if(a.kind==='invalid')return a;const saved={intent:'render-view',selector:safeSelector(selector)||'catalogue'};if(a.kind==='not-found'){const proposed=await e.clarifySubject(route.name,c,saved);if(proposed)return proposed;}return {...a,pending:{slot:'name',route:saved,choices:a.choices||[]}};}
 const d=await e.fullDocument(subject.d);
 if(selector==='catalogue'||['renderer catalogue','renderer','renderers','view','views','sections','all renderers','all views','campaign dashboard','party dashboard','vault hub'].includes(headingKey(selector)))return rendererPage(e,c,d.id,'catalogue',0);
 if(['graph','relationship graph','relationship network'].includes(headingKey(selector)))return e.executeNatural({intent:'graph',name:d.id},c,'');
 if(['images','pictures','artwork'].includes(headingKey(selector)))return e.imageAnswer(d.id,c);
 const matches=(d.views||[]).map(v=>({v,score:viewScore(v,selector)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.v.order-b.v.order);
 if(!matches.length)return result('I could not match that renderer to '+d.title+'. Ask “show renderers for '+d.title+'” to see the available views.',[ref(d)],'not-found',{subjects:[d.id]});
 const close=matches.filter(x=>x.score===matches[0].score).slice(0,6);
 if(close.length>1)return result('Which renderer for '+d.title+' did you mean?\n'+close.map((x,i)=>(i+1)+'. '+x.v.heading+' ('+x.v.records.length+' entries)').join('\n')+'\nReply with the number or exact renderer name.',close.map(x=>ref(d,x.v)),'ambiguous',{rendererChoice:{docId:d.id,viewIds:close.map(x=>x.v.id)},subjects:[d.id]});
 const a=await rendererPage(e,c,d.id,close[0].v.id,0);
 if(subject.match==='fuzzy')a.text='Interpreting “'+route.name+'” as '+d.title+' (spelling match).\n'+a.text;
 else if(subject.match==='alias'&&normalize(route.name)!==normalize(d.title))a.text='Interpreting “'+route.name+'” as '+d.title+' (recorded or campaign alias).\n'+a.text;
 return a;
}
