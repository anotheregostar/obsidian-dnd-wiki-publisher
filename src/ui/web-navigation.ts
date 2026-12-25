import sanitizeHtml from 'sanitize-html';
import {createHash} from 'node:crypto';
import {array,type ProjectedNote} from '../core/model.js';
import {basename,dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {kindLabel} from '../core/inventory.js';
import {escape} from '../core/render.js';
import {readerToolPage,type ReaderGroups} from './reader.js';

export type NavigationPage={slug:string;title:string;campaign:string;kind:string;html:string};
type Row={note:ProjectedNote;kind:string};
export type RouteRecord={slug:string;title:string;campaign:string;kind:string;label:string};
export function renderedText(html:string){
 // Only the already rendered reading body; never source YAML, filenames,
 // Tracking rows, blocked pages, or the shell/menus. Decode once, not HTML twice.
 const safe=sanitizeHtml(html.replace(/<\/?(?:p|br|li|h[1-6]|div|section|article|aside|tr|td|th|summary|dt|dd|details|header|figure|figcaption)(?:\s[^>]*)?\/?>/gi,' '),{allowedTags:[],allowedAttributes:{},nonTextTags:['script','style','textarea','option']});
 return safe.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/gi,m=>{
  const named:Record<string,string>={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':' '};
  if(Object.hasOwn(named,m.toLowerCase()))return named[m.toLowerCase()];
  const numeric=m.slice(2,-1);
  const n=numeric[0]?.toLowerCase()==='x'?parseInt(numeric.slice(1),16):Number(numeric);
  return Number.isInteger(n)&&n>0&&n<=0x10ffff?String.fromCodePoint(n):' ';
 }).replace(/\s+/g,' ').trim();
}
const jsJson=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const validSlug=(s:string)=>/^n-[a-f0-9]{24}$/.test(s);
export function makeNavigationIndex(pages:NavigationPage[],campaigns:string[]){
 const rows=pages.filter(p=>validSlug(p.slug)).sort((a,b)=>a.campaign.localeCompare(b.campaign)||a.title.localeCompare(b.title)||a.slug.localeCompare(b.slug));
 const routes:RouteRecord[]=rows.map(p=>({slug:p.slug,title:p.title,campaign:p.campaign,kind:p.kind,label:kindLabel(p.kind)}));
 // Private namespace includes selected scope, not a content hash, so retained
 // routes survive rebuilds. The client looks up titles only in the current manifest.
 const scope=createHash('sha256').update(JSON.stringify([...campaigns].sort())).digest('hex').slice(0,16);
 const routeJS='globalThis.__WIKI_NAV='+jsJson({scope:'private-preview-'+scope,routes})+';\n';
 const searchJS='globalThis.__WIKI_SEARCH='+jsJson(rows.map(p=>({slug:p.slug,text:renderedText(p.html)})))+';\n';
 return {routes,routeJS,searchJS};
}
const select=(id:string,label:string,options:{value:string;label:string}[])=>'<label class="web-field" for="'+id+'"><span>'+escape(label)+'</span><select id="'+id+'">'+options.map(x=>'<option value="'+escape(x.value)+'">'+escape(x.label)+'</option>').join('')+'</select></label>';
const link=(n:ProjectedNote,label=n.title)=>'<a href="'+escape(n.slug)+'.html">'+escape(label)+'</a>';
const searchLabel=(kind:string)=>kind==='player'?'Characters':kindLabel(kind);
export function searchPage(groups:ReaderGroups,routes:RouteRecord[]){
 const campaigns=[...new Set(routes.map(r=>r.campaign))];
 const kinds=[...new Set(routes.map(r=>r.kind))].sort((a,b)=>searchLabel(a).localeCompare(searchLabel(b)));
 return readerToolPage(groups,'Search','Search the campaign wiki','Find names, places, quests, events and mentions across the rendered campaign pages.',
 '<div class="web-tool-panel"><div class="web-filter-grid web-search-filters"><label class="web-field web-query" for="wiki-query"><span>Search titles and note text</span><input id="wiki-query" type="search" placeholder="e.g. Dragonstaff, Jarlaxle, spell globes" autocomplete="off"></label>'+select('wiki-campaign','Campaign',[{value:'',label:'All campaigns'},...campaigns.map(c=>({value:c,label:c}))])+select('wiki-kind','Page type',[{value:'',label:'All page types'},...kinds.map(k=>({value:k,label:searchLabel(k)}))])+'</div><div class="web-search-status"><output id="wiki-search-count" aria-live="polite"></output><button class="web-button" type="button" id="wiki-search-clear">Clear filters</button></div></div><div id="wiki-search-results" class="web-results" aria-label="Search results"></div><button class="web-button web-more" id="wiki-search-more" type="button" hidden>Show more results</button><noscript><p>Search needs JavaScript. Browse the campaign hubs and session archive instead.</p></noscript>','search');
}
function chapterFor(n:ProjectedNote,rows:Row[]){
 const refs=array(n.data.chapter).map(linkTarget).filter(Boolean);
 const cs=rows.filter(r=>r.kind==='chapter'&&r.note.data.campaign===n.data.campaign).map(r=>r.note);
 const matches=new Set<ProjectedNote>();
 for(const ref of refs){
  if(/[:#\\]/.test(ref)||ref.split('/').includes('..'))continue;
  const found=cs.filter(c=>ref.includes('/')?c.path.replace(/\.md$/i,'')===ref.replace(/\.md$/i,''):basename(c.path)===ref.replace(/\.md$/i,''));
  if(found.length===1)matches.add(found[0]);
 }
 return matches.size===1?[...matches][0]:undefined;
}
export function archivePage(groups:ReaderGroups,rows:Row[]){
 const sessions=rows.filter(r=>r.kind==='sessionsummary'&&dateKey(r.note.data.session_date)).map(r=>r.note).sort((a,b)=>dateKey(b.data.session_date)!.localeCompare(dateKey(a.data.session_date)!)||a.title.localeCompare(b.title));
 const campaigns=[...new Set(sessions.map(n=>String(n.data.campaign)))].sort();
 const chapters=new Map<string,ProjectedNote>();
 const cards=sessions.map(n=>{
  const date=dateKey(n.data.session_date)!,c=String(n.data.campaign),chapter=chapterFor(n,rows);
  if(chapter)chapters.set(chapter.slug,chapter);
  const same=(kind:string)=>rows.filter(r=>r.kind===kind&&r.note.data.campaign===c&&dateKey(r.note.data.session_date)===date).map(r=>r.note).sort((a,b)=>a.title.localeCompare(b.title));
  const full=same('longsummary'),journals=same('playersummary');
  const title=typeof n.data.session_title==='string'&&n.data.session_title.trim()?n.data.session_title:typeof n.data.dashboard_title==='string'&&n.data.dashboard_title.trim()?n.data.dashboard_title:n.title;
  return '<article class="web-session" data-campaign="'+escape(c)+'" data-chapter="'+escape(chapter?.slug??'unplaced')+'" data-date="'+date+'"><div class="web-session-head"><div class="web-session-date"><time datetime="'+date+'">'+escape(formatDate(date))+'</time><span>'+escape(c)+'</span></div><h2>'+link(n,title)+'</h2><div class="web-session-chapter">'+(chapter?link(chapter,'Chapter: '+chapter.title):'<span>Chapter not linked</span>')+'</div></div><div class="dash-chips">'+link(n,'Session summary')+(full.length===1?link(full[0],'Long summary'):'')+'</div>'+(journals.length?'<details><summary>'+journals.length+' player journals</summary><div class="dash-chips">'+journals.map(j=>link(j,basename(linkTarget(j.data.character))||j.title)).join('')+'</div></details>':'')+'</article>';
 });
 const chapterOptions=[...chapters.values()].sort((a,b)=>String(a.data.campaign).localeCompare(String(b.data.campaign))||a.title.localeCompare(b.title)).map(n=>({value:n.slug,label:String(n.data.campaign)+' · '+n.title}));
 return readerToolPage(groups,'Sessions','Session archive','Browse every available canonical session by campaign, chapter or date. Open the summary, long summary, and individual journals from one place.',
 '<div class="web-tool-panel"><div class="web-filter-grid web-archive-filters">'+select('archive-campaign','Campaign',[{value:'',label:'All campaigns'},...campaigns.map(c=>({value:c,label:c}))])+select('archive-chapter','Chapter',[{value:'',label:'All chapters'},...chapterOptions,{value:'unplaced',label:'No linked chapter'}])+'<label class="web-field" for="archive-from"><span>From date</span><input type="date" id="archive-from"></label><label class="web-field" for="archive-to"><span>To date</span><input type="date" id="archive-to"></label></div><div class="web-search-status"><output id="archive-count" aria-live="polite">'+sessions.length+' sessions</output><button class="web-button" id="archive-clear" type="button">Clear filters</button></div></div><div class="web-archive-list reader-content">'+cards.join('')+'</div><p id="archive-empty" class="web-empty" hidden>No sessions match these filters.</p>','archive');
}
export function savedPage(groups:ReaderGroups){
 return readerToolPage(groups,'Saved','Your saved pages','Star any note to keep it handy. Recent pages are stored in this browser on this device; nothing is sent to a service.',
 '<div id="wiki-storage-notice" class="web-storage-notice" hidden></div><div class="web-saved-grid"><section class="web-tool-panel"><div class="web-panel-heading"><h2>Favourites</h2><button class="web-button" id="clear-favourites" type="button">Clear all</button></div><div id="wiki-favourites" class="web-saved-list"></div></section><section class="web-tool-panel"><div class="web-panel-heading"><h2>Recently viewed</h2><button class="web-button" id="clear-recents" type="button">Clear history</button></div><div id="wiki-recents" class="web-saved-list"></div></section></div><noscript><p>Saved pages need JavaScript.</p></noscript>','saved');
}
