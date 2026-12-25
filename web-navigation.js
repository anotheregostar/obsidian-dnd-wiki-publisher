(()=>{
'use strict';
const nav=globalThis.__WIKI_NAV;
if(!nav||!Array.isArray(nav.routes))return;
const routes=new Map(nav.routes.filter(r=>/^n-[a-f0-9]{24}$/.test(r.slug)).map(r=>[r.slug,r]));
const byId=id=>document.getElementById(id);
const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;};
const routeLink=(r,label)=>{const a=node('a','web-route',label??r.title);a.href=r.slug+'.html';return a;};
const safeList=(v,max)=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string'&&routes.has(x)))].slice(0,max):[];
// Do not retain titles, snippets, paths or other private records in storage.
let storage=null,state={fav:[],recent:[]};
const key='campaign-wiki-navigation-v1:'+nav.scope;
if(location.protocol==='http:'||location.protocol==='https:'){
 try{storage=window.localStorage;const raw=storage.getItem(key);const parsed=raw?JSON.parse(raw):{};state={fav:safeList(parsed?.fav,100),recent:safeList(parsed?.recent,20)};storage.setItem(key,JSON.stringify(state));}catch{storage=null;}
}
function save(){if(!storage)return false;try{storage.setItem(key,JSON.stringify(state));return true;}catch{storage=null;return false;}}
const current=document.querySelector('[data-wiki-route]');
const slug=current?.getAttribute('data-wiki-route');
if(storage&&routes.has(slug)){state.recent=[slug,...state.recent.filter(x=>x!==slug)].slice(0,20);save();}
for(const button of document.querySelectorAll('[data-wiki-favourite]')){
 if(!routes.has(slug))continue;
 button.hidden=false;
 if(!storage){button.disabled=true;button.title='Saved pages require a local or hosted web server.';button.textContent='☆ Favourites unavailable in file preview';continue;}
 const sync=()=>{const active=state.fav.includes(slug);button.textContent=active?'★ Saved':'☆ Save page';button.setAttribute('aria-pressed',String(active));};
 sync();button.addEventListener('click',()=>{state.fav=state.fav.includes(slug)?state.fav.filter(x=>x!==slug):[slug,...state.fav].slice(0,100);if(!save()){button.disabled=true;button.textContent='Could not save in this browser';return;}sync();});
}
function fillSaved(){
 const fav=byId('wiki-favourites'),recent=byId('wiki-recents');if(!fav||!recent)return;
 const notice=byId('wiki-storage-notice');
 if(!storage){notice.hidden=false;notice.textContent=location.protocol==='file:'?'Open the preview through a local web server to keep favourites and history across pages. File previews cannot reliably share browser storage.':'Browser storage is unavailable. Saved pages and history are disabled.';}
 const render=(target,ids,isFav)=>{
  target.replaceChildren();if(!ids.length){target.append(node('p','web-empty',isFav?'No favourites yet. Use Save page on any note.':'No recently viewed pages yet.'));return;}
  for(const id of ids){const r=routes.get(id);if(!r)continue;const row=node('article','web-saved-row'),content=node('div','web-saved-text');content.append(routeLink(r),node('div','web-meta',r.campaign+' · '+r.label));row.append(content);
   if(isFav){const remove=node('button','web-button web-remove','Remove');remove.type='button';remove.setAttribute('aria-label','Remove '+r.title+' from favourites');remove.disabled=!storage;remove.addEventListener('click',()=>{state.fav=state.fav.filter(x=>x!==id);save();fillSaved();});row.append(remove);}
   target.append(row);
  }
 };
 render(fav,state.fav,true);render(recent,state.recent,false);
 byId('clear-favourites').disabled=!storage||!state.fav.length;byId('clear-recents').disabled=!storage||!state.recent.length;
}
if(byId('wiki-favourites')){
 byId('clear-favourites').addEventListener('click',()=>{state.fav=[];save();fillSaved();});byId('clear-recents').addEventListener('click',()=>{state.recent=[];save();fillSaved();});fillSaved();
}
const q=byId('wiki-query');
if(q){
 const data=Array.isArray(globalThis.__WIKI_SEARCH)?globalThis.__WIKI_SEARCH.filter(r=>routes.has(r.slug)&&typeof r.text==='string').map(d=>({r:routes.get(d.slug),text:d.text,lower:d.text.toLocaleLowerCase()})):[];
 const campaign=byId('wiki-campaign'),kind=byId('wiki-kind'),result=byId('wiki-search-results'),count=byId('wiki-search-count'),more=byId('wiki-search-more');let limit=40;
 const params=new URLSearchParams(location.search);const preset=params.get('campaign');if(preset&&[...campaign.options].some(o=>o.value===preset))campaign.value=preset;
 const typed=params.get('q');if(typed)q.value=typed.slice(0,200);
 function snippet(text,terms){
  if(!text)return 'No text description.';
  const lower=text.toLocaleLowerCase();let at=terms.map(t=>lower.indexOf(t)).filter(i=>i>=0).sort((a,b)=>a-b)[0]??0;
  let start=Math.max(0,at-55);if(start&&text.indexOf(' ',start)>=0&&text.indexOf(' ',start)<at)start=text.indexOf(' ',start)+1;
  const end=Math.min(text.length,start+230);return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
 }
 const display=()=>{
  const phrase=q.value.trim().toLocaleLowerCase().slice(0,200),terms=phrase.split(/\s+/).filter(Boolean).slice(0,12);
  const matches=[];
  for(const d of data){const r=d.r;if(campaign.value&&r.campaign!==campaign.value||kind.value&&r.kind!==kind.value)continue;
   const title=r.title.toLocaleLowerCase(),both=title+' '+d.lower;
   if(terms.some(t=>!both.includes(t)))continue;
   let score=0;if(phrase){if(title===phrase)score+=1000;else if(title.startsWith(phrase))score+=350;else if(title.includes(phrase))score+=150;
    score+=terms.reduce((sum,t)=>sum+(title.includes(t)?50:0),0);if(d.lower.includes(phrase))score+=10;
   }
   matches.push({d,score});
  }
  matches.sort((a,b)=>b.score-a.score||a.d.r.title.localeCompare(b.d.r.title)||a.d.r.campaign.localeCompare(b.d.r.campaign));
  count.textContent=matches.length+' '+(matches.length===1?'result':'results')+(matches.length>limit?' · showing '+limit:'');
  result.replaceChildren();
  if(!matches.length){result.append(node('p','web-empty','No pages match. Try fewer words or clear a filter.'));}
  for(const {d} of matches.slice(0,limit)){
   const r=d.r,card=node('article','web-result'),meta=node('div','web-meta',r.campaign+' · '+r.label),h=node('h2','web-result-title');h.append(routeLink(r));card.append(meta,h,node('p','web-result-snippet',snippet(d.text,terms)));result.append(card);
  }
  more.hidden=matches.length<=limit;
 };
 for(const el of [q,campaign,kind])el.addEventListener(el===q?'input':'change',()=>{limit=40;display();});
 byId('wiki-search-clear').addEventListener('click',()=>{q.value='';campaign.value='';kind.value='';limit=40;display();q.focus();});
 more.addEventListener('click',()=>{limit+=40;display();});display();
}
const archive=byId('archive-campaign');
if(archive){
 const chapter=byId('archive-chapter'),from=byId('archive-from'),to=byId('archive-to'),count=byId('archive-count'),empty=byId('archive-empty');
 const cards=[...document.querySelectorAll('.web-session[data-date]')];
 const pre=new URLSearchParams(location.search).get('campaign');if(pre&&[...archive.options].some(o=>o.value===pre))archive.value=pre;
 function display(){
  const matchingChapters=new Set(cards.filter(c=>!archive.value||c.dataset.campaign===archive.value).map(c=>c.dataset.chapter));
  for(const o of chapter.options)o.disabled=!!o.value&&!matchingChapters.has(o.value);
  if(chapter.selectedOptions[0]?.disabled)chapter.value='';
  const invalid=!!from.value&&!!to.value&&from.value>to.value;let n=0;
  for(const c of cards){const d=c.dataset;const show=!invalid&&(!archive.value||d.campaign===archive.value)&&(!chapter.value||d.chapter===chapter.value)&&(!from.value||d.date>=from.value)&&(!to.value||d.date<=to.value);c.hidden=!show;if(show)n++;}
  count.textContent=invalid?'Start date must be before end date.':n+' '+(n===1?'session':'sessions');empty.hidden=invalid||n!==0;
 }
 for(const el of [archive,chapter,from,to])el.addEventListener('change',display);
 byId('archive-clear').addEventListener('click',()=>{archive.value=chapter.value=from.value=to.value='';display();});display();
}
document.addEventListener('keydown',e=>{
 if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||e.target?.matches?.('input,textarea,select,[contenteditable]'))return;
 e.preventDefault();if(q)q.focus();else location.href='search.html';
});
})();