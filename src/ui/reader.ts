import {createHash} from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import {kindLabel,pageKinds} from '../core/inventory.js';
import {escape} from '../core/render.js';
import {journalListCss} from './journal-list.js';

export type ReaderLink={slug:string;title:string;status:'rendered'|'blocked'|'unsupported';date?:string};
export type ReaderGroups=Map<string,Map<string,ReaderLink[]>>;
const order=(kind:string)=>kind==='campaignhub'?-2:kind==='partydashboard'?-1:pageKinds.indexOf(kind as typeof pageKinds[number]);
const kindsFor=(kinds:Map<string,ReaderLink[]>)=>[...kinds].sort(([a],[b])=>order(a)-order(b));
const campaignId=(name:string)=>'campaign-'+createHash('sha256').update(name).digest('hex').slice(0,12);
const campaignHref=(groups:ReaderGroups,c:string)=>{const hubs=groups.get(c)?.get('campaignhub');return hubs?.length===1?hubs[0].slug+'.html':'index.html#'+campaignId(c);};
function link(item:ReaderLink,current?:string){
 const active=item.slug===current;
 return '<li><a href="'+item.slug+'.html"'+(active?' aria-current="page"':'')+'>'+escape(item.title)+'</a>'+ (item.status==='blocked'?'<span class="nav-state">Needs review</span>':item.status==='unsupported'?'<span class="nav-state">Pending</span>':'')+'</li>';
}
function navigation(groups:ReaderGroups,campaign:string,kind:string,slug:string){
 const kinds=groups.get(campaign);
 if(!kinds)return '';
 const quick=[...(kinds.get('campaignhub')??[]).map(n=>({n,label:'Campaign hub'})),...(kinds.get('partydashboard')??[]).map(n=>({n,label:n.title})),...((kinds.get('sessionsummary')??[]).filter(n=>n.status==='rendered'&&n.date).sort((a,b)=>b.date!.localeCompare(a.date!)||a.title.localeCompare(b.title)).slice(0,1).map(n=>({n,label:'Latest session'})))];
 const shortcuts=quick.length?'<div class="reader-shortcuts">'+quick.map(({n,label})=>'<a href="'+n.slug+'.html"'+(n.slug===slug?' aria-current="page"':'')+'>'+escape(label)+'</a>').join('')+'</div>':'';
 return '<nav class="reader-campaign-nav" aria-label="Campaign navigation"><div class="reader-nav-label">Explore '+escape(campaign)+'</div>'+shortcuts+kindsFor(kinds).filter(([k])=>k!=='campaignhub'&&k!=='partydashboard').map(([k,items])=>'<details class="reader-nav-group"'+(k===kind?' open':'')+'><summary>'+escape(kindLabel(k))+' <span>'+items.length+'</span></summary><ul>'+items.map(i=>link(i,slug)).join('')+'</ul></details>').join('')+'</nav>';
}
const bar=(groups:ReaderGroups,campaign?:string,tool?:string)=>'<header class="reader-topbar"><a class="reader-brand" href="index.html"><span class="reader-mark" aria-hidden="true">W</span> Campaign Wiki</a><nav class="reader-switcher" aria-label="Campaigns">'+[...groups.keys()].map(c=>'<a href="'+escape(campaignHref(groups,c))+'"'+(c===campaign?' aria-current="location"':'')+'>'+escape(c)+'</a>').join('')+'</nav><nav class="reader-web-tools" aria-label="Wiki tools">'+[['search','Search'],['sessions','Sessions'],['saved','Saved pages']].map(([key,label])=>'<a href="'+key+'.html"'+(tool===key?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav><span class="reader-preview-badge">Private DM preview</span></header>';
/** Add deterministic, non-source-derived anchor IDs to sanitized DM preview headings only. */
export function readerOutline(html:string){
 const links:{id:string;label:string;level:string}[]=[];
 const body=html.replace(/<(h[123])(?:\s[^>]*?)?>([\s\S]*?)<\/\1>/gi,(match,level:string,inner:string)=>{
  const label=sanitizeHtml(inner,{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
  if(!label||links.length>=80)return match;
  const id='read-section-'+(links.length+1);
  links.push({id,label,level});
  return '<'+level+' id="'+id+'">'+inner+'</'+level+'>';
 });
 return {body,links};
}
export function readerPage(groups:ReaderGroups,campaign:string,kind:string,slug:string,title:string,body:string,status:ReaderLink['status']){
 const nav=navigation(groups,campaign,kind,slug);
 const outlined=readerOutline(body);
 const outline=outlined.links.length?'<nav class="reader-outline" aria-label="On this page"><div class="reader-nav-label">On this page</div><ul>'+outlined.links.map(l=>'<li class="outline-'+l.level+'"><a href="#'+l.id+'">'+l.label+'</a></li>').join('')+'</ul></nav>':'';
 const state=status==='rendered'?'Compatibility preview':status==='blocked'?'Needs refinement':'Renderer pending';
 const titleActions='<div class="reader-title-actions">'+(status==='rendered'?'':'<span class="reader-state reader-state-'+status+'">'+escape(state)+'</span>')+(status==='rendered'?'<button type="button" class="web-button" data-wiki-favourite aria-pressed="false" hidden>Save page</button>':'')+'</div>';
 return '<div class="reader-shell">'+bar(groups,campaign)+'<div class="reader-layout"><aside class="reader-sidebar">'+nav+'</aside><details class="reader-mobile"><summary>Browse '+escape(campaign)+'</summary>'+nav+'</details><main class="reader-main"><div class="reader-breadcrumb"><a href="index.html">All campaigns</a><span>/</span><a href="'+escape(campaignHref(groups,campaign))+'">'+escape(campaign)+'</a><span>/</span>'+escape(kindLabel(kind))+'</div><div class="reader-title"'+(status==='rendered'?' data-wiki-route="'+escape(slug)+'"':'')+'><span class="reader-eyebrow">'+escape(kindLabel(kind))+'</span><h1>'+escape(title)+'</h1>'+titleActions+'</div>'+(outline?'<details class="reader-mobile-outline"><summary>On this page</summary>'+outline+'</details>':'')+'<div class="reader-content">'+outlined.body+'</div></main>'+ (outline?'<aside class="reader-right">'+outline+'</aside>':'<aside class="reader-right" aria-hidden="true"></aside>')+'</div></div>';
}
export function readerHome(groups:ReaderGroups,stats:{rendered:number;blocked:number;unsupported:number},dashboard=''){
 return '<div class="reader-shell reader-home">'+bar(groups)+'<main class="reader-home-main">'+(dashboard?'<div class="reader-hero"><div class="reader-eyebrow">Campaign archive</div><h1>Vault Hub</h1><p>Pick a campaign, meet the parties, and catch up on recent adventures.</p></div><div class="reader-content">'+dashboard+'</div><details class="reader-home-directory"><summary>Browse all campaign notes</summary>':'')+'<div class="reader-hero"><div class="reader-eyebrow">Campaign archive</div><h1>Choose a campaign</h1><p>Explore the campaign records in a private compatibility preview.</p><div class="reader-stats"><div><strong>'+stats.rendered+'</strong><span>Rendered</span></div><div><strong>'+stats.blocked+'</strong><span>Needs refinement</span></div><div><strong>'+stats.unsupported+'</strong><span>Renderer pending</span></div></div></div><div class="reader-campaigns">'+[...groups].map(([c,kinds])=>'<section class="reader-campaign-card" id="'+escape(campaignId(c))+'"><div class="reader-card-heading"><h2>'+escape(c)+'</h2><span>'+[...kinds.values()].reduce((n,items)=>n+items.length,0)+' pages</span></div>'+kindsFor(kinds).map(([kind,items])=>'<details class="reader-home-group"><summary>'+escape(kindLabel(kind))+' <span>'+items.length+'</span></summary><ul>'+items.map(i=>link(i)).join('')+'</ul></details>').join('')+'</section>') .join('')+'</div>'+(dashboard?'</details>':'')+'</main></div>';
}

export function readerToolPage(groups:ReaderGroups,eyebrow:string,title:string,description:string,body:string,tool:'search'|'archive'|'saved'){
 const key=tool==='archive'?'sessions':tool;
 return '<div class="reader-shell reader-tool" data-wiki-tool="'+tool+'">'+bar(groups,undefined,key)+'<main class="web-tool-main"><div class="web-tool-hero"><div class="reader-eyebrow">'+escape(eyebrow)+'</div><h1>'+escape(title)+'</h1><p>'+escape(description)+'</p></div>'+body+'</main></div>';
}
export const readerCss=`
:root{--wiki-bg:#101722;--wiki-panel:#182230;--wiki-panel2:#1d2a39;--wiki-line:#344354;--wiki-text:#e8eef5;--wiki-dim:#aab9ca;--wiki-accent:#e1b77a;--wiki-link:#a8d3fa}
body:has(.reader-shell){max-width:none;margin:0;padding:0;background:var(--wiki-bg);color:var(--wiki-text);font:15px/1.6 system-ui,sans-serif}
.reader-shell *{box-sizing:border-box}.reader-shell a{color:var(--wiki-link);text-decoration:none}.reader-shell a:hover{text-decoration:underline;color:#e8f5ff}.reader-shell a:focus-visible,.reader-shell summary:focus-visible{outline:2px solid var(--wiki-accent);outline-offset:3px}
.reader-topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:60px;padding:10px 24px;margin:0;background:#111a27;border-bottom:1px solid var(--wiki-line)}
.reader-brand{font-size:16px;font-weight:750;letter-spacing:.015em;display:flex;align-items:center;gap:9px;color:var(--wiki-text)!important;white-space:nowrap}.reader-mark{display:grid;place-items:center;width:30px;height:30px;border:1px solid #a87940;border-radius:7px;color:#f5cf91;background:#3b2e24}
.reader-switcher{display:flex;gap:6px;align-items:center;margin:0}.reader-switcher a{padding:6px 12px;border-radius:6px;color:var(--wiki-dim);font-weight:600}.reader-switcher a[aria-current]{background:#293849;color:var(--wiki-text)}
.reader-preview-badge,.reader-state{font-size:11.5px;font-weight:700;letter-spacing:.025em;color:#edc995;background:#352a20;border:1px solid #745b36;border-radius:999px;padding:4px 9px;white-space:nowrap}
.reader-layout{display:grid;grid-template-columns:minmax(190px,235px) minmax(0,1fr) minmax(160px,210px);gap:26px;max-width:1760px;margin:0 auto;padding:22px 24px 48px;align-items:start}
.reader-sidebar,.reader-right{position:sticky;top:83px;max-height:calc(100vh - 102px);overflow:auto;scrollbar-width:thin;padding:3px 11px 16px 0}.reader-sidebar{border-right:1px solid var(--wiki-line)}.reader-right{padding:5px 0 10px 12px;border-left:1px solid var(--wiki-line)}
.reader-nav-label{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--wiki-dim);font-weight:750;margin:7px 0 12px}
.reader-campaign-nav,.reader-outline{margin:0}.reader-nav-group{border-radius:6px;margin:3px 0}.reader-nav-group summary,.reader-home-group summary{cursor:pointer;list-style:none;font-size:13px;font-weight:650;display:flex;align-items:center;gap:6px;padding:7px 8px;border-radius:6px;color:var(--wiki-text)}
.reader-nav-group summary:before,.reader-home-group summary:before{content:'›';color:var(--wiki-dim);font-size:18px;line-height:1;transition:transform .12s}.reader-nav-group[open]>summary:before,.reader-home-group[open]>summary:before{transform:rotate(90deg)}.reader-nav-group summary span,.reader-home-group summary span{margin-left:auto;font-size:11px;color:var(--wiki-dim);background:#223143;border-radius:4px;padding:0 5px}
.reader-nav-group[open]>summary,.reader-home-group[open]>summary{background:#1d2a3a}.reader-nav-group ul,.reader-home-group ul,.reader-outline ul{padding:0;list-style:none;margin:3px 0 8px}.reader-nav-group li,.reader-home-group li{padding:3px 5px 3px 18px;line-height:1.4;overflow-wrap:anywhere}
.reader-nav-group li a{font-size:12px;display:block;padding:4px 6px;color:var(--wiki-dim);border-radius:5px}.reader-nav-group li a[aria-current=page]{color:#f1cf99;background:#3a3028;font-weight:700;border-left:2px solid var(--wiki-accent)}.nav-state{font-size:10px;color:#b9a58f;display:block;padding-left:6px}
.reader-main{min-width:0}.reader-breadcrumb{display:flex;gap:8px;flex-wrap:wrap;color:var(--wiki-dim);font-size:12px;margin-bottom:14px}.reader-breadcrumb a{color:var(--wiki-dim)}.reader-title{border-bottom:1px solid var(--wiki-line);padding-bottom:16px;margin-bottom:20px}.reader-eyebrow{display:block;color:var(--wiki-accent);text-transform:uppercase;letter-spacing:.13em;font-size:11px;font-weight:750}.reader-title h1{font-size:clamp(24px,2.8vw,35px);line-height:1.18;margin:7px 0 12px;letter-spacing:-.025em;overflow-wrap:anywhere}.reader-state{display:inline-block}.reader-state-rendered{color:#9bd1ba;background:#1d342e;border-color:#355c4c}
.reader-content{font-size:15px;line-height:1.65;min-width:0}.reader-content h1{font-size:22px;line-height:1.3}.reader-content h2{font-size:21px;line-height:1.3;margin:27px 0 11px}.reader-content h3{font-size:17px;line-height:1.4;margin:21px 0 9px}.reader-content h1[id],.reader-content h2[id],.reader-content h3[id]{scroll-margin-top:80px}
.reader-content p{margin:.55em 0 1em}.reader-content .callout{background:var(--wiki-panel);color:var(--wiki-text);border:1px solid var(--wiki-line);padding:14px;margin:12px 0;border-radius:10px}.reader-content .wiki-callout{background:transparent;border:0;border-left:2px solid #47627e;padding:0 0 0 12px}
.reader-outline li{font-size:12px;line-height:1.45;margin:6px 0}.reader-outline li a{color:var(--wiki-dim)}.reader-outline .outline-h3{padding-left:12px}.reader-mobile,.reader-mobile-outline{display:none}
.reader-home-main{max-width:1160px;margin:0 auto;padding:44px 24px 55px}.reader-hero h1{font-size:38px;line-height:1.2;margin:8px 0 6px}.reader-hero p{color:var(--wiki-dim);margin:0 0 16px}.reader-stats{display:flex;gap:12px;margin:22px 0 26px;flex-wrap:wrap}.reader-stats>div{background:var(--wiki-panel);border:1px solid var(--wiki-line);border-radius:9px;min-width:145px;padding:12px 16px}.reader-stats strong{display:block;font-size:26px;line-height:1.2}.reader-stats span{color:var(--wiki-dim);font-size:12px}.reader-campaigns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.reader-campaign-card{min-width:0;background:var(--wiki-panel);border:1px solid var(--wiki-line);border-radius:12px;padding:20px;scroll-margin-top:82px}.reader-card-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--wiki-line);margin-bottom:12px;padding-bottom:10px}.reader-card-heading h2{font-size:24px;margin:0}.reader-card-heading>span{font-size:12px;color:var(--wiki-dim)}.reader-home-group{margin:3px 0}.reader-home-group summary{padding:8px;font-size:14px}
.session-dashboard{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0 24px}.session-card{background:#182533;border:1px solid #384c60;border-radius:11px;padding:14px;min-width:0;color:#e8eef5}.session-card:nth-child(4){border-color:#665338;background:#29271f}.session-card-label{font-size:11px;text-transform:uppercase;font-weight:750;letter-spacing:.085em;color:#b5c5d6;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center}.session-card:nth-child(4) .session-card-label{color:#e3bd83}.session-card-value{font-size:14px;line-height:1.5;overflow-wrap:anywhere}.session-card-value p{margin:3px 0!important}.session-card-value ul{padding-left:17px;margin:3px 0}.session-card-value li{margin:2px 0}.session-card-party .session-card-value ul{display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0}.session-card-party .session-card-value li{background:#22384a;border:1px solid #3b556d;border-radius:6px;padding:3px 8px}
.session-entry-list{display:flex;flex-direction:column;gap:8px;margin:10px 0 20px}.session-entry{border:1px solid #384c60;background:#182533;border-radius:8px;overflow:hidden;color:#e8eef5}.session-entry>summary{display:flex;align-items:center;gap:9px;cursor:pointer;list-style:none;padding:11px 12px;line-height:1.4;min-height:46px}.session-entry>summary::-webkit-details-marker,.reader-nav-group summary::-webkit-details-marker,.reader-home-group summary::-webkit-details-marker{display:none}.session-entry>summary:after{content:'+';margin-left:auto;color:#c4d4e4;font-weight:750;font-size:18px;line-height:1}.session-entry[open]>summary:after{content:'−'}.session-entry-step{color:#e3bc81;font-variant-numeric:tabular-nums;font-size:12px;font-weight:750;flex:0 0 25px}.session-entry-title{font-weight:650;color:#edf4fa;overflow-wrap:anywhere;min-width:0}.session-entry[open]>summary{background:#203244}.session-entry-inner{padding:11px 14px 14px;border-top:1px solid #344a60}.session-entry-inner>div{margin:6px 0 10px}.session-entry-inner>div>strong{font-size:11px;color:#a9bdd1;text-transform:uppercase;letter-spacing:.035em}.session-entry-inner p{margin:3px 0!important}.session-entry-inner ul{margin:3px 0 7px;padding-left:20px}
@media(min-width:1540px){.session-dashboard{grid-template-columns:repeat(4,minmax(0,1fr))}}@media(max-width:1180px){.reader-layout{grid-template-columns:210px minmax(0,1fr);gap:20px}.reader-right{display:none}.reader-mobile-outline{display:block;margin:0 0 14px}.reader-mobile-outline>summary{cursor:pointer;color:var(--wiki-link);font-weight:650}.reader-mobile-outline .reader-outline{margin:8px 0}}@media(max-width:760px){.reader-topbar{padding:9px 12px;gap:8px;flex-wrap:wrap;min-height:0}.reader-brand{font-size:14px}.reader-mark{width:25px;height:25px}.reader-switcher{order:3;width:100%;gap:4px}.reader-switcher a{padding:4px 8px;font-size:12px}.reader-preview-badge{font-size:10px;padding:3px 6px;margin-left:auto}.reader-layout{display:block;padding:12px 15px 30px}.reader-sidebar,.reader-right{display:none}.reader-mobile{display:block;margin-bottom:14px;border:1px solid var(--wiki-line);border-radius:8px;background:var(--wiki-panel);padding:8px 12px}.reader-mobile>summary{cursor:pointer;color:var(--wiki-link);font-weight:650}.reader-mobile .reader-campaign-nav{max-height:50vh;overflow:auto;margin-top:8px}.reader-title{padding-bottom:12px;margin-bottom:14px}.reader-content h1[id],.reader-content h2[id],.reader-content h3[id]{scroll-margin-top:120px}.reader-home-main{padding:26px 14px}.reader-hero h1{font-size:29px}.reader-campaigns{grid-template-columns:1fr}.reader-stats{gap:7px}.reader-stats>div{min-width:0;flex:1;padding:10px 8px}.reader-stats strong{font-size:21px}.reader-stats span{font-size:10px}.reader-campaign-card{padding:14px}.session-dashboard{gap:8px}.session-card{padding:10px}.session-card-label{font-size:10px}.session-card-value{font-size:13px}}@media(max-width:390px){.session-dashboard{grid-template-columns:1fr}}

.entity-profile{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:16px;align-items:start;margin:0 0 24px}.entity-profile:has(>.entity-detail-grid:only-child){grid-template-columns:minmax(0,1fr)}.entity-portrait{border:1px solid #384c60;border-radius:10px;background:#182533;overflow:hidden;text-align:center;min-width:0}.entity-portrait>img{max-height:440px;width:100%;height:auto;object-fit:contain;display:block}.entity-portrait figure{margin:0}.entity-portrait img{max-height:440px;object-fit:contain}.entity-detail-grid,.entity-link-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0}.entity-field{padding:10px 12px;background:#182533;border:1px solid #34485b;border-radius:8px;overflow-wrap:anywhere;min-width:0}.entity-field>span{display:block;color:#a9bdd1;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.055em;margin-bottom:3px}.entity-field p,.entity-field ul{margin:0!important}.entity-field ul{padding-left:16px}.entity-section{margin:24px 0}.entity-section h2{border-bottom:1px solid #34485b;padding-bottom:7px}.entity-section .session-entry-step{flex:0 0 86px;white-space:nowrap}.entity-section dl{display:grid;grid-template-columns:minmax(100px,160px) minmax(0,1fr);gap:6px 14px;padding:12px;border:1px solid #34485b;border-radius:8px}.entity-section dt{color:#a9bdd1;font-weight:650;overflow-wrap:anywhere}.entity-section dd{margin:0;overflow-wrap:anywhere}.entity-section dd p{margin:0 0 5px}.entity-section dd dl{display:block;border:0;padding:0}.entity-section dd ul{margin:3px 0;padding-left:18px}
.faction-day{border:1px solid #34485b;background:#182533;border-radius:10px;margin:12px 0;padding:12px 15px}.faction-day h3{font-size:15px;margin:0 0 10px;color:#e1b77a}.faction-day h3 p{display:inline;margin:0!important}.faction-account{border-left:2px solid #3e5970;padding:6px 12px;margin:8px 0;overflow-wrap:anywhere}.faction-account>div{margin:5px 0}.faction-account>div>strong{font-size:11px;text-transform:uppercase;color:#a9bdd1}.faction-account p{margin:3px 0!important}.faction-extra{border:1px solid #34485b;border-radius:8px;margin:10px 0;padding:9px 12px;background:#16212e}.faction-extra>summary{cursor:pointer;font-weight:650;color:var(--wiki-link)}.faction-count{font-size:11px;background:#2b4255;color:#ddebf6;border-radius:5px;padding:2px 7px;margin-left:auto;white-space:nowrap}.faction-relationship{border:1px solid #34485b;border-radius:9px;padding:10px;margin:10px 0}.faction-relationship-target{font-weight:700;margin-bottom:6px}.faction-relationship-target p{margin:0!important}
.item-custody{background:#1a2c39;border:1px solid #47627e;border-left:3px solid var(--wiki-accent);border-radius:8px;padding:12px 15px;margin-bottom:12px}.item-state-label{font-size:11px;color:#afc6d9;text-transform:uppercase;font-weight:750;letter-spacing:.055em}.item-custody p{margin:4px 0!important}.item-stored{margin-top:16px}.item-state-grid{margin-top:8px}.item-overview{grid-column:1/-1;background:#182533;border:1px solid #34485b;border-radius:8px;padding:12px 14px;min-width:0}.item-overview h2{font-size:16px;margin:0 0 8px}.item-overview p{margin:0!important}.item-review{color:#e5c08b;background:#332d27;border:1px solid #69543a;padding:10px;border-radius:8px}.item-record{border-left:2px solid #3b586e;padding-left:11px}.item-record>strong{color:#abd0ef}.item-record>div{margin-top:6px}.item-record>div>strong{font-size:11px;text-transform:uppercase;color:#a9bdd1}.item-mentions{margin-top:12px}.item-mentions>summary{cursor:pointer;font-weight:650;color:var(--wiki-link)}
.chapter-count{font-size:12px;font-weight:650;color:#a9bdd1;margin-left:8px;white-space:nowrap}.dm-private-banner{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 14px;margin:0 0 14px;background:#352a20;border:1px solid #745b36;border-radius:8px;color:#eac78f}.dm-private-banner strong{text-transform:uppercase;font-size:12px;letter-spacing:.06em}.dm-private-banner span{font-size:13px}.dm-source-notice{border-left:3px solid #e3bc81;padding-left:12px;margin:12px 0;color:#e9d4b5}.dm-ledger{margin:16px 0 20px}.dm-ledger h3{color:#c9ddee;margin-bottom:4px}.dm-ledger-count{color:#a9bdd1;font-size:12px;margin:4px 0!important}.dm-record-label{color:#a9bdd1;font-weight:600;font-size:11px;white-space:normal;text-align:right;margin-left:auto}.dm-record-group .dm-record{margin:5px 0}.dm-locations{display:grid;gap:6px;margin:10px 0}.dm-private-notes{border-color:#745b36}.entity-profile:has(.npc-profile-details:only-child){grid-template-columns:minmax(0,1fr)}.npc-source-label{font-size:12px;color:#a9bdd1;margin:5px 0!important}.npc-relationship-card{border:1px solid #384c60;background:#182533;border-radius:9px;padding:12px 14px;margin:9px 0}.npc-rel-head{display:flex;justify-content:space-between;align-items:center;gap:10px;font-weight:700}.npc-status-badge{display:inline-block;padding:3px 9px;border:1px solid #62768b;border-radius:999px;font-size:12px;color:#dce7f3;white-space:nowrap}.npc-status-friendly,.npc-status-allied{background:#1d342e;color:#9bd1ba;border-color:#355c4c}.npc-status-hostile,.npc-status-enemies{background:#402928;color:#efb0aa;border-color:#79524d}.npc-status-neutral{background:#303746;color:#d9dfeb}.npc-scene-context,.npc-personal-role{padding:10px 12px;border:1px solid #34485b;border-radius:8px;margin:6px 0}.npc-personal-role{border-left:3px solid #b89a68}.npc-event-day{border-top:1px solid #34485b;margin:8px 0;padding:8px 0}.npc-event-day:first-child{border-top:0}.npc-relationship-card .item-review{margin:8px 0}.npc-relationship-card .session-entry{margin-top:8px}.journal-context{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:0 0 14px}.journal-context>div{background:#182533;border:1px solid #34485b;border-radius:8px;padding:10px 12px;min-width:0}.journal-context strong{display:block;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:#a9bdd1}.journal-context span{overflow-wrap:anywhere}.journal-session-title{font-size:17px;font-weight:650;color:#e3bc81;margin-bottom:18px}.journal-quote{border-left:3px solid #b89a68;background:#182533;padding:12px 16px;margin:12px 0;border-radius:0 8px 8px 0}.journal-quote-context{color:#a9bdd1;font-size:13px;margin-top:8px}.journal-quote-context p{display:inline;margin:0}.journal-moment{display:flex;gap:10px;align-items:flex-start;padding:10px 13px;background:#182533;border:1px solid #34485b;border-radius:8px}.journal-moment>div{flex:1;min-width:0}.journal-moment p{margin:0!important}.journal-moment .session-entry{margin-top:8px}.journal-empty{color:#a9bdd1;font-style:italic}.journal-neighbors{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;border-top:1px solid #34485b;padding-top:16px;margin-top:24px}.journal-next{background:#182533;padding:10px 16px;border:1px solid #34485b;border-radius:8px}
@media(max-width:760px){.entity-profile{grid-template-columns:1fr}.entity-portrait>img,.entity-portrait img{max-height:360px}.entity-field{padding:8px}.entity-section dl{display:block}.entity-section dt{margin-top:8px}}

.character-profile-stack{display:flow-root}
.character-profile-stack>.entity-section,.character-card{background:#202b3a;border:1px solid #34485b;border-radius:10px;padding:18px 21px;margin:0 0 10px;color:#e0ecf7}
.character-profile-stack>.entity-section h2,.character-card>h2{margin:0 0 12px;border:0;padding:0;color:inherit}
.character-profile-stack .entity-detail-grid,.character-card .entity-detail-grid{grid-template-columns:1fr;gap:7px}
.character-profile-stack .entity-field,.character-card .entity-field{background:transparent;border:0;padding:3px 0}
.character-profile-stack .entity-field>span,.character-card .entity-field>span{font-size:14px;letter-spacing:0;text-transform:none;color:inherit;font-weight:750}
.character-card.theme-cyan{background:#19343d;color:#d1f2f5;border-color:#41626b}
.character-card.theme-green{background:#19342d;color:#d9eee1;border-color:#41644e}
.character-card.theme-yellow{background:#383521;color:#f7e9ae;border-color:#75683e}
.character-profile-stack .npc-epigraph{display:flow-root;margin:8px 0;font-style:italic}
.npc-epigraph footer{text-align:right;font-weight:700}
.pc-records-heading{font-size:22px;letter-spacing:0;color:var(--wiki-text)}
.pc-records-heading small{display:none}
.journal-table{border-collapse:collapse;width:100%;table-layout:fixed;margin:0 0 12px}
.journal-table th,.journal-table td{text-align:left;vertical-align:top;border:1px solid var(--wiki-line);padding:10px 12px;overflow-wrap:anywhere}
.journal-table thead th{background:#18212e;font-size:13px}
.journal-table tbody th{width:22%;font-weight:600;background:#192330}
.journal-table th:first-child{width:22%}
.journal-table tbody td{background:#141d28}
.journal-table tr:nth-child(even) td{background:#192330}
.journal-table p,.journal-table ul{margin:0 0 6px}
.journal-chapter{font-size:13px;margin-top:5px}
.journal-chapter p{display:inline;margin:0!important}
.timeline-session-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}
.timeline-session-label{min-width:0;font-weight:700;overflow-wrap:anywhere}
.timeline-session-heading .timeline-actions{margin-left:auto;flex:0 0 auto}
.pc-session-group>summary.timeline-session-heading{display:flex;list-style:none}
.pc-session-group>summary.timeline-session-heading::marker{content:''}
.pc-session-group>summary.timeline-session-heading::-webkit-details-marker{display:none}
.pc-session-group>summary .timeline-session-label:before{content:'▸';margin-right:8px}
.pc-session-group[open]>summary .timeline-session-label:before{content:'▾'}
.character-timeline-day:has(>.timeline-session-heading){display:block}
.character-timeline-day>.timeline-session-heading{margin-bottom:10px}
.character-timeline-day:has(>.timeline-session-heading)>.session-entry-list{margin:0;border-left:0;padding-left:0}
.pc-epithet{color:inherit!important;font-weight:700!important}
@media(max-width:480px){.timeline-session-heading .timeline-actions{margin-left:0}.timeline-actions button{padding:6px 8px}}

.journal-more>.journal-table{margin-top:8px}
.npc-events-table th:nth-child(2){width:20%}
.timeline-toolbar{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}
.timeline-filters,.timeline-actions{display:flex;gap:5px;flex-wrap:wrap}
.timeline-toolbar button,.timeline-actions button{border:1px solid var(--wiki-line);border-radius:6px;padding:6px 10px;font:inherit;color:var(--wiki-text);background:#15202c;cursor:pointer;font-size:12px}
.timeline-toolbar button[aria-pressed=true]{background:#35475b}
.character-timeline-day{display:grid;grid-template-columns:minmax(95px,18%) minmax(0,1fr);gap:12px;padding:12px;background:#15202b;border-radius:9px;margin:0 0 10px}
.character-timeline-day[hidden]{display:none}
.timeline-date{font-weight:700}.timeline-date p{margin:0}
.character-timeline-day>.session-entry-list{margin:0;border-left:1px solid #45576b;padding-left:12px}
.character-scene{--scene:#93adc5;--scene-bg:#243342;border-color:color-mix(in srgb,var(--scene) 45%,#253646)}
.character-scene>summary,.character-scene[open]>summary{background:var(--scene-bg);min-height:58px}
.character-scene>summary:before{content:'•';color:var(--scene);font-size:22px}
.scene-heading{display:flex;flex-direction:column;gap:2px;min-width:0}
.scene-heading small{font-size:12px;font-weight:700;color:var(--scene)}
.scene-roleplay{--scene:#e8b35f;--scene-bg:#33302a}
.scene-discovery{--scene:#54c4e0;--scene-bg:#1e3541}
.scene-exploration{--scene:#6dc5a7;--scene-bg:#203b36}
.scene-decision{--scene:#b7a3ed;--scene-bg:#322f45}
.scene-cliffhanger{--scene:#ea9ac8;--scene-bg:#3a2c3e}
.scene-combat{--scene:#eea292;--scene-bg:#412e30}
.pc-scene-details{border-top:1px solid var(--wiki-line);padding-top:8px;margin-top:8px}
.pc-scene-details summary{cursor:pointer;color:var(--wiki-link);font-weight:650}
.pc-scene-details>div{padding:3px 0}
.reader-title:has([data-wiki-route]){position:relative}
.reader-title-actions{display:flex;gap:8px}
@media(max-width:650px){
 .character-timeline-day{grid-template-columns:1fr;gap:6px}
 .journal-table,.journal-table tbody,.journal-table tr,.journal-table th,.journal-table td{display:block;width:100%!important}
 .journal-table thead{position:absolute;width:1px;height:1px;clip:rect(0,0,0,0);overflow:hidden}
 .journal-table tr{margin-bottom:9px}
 .journal-table th,.journal-table td{padding:9px}
 .character-profile-stack>.entity-section,.character-card{padding:14px}
}

.reader-content .quest-reading-card{padding:18px 21px;margin:0 0 10px;background:#202b3a}
.reader-content .quest-reading-card>h2{margin:0 0 12px;color:inherit}
.reader-content .quest-reading-card[data-callout=plain-cyan]{background:#19343d;color:#d1f2f5;border-color:#41626b}
.reader-content .quest-reading-card[data-callout=plain-green]{background:#19342d;color:#d9eee1;border-color:#41644e}
.reader-content .quest-reading-card[data-callout=plain-yellow]{background:#383521;color:#f7e9ae;border-color:#75683e}
.quest-history-table{table-layout:fixed;width:100%;border-collapse:collapse}
.quest-history-table th,.quest-history-table td{border:1px solid var(--wiki-line);padding:9px 10px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.quest-history-table th:first-child{width:18%}.quest-history-table th:nth-child(2){width:15%}
.quest-history-table thead{background:#161e29}
.quest-history-table tbody tr:nth-child(odd){background:#17212e}
.quest-history-table tbody tr:nth-child(even){background:#222e3d}
.quest-history-table tr[hidden]{display:none!important}
.quest-activity-badge{font-size:12px;font-weight:750;text-transform:uppercase;white-space:normal}
.quest-category-advanced,.quest-category-completed{color:#75dc9f}.quest-category-discovery{color:#67d9ea}.quest-category-timeline{color:#b1c4d7}
.quest-progress-head progress{width:100%;height:12px;accent-color:#42bb7c}
.quest-objective-checklist{list-style:none;padding:0}
.quest-objective-complete>span{color:#8fdfb5}
.quest-reward-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.quest-reward-panel{background:#193a31;border:1px solid #41644e;padding:12px;border-radius:8px}
.quest-reward-panel h3{margin:0 0 6px}
.quest-progress-details>summary,.quest-activity-details>summary{font-size:13px;color:inherit;font-weight:650;cursor:pointer}
@media(max-width:650px){.quest-reward-grid{grid-template-columns:1fr}.quest-history-table,.quest-history-table tbody,.quest-history-table tr,.quest-history-table td{display:block;width:100%!important}.quest-history-table thead{position:absolute;width:1px;height:1px;clip:rect(0,0,0,0);overflow:hidden}.quest-history-table tr{margin-bottom:8px}.quest-reading-card{padding:12px!important}}

.item-category-badge{display:block;width:fit-content;font-size:11px;font-weight:750;text-transform:uppercase;padding:3px 7px;border:1px solid #4b6c85;border-radius:6px;margin:0 0 5px;color:#abd8fa;background:#203447}
.item-category-discovery{color:#6ce0ed;border-color:#387985}
.item-category-milestone{color:#76dda0;border-color:#447d59}
.item-category-use,.item-category-state{color:#c7a4ff;border-color:#766298}
.item-category-identification{color:#f7dd85;border-color:#8b7942}
.item-activity-chapter{display:block;font-size:13px}

.reader-content .event-reading-card{background:#202b3a;padding:18px 21px;margin:0 0 10px}
.reader-content .event-reading-card h2{margin:0 0 12px}
.reader-content .event-reading-card[data-callout=plain-dark-cyan]{background:#19343d;color:#d1f2f5;border-color:#41626b}
.event-involvement-table th:first-child,.faction-role-table th:first-child{width:25%}
.faction-activity-table th:nth-child(2){width:24%}
.character-profile-stack .callout{overflow:hidden}
@media(max-width:650px){.reader-content .event-reading-card{padding:12px}}

.reader-title{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 12px}
.reader-title .reader-eyebrow{grid-column:1/-1}
.reader-title h1{margin:3px 0 4px}
.reader-title-actions{justify-content:flex-end}
.character-profile-stack .entity-field>span,.character-card .entity-field>span{display:inline}
.character-profile-stack .entity-field>span:after,.character-card .entity-field>span:after{content:': '}
.character-profile-stack .entity-field>div,.character-card .entity-field>div{display:inline}
.character-profile-stack .entity-field>div>p:first-child,.character-card .entity-field>div>p:first-child{display:inline}
.character-profile-stack li>p:first-of-type,.character-card li>p:first-of-type{display:inline}
.character-profile-stack li,.character-card li{margin:3px 0}
.faction-activity-table .faction-account{padding:0;border:0}
.faction-activity-table .faction-account>p{margin:0}
.reader-content .location-lore.theme-cyan{background:#d9f3f6;color:#064e59;border-color:#9dc6cb}
.reader-content .location-discoveries{clear:both;background:#fff5c4;color:#392e19;border-color:#e0ce82}
.reader-content .location-lore a:not([href^="n-"]),.reader-content .location-discoveries a:not([href^="n-"]){color:#164e80}
.location-event-table th:first-child{width:23%}
.location-event-table th:nth-child(2){width:20%}
.location-event-table .item-activity-chapter{display:block}
.item-activity-extra>summary{cursor:pointer;text-align:right;border-top:1px solid var(--wiki-line);min-height:24px}
.item-activity-extra>summary::marker{color:var(--wiki-accent)}
.item-state-line{margin:.45rem 0}
.reader-content .event-reading-card blockquote{background:#191e24;border:0;border-radius:3px;margin:.65rem .25rem;padding:.75rem 1.2rem;font-style:normal}
.reader-content .event-reading-card blockquote p{margin:.45rem 0 1rem;line-height:1.85}
.reader-content .event-reading-card blockquote p:last-child{margin-bottom:.45rem}
.reader-content .faction-lore.theme-yellow,.reader-content .npc-section.theme-yellow{background:#fff5c4;color:#392e19;border-color:#e0ce82}
.reader-content .faction-lore a:not([href^="n-"]),.reader-content .npc-section.theme-yellow a:not([href^="n-"]){color:#164e80}
.reader-content .faction-significant.theme-cyan{background:#e0eff9;color:#123c64;border-color:#b9d7e9}
.faction-significant .faction-activity-table thead{background:#171d25;color:#fff}
.faction-significant .faction-activity-table tbody tr:nth-child(odd){background:#a3adb8;color:#123c64}
.faction-significant .faction-activity-table tbody tr:nth-child(even){background:#b4bec8;color:#123c64}
.faction-significant .faction-activity-table th,.faction-significant .faction-activity-table td{border-color:#667d95}
.faction-significant .faction-activity-table a:not([href^="n-"]){color:#143e6c}
.faction-relationship-table{width:100%;table-layout:fixed;border-collapse:collapse}
.faction-relationship-table th:first-child{width:15%}
.faction-relationship-table th:nth-child(2){width:max(11%,108px)}
.faction-relationship-table th,.faction-relationship-table td{vertical-align:top;padding:8px;border:1px solid #36515b;text-align:left;overflow-wrap:anywhere}
.faction-relationship-table thead{background:#161e25;color:#e2f1f5}
.faction-relationship-table tbody tr:nth-child(odd){background:#122631}
.faction-relationship-table tbody tr:nth-child(even){background:#193942}
.faction-status-badge{display:inline-block;border:1px solid #8c9daf;border-radius:20px;background:#182530;padding:3px 6px;color:#c1d1df;font-size:12px;font-weight:650;white-space:normal;overflow-wrap:normal;word-break:normal;box-sizing:border-box;max-width:100%}
.faction-inline-details,.item-activity-extra{margin-top:6px}
.faction-inline-details>summary,.item-activity-extra>summary{display:flex;align-items:center;justify-content:flex-end;min-height:24px;list-style:none;cursor:pointer;border-top:1px solid currentColor;color:inherit;font-size:13px;font-weight:650}
.faction-inline-details>summary::-webkit-details-marker,.item-activity-extra>summary::-webkit-details-marker{display:none}
.faction-inline-details>summary:after,.item-activity-extra>summary:after{content:'›';font-size:19px;padding:0 5px}
.faction-inline-details[open]>summary:after,.item-activity-extra[open]>summary:after{content:'⌄'}
.faction-role-table th:first-child{width:12%}.faction-role-table .faction-account{padding:0;border:0;margin:0}.faction-role-table .faction-account>p{margin:0}
@media(max-width:650px){.faction-relationship-table,.faction-relationship-table tbody,.faction-relationship-table tr,.faction-relationship-table td{display:block;width:100%!important}.faction-relationship-table thead{position:absolute;width:1px;height:1px;clip:rect(0,0,0,0);overflow:hidden}.faction-relationship-table tr{margin-bottom:8px}}


@media(max-width:650px){.reader-title{grid-template-columns:1fr}.reader-title-actions{justify-content:flex-start}}
`+journalListCss;

export const characterTimelineScript=String.raw`
for(const group of document.querySelectorAll('[data-quest-filter-group]')){
 for(const button of group.querySelectorAll('[data-quest-filter]'))button.addEventListener('click',()=>{
  for(const b of group.querySelectorAll('[data-quest-filter]'))b.setAttribute('aria-pressed',String(b===button));
  for(const row of group.querySelectorAll('[data-quest-key]'))row.hidden=button.dataset.questFilter!=='all'&&!row.dataset.questKey.split(' ').includes(button.dataset.questFilter);
 });
}

for(const timeline of document.querySelectorAll('[data-character-timeline]')){
 for(const b of timeline.querySelectorAll('[data-timeline-filter]'))b.addEventListener('click',()=>{
  for(const x of timeline.querySelectorAll('[data-timeline-filter]'))x.setAttribute('aria-pressed',String(x===b));
  for(const d of timeline.querySelectorAll('[data-timeline-date]'))d.hidden=b.dataset.timelineFilter!=='all'&&d.dataset.timelineDate!==b.dataset.timelineFilter;
 });
 for(const b of timeline.querySelectorAll('[data-timeline-expand],[data-timeline-collapse]'))b.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();
  const scope=b.closest('.pc-session-group,.character-timeline-day')||timeline;
  const expand=b.hasAttribute('data-timeline-expand');
  if(expand&&scope.matches('details'))scope.open=true;
  for(const d of scope.querySelectorAll('.character-scene'))if(!d.closest('[hidden]'))d.open=expand;
 });
}
`;
