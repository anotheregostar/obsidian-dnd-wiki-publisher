import {rewritePcLinks} from './pc-labels.js';
import { readerCss,characterTimelineScript,readerPage,readerHome,type ReaderGroups,type ReaderLink } from '../ui/reader.js';
import {sessionNativeCss,sessionNativeScript} from '../ui/session-native.js';
import { loadInventory, type InventoryEntry } from './inventory.js';
import { dateKey } from './chronology.js';
import { isCharacterNote } from '../renderers/entity-pages.js';
import { isDmSummary, isPlayerJournal, summaryKind } from './summaries.js';
import { CorePreview } from './core-compat.js';
import { bodyContracts, bodyType, structuralBody, coreBodyTail } from './templates.js';
import { carouselCss, carouselScript } from '../ui/carousel.js';
import { nativeInfoboxCss,nativeInfoboxScript } from '../ui/native-infobox.js';
import { pcTabsCss,pcTabsScript } from '../ui/pc-tabs.js';
import {buildRelationshipDataset,embedRelationshipGraph,embedNpcRelationshipGraph,relationshipDataScript} from '../ui/relationship-data.js';
import {relationshipBrowserBundle,relationshipCss} from '../ui/relationship-browser.js';
import { nativeWikilinkCss } from '../ui/native-wikilinks.js';
import { registerDashboards,renderDashboard,renderVaultDashboard } from '../ui/dashboards.js';
import { dashboardCss,navigationScript } from '../ui/dashboard-style.js';
import { makeNavigationIndex,searchPage,archivePage,savedPage } from '../ui/web-navigation.js';
import { webNavigationScript,webNavigationCss } from '../ui/web-navigation-assets.js';
import { appearanceHead,appearanceCss,appearanceScript } from '../ui/appearance.js';
import { brandingAssets } from '../ui/branding-assets.js';
import { ExportError, fail, safePath, type Audience, type Diagnostic, type VaultReader, type Note } from './model.js';
import { parseNote } from './parse.js';
import { project } from './visibility.js';
import { Resolver } from './links.js';
import { Assets } from './assets.js';
import { escape, Renderer } from './render.js';
export interface BuildOptions { audience:Audience; notes:string[]; assetRoots?:string[]; campaigns?:string[]; campaignPreview?:boolean; pcTabsPreview?:boolean }
export interface BuildResult { files:Map<string,Uint8Array>; diagnostics:Diagnostic[]; pages:number; renderedPages:{slug:string;title:string;html:string}[]; preview?:{rendered:number;blocked:number;unsupported:number} }
export const siteCss='.infobox table{table-layout:fixed}.infobox th{width:38%}.infobox td,.infobox th{overflow-wrap:anywhere;white-space:normal}.infobox ul{padding-left:1.1rem}:root{color-scheme:dark}body{font:17px/1.6 system-ui,sans-serif;background:#18191a;color:#ddd;max-width:1150px;margin:auto;padding:2rem}a{color:#b3d8ff}.callout{background:#222b3b;color:#b3d8ff;padding:1rem;border-radius:8px;margin:1rem 0;overflow:auto}.callout[data-callout="plain-cyan"],.callout[data-callout="plain-dark-cyan"]{background:#16333a;color:#80e9ff}.callout[data-callout="plain-green"]{background:#18382c;color:#a5ffd6}.callout[data-callout="plain-yellow"]{background:#463d1a;color:#fff8b3}.infobox{float:right;width:32%;margin:0 0 1rem 1.5rem;padding:1rem;border:1px solid #666}img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}td,th{padding:.5rem;border:1px solid #666}figure{margin:1rem 0}nav{margin-bottom:2rem}@media(max-width:750px){body{padding:1rem}.infobox{float:none;width:auto;margin:0}table{display:block;overflow:auto}}';
export const siteDocument=(title:string,body:string)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\'; style-src \'self\'; script-src \'self\'; base-uri \'none\'; form-action \'none\'"><title>'+escape(title)+(body.startsWith('<div class="reader-shell')?' · Obelisk Wiki':'')+'</title><link rel="stylesheet" href="site.css">'+(body.startsWith('<div class="reader-shell')?appearanceHead:'')+'</head><body>'+body+(body.includes('class="wiki-carousel"')?'<script src="carousel.js" defer></script>':'')+(body.includes('class="wiki-infobox ')?'<script src="infobox.js" defer></script>':'')+((body.includes('data-character-timeline')||body.includes('data-quest-filter-group'))?'<script src="character-timeline.js" defer></script>':'')+(body.includes('data-session-widget')?'<script src="session-native.js" defer></script>':'')+(body.includes('class="pc-records"')?'<script src="pc-tabs.js" defer></script>':'')+(body.includes('wiki-relationship-graph')?'<script src="relationship-data.js" defer></script><script src="relationship-web.js" defer></script>':'')+ (body.startsWith('<div class="reader-shell')?'<script src="navigation.js" defer></script><script src="navigation-index.js" defer></script>'+(body.includes('data-wiki-tool="search"')?'<script src="search-index.js" defer></script>':'')+'<script src="web-navigation.js" defer></script>':'')+'</body></html>';
export async function build(vault:VaultReader,options:BuildOptions):Promise<BuildResult> {
  if(!['players','dm'].includes(options.audience))fail('INVALID_AUDIENCE');
  const bulk=!!options.campaigns?.length;
  if(!options.notes.length&&!bulk)fail('EXPLICIT_NOTE_SCOPE_REQUIRED');
  if(options.notes.length&&bulk)fail('MIXED_EXPORT_SCOPE');
  if(options.campaignPreview&&(options.audience!=='dm'||!bulk))fail('DM_CAMPAIGN_PREVIEW_ONLY');
  if(options.pcTabsPreview&&!options.campaignPreview)fail('PC_TABS_PRIVATE_PREVIEW_ONLY');
  const paths=(await vault.list()).sort();const notes:Note[]=[];const diagnostics:Diagnostic[]=[];
  let pageNotes:Note[];const entries=new Map<string,InventoryEntry>();
  if(bulk){
    const inventory=await loadInventory(vault,paths,options.campaigns!,options.audience);
    notes.push(...inventory.notes);
    for(const e of inventory.entries)entries.set(e.path,e);
    pageNotes=notes.filter(n=>entries.get(n.path)?.disposition==='page'&&(options.audience==='dm'||!entries.get(n.path)?.dmOnly));
    if(inventory.entries.some(e=>e.disposition==='review'))diagnostics.push({code:'INVENTORY_REVIEW_REQUIRED',severity:'warning'});
  }else{
  for(const p of [...new Set(options.notes)].sort()) {
    safePath(p);
    if(!p.endsWith('.md')||!paths.includes(p))fail('NOTE_NOT_FOUND');
    // Scope cannot accidentally expose tooling/resources; phase 1 needs selected campaign notes only.
    if(!p.startsWith('1-Campaigns/'))fail('NOTE_OUTSIDE_CAMPAIGN_SCOPE');
    if(options.audience==='players'&&p.split('/').slice(2,-1).some(s=>s.toLowerCase()==='dm summary notes')){notes.push({path:p,data:{},body:''});continue;}
    notes.push(parseNote(p,new TextDecoder().decode(await vault.read(p))));
  }
  pageNotes=notes;
  }
  const visible=new Map(pageNotes.map(n=>[n.path,project(n,options.audience,diagnostics)] as const).filter((entry):entry is [string,NonNullable<typeof entry[1]>]=>!!entry[1]));
  const dashboards=options.campaignPreview?await registerDashboards(vault,paths,notes,visible,entries,options.campaigns!,diagnostics):undefined;
  const dashboardPaths=new Set(dashboards?.pages.map(d=>d.note.path)??[]);
  const slugs=new Set<string>();for(const n of visible.values()){if(slugs.has(n.slug))fail('DUPLICATE_ROUTE');slugs.add(n.slug);}
  const roots=(options.assetRoots??[]).map(safePath);
  const assetPaths=roots.length?paths.filter(p=>roots.some(root=>p.startsWith(root+'/'))):paths;
  const assets=new Assets(vault,assetPaths,options.audience,diagnostics);
  const resolver=new Resolver(notes,visible,diagnostics);
  const templates=new Map<string,string>();
  for(const type of new Set([...visible.values()].map(bodyType).filter(t=>t!==undefined))){
    if(![...visible.values()].some(n=>bodyType(n)===type&&(type==='npc'||structuralBody(n)||(options.audience==='dm'&&coreBodyTail(n)!==undefined))))continue;
    const body=bodyContracts[type].body;
    const matches=paths.filter(p=>p.split('/').pop()===body+'.md');
    if(matches.length>1)fail('AMBIGUOUS_TEMPLATE');
    if(matches.length)templates.set(body,new TextDecoder().decode(await vault.read(matches[0])));
  }
  // Tracking is private supporting context. Never build its Core index for a player build.
  const core=options.audience==='dm'?await CorePreview.load(vault,paths,[...visible.values()],diagnostics):undefined;
  const renderer=new Renderer(options.audience,resolver,assets,diagnostics,templates,core,options.pcTabsPreview?vault:undefined);
  const renderedPages:BuildResult['renderedPages']=[];
  const files=new Map<string,Uint8Array>();const enc=new TextEncoder();
  let nav='<h1>'+ (options.audience==='players'?'Player':'DM')+' Wiki</h1><ul>';
  const preview={rendered:0,blocked:0,unsupported:0};
  const groups:ReaderGroups=new Map();
  const previewPages:{entry:InventoryEntry;link:ReaderLink;html:string}[]=[];
  for(const n of visible.values()){
    if(dashboardPaths.has(n.path))continue;
    let html:string,status:ReaderLink['status']='rendered';
    const assetsBefore=options.campaignPreview?new Set(assets.files.keys()):undefined;
    if(options.campaignPreview&&!bodyType(n)&&!summaryKind(n)&&!isCharacterNote(n)&&!isPlayerJournal(n)&&!isDmSummary(n)){
      status='unsupported';preview.unsupported++;
      html='<section class="callout"><h2>Renderer not implemented yet</h2><p>This canonical page is present in the vault. Its source content is withheld from this preview until its renderer is implemented.</p></section>';
    }else{
      try{html=rewritePcLinks(await renderer.page(n),visible.values(),options.audience);if(options.campaignPreview)preview.rendered++;}
      catch(e){
        if(!options.campaignPreview||!(e instanceof ExportError))throw e;
        status='blocked';preview.blocked++;
        for(const p of assets.files.keys())if(!assetsBefore!.has(p))assets.files.delete(p);
        diagnostics.push({code:'PREVIEW_PAGE_BLOCKED',severity:'warning'});
        html='<section class="callout"><h2>Page needs refinement</h2><p>Rendering stopped: '+escape(e.code)+'. Source content was not emitted.</p></section>';
      }
    }
    if(options.campaignPreview){
      const e=entries.get(n.path)!;
      // The private reader shell carries the status; remove only the renderer's
      // exact leading preview notice, never authored content.
      const notice='<p><strong>Local Campaign Core compatibility preview; not yet parity-certified.</strong></p>';
      if(html.startsWith(notice))html=html.slice(notice.length);
      const link:ReaderLink={slug:n.slug,title:n.title,status,...(e.kind==='sessionsummary'?{date:dateKey(n.data.session_date)}:{})};
      if(!groups.has(e.campaign))groups.set(e.campaign,new Map());
      const group=groups.get(e.campaign)!;
      if(!group.has(e.kind))group.set(e.kind,[]);
      group.get(e.kind)!.push(link);
      previewPages.push({entry:e,link,html});
    }else{
      renderedPages.push({slug:n.slug,title:n.title,html});
      files.set(n.slug+'.html',enc.encode(siteDocument(n.title,'<nav><a href="index.html">Wiki index</a></nav><main><h1>'+escape(n.title)+'</h1>'+html+'</main>')));
      nav+='<li><a href="'+n.slug+'.html">'+escape(n.title)+'</a></li>';
    }
  }
  if(options.campaignPreview){
    const rows=previewPages.filter(p=>p.link.status==='rendered').map(p=>({note:visible.get(p.entry.path)!,kind:p.entry.kind}));
    for(const d of dashboards!.pages)rows.push({note:d.note,kind:d.kind});
    for(const d of dashboards!.pages){
      const entry=entries.get(d.note.path)!,link:ReaderLink={slug:d.note.slug,title:d.note.title,status:'rendered'};
      const html=rewritePcLinks(await renderDashboard(d,rows,dashboards!,renderer,assets),visible.values(),options.audience);
      if(!groups.has(entry.campaign))groups.set(entry.campaign,new Map());
      const group=groups.get(entry.campaign)!;if(!group.has(entry.kind))group.set(entry.kind,[]);group.get(entry.kind)!.push(link);
      previewPages.push({entry,link,html});preview.rendered++;
    }
    if(options.pcTabsPreview&&core){
      const rendered=previewPages.filter(p=>p.link.status==='rendered');
      const portraits=new Map<string,string>();
      for(const p of rendered){const m=/<(?:div|figure) class="native-info-art">[\s\S]*?<img src="(assets\/[a-f0-9]{64}\.(?:png|webp))"/.exec(p.html);if(m)portraits.set(p.entry.path,m[1]);}
      const data=buildRelationshipDataset(rendered.map(p=>visible.get(p.entry.path)!),[...core.owners.values()],resolver,portraits);
      for(const p of rendered.filter(p=>p.entry.kind==='player'))p.html=embedRelationshipGraph(p.html,p.entry.campaign,p.link.slug);
      for(const p of rendered.filter(p=>p.entry.kind==='npc')){const g=data[p.entry.campaign];if(g&&(g.nodes.some(n=>n.id===p.link.slug)||g.focusAliases[p.link.slug]))p.html=embedNpcRelationshipGraph(p.html,p.entry.campaign,p.link.slug);}
      files.set('relationship-data.js',enc.encode(relationshipDataScript(data)));
      files.set('relationship-web.js',await relationshipBrowserBundle());
    }
    const vaultHome=rewritePcLinks(await renderVaultDashboard(dashboards!,rows,renderer,assets),visible.values(),options.audience);
    for(const {entry,link,html} of previewPages){
      renderedPages.push({slug:link.slug,title:link.title,html});
      files.set(link.slug+'.html',enc.encode(siteDocument(link.title,readerPage(groups,entry.campaign,entry.kind,link.slug,link.title,html,link.status))));
    }
    files.set('index.html',enc.encode(siteDocument('DnD Wiki',readerHome(groups,preview,vaultHome))));
    const index=makeNavigationIndex(previewPages.filter(p=>p.link.status==='rendered').map(p=>({slug:p.link.slug,title:p.link.title,campaign:p.entry.campaign,kind:p.entry.kind,html:p.html})),options.campaigns!);
    files.set('search.html',enc.encode(siteDocument('Search the campaign wiki',searchPage(groups,index.routes))));
    files.set('sessions.html',enc.encode(siteDocument('Session archive',archivePage(groups,rows))));
    files.set('saved.html',enc.encode(siteDocument('Your saved pages',savedPage(groups))));
    files.set('navigation-index.js',enc.encode(index.routeJS));
    files.set('search-index.js',enc.encode(index.searchJS));
    files.set('web-navigation.js',enc.encode(webNavigationScript));
  }else files.set('index.html',enc.encode(siteDocument('DnD Wiki',nav+'</ul>')));
  const linkCss=options.campaignPreview?nativeWikilinkCss(previewPages.filter(p=>p.link.status==='rendered').map(p=>visible.get(p.entry.path)!)):'';
  files.set('site.css',enc.encode(siteCss+carouselCss+readerCss+sessionNativeCss+nativeInfoboxCss+(options.pcTabsPreview?pcTabsCss+relationshipCss:'')+linkCss+(options.campaignPreview?dashboardCss+webNavigationCss+appearanceCss:'')));
  if([...files.values()].some(b=>new TextDecoder().decode(b).includes('class="wiki-carousel"')))files.set('carousel.js',enc.encode(carouselScript));
  if([...files.values()].some(b=>new TextDecoder().decode(b).includes('class="wiki-infobox ')))files.set('infobox.js',enc.encode(nativeInfoboxScript));
  if(options.campaignPreview){
    files.set('navigation.js',enc.encode(navigationScript));
    files.set('wiki-appearance.js',enc.encode(appearanceScript));
    for(const [name,data] of Object.entries(brandingAssets))files.set(name,Buffer.from(data,'base64'));
  }
  if(options.pcTabsPreview)files.set('pc-tabs.js',enc.encode(pcTabsScript));
  if([...files.values()].some(b=>(new TextDecoder().decode(b).includes('data-character-timeline')||new TextDecoder().decode(b).includes('data-quest-filter-group'))))files.set('character-timeline.js',enc.encode(characterTimelineScript));
  if([...files.values()].some(b=>new TextDecoder().decode(b).includes('data-session-widget')))files.set('session-native.js',enc.encode(sessionNativeScript));
  for(const [name,data] of assets.files)files.set(name,data);
  return {files,diagnostics,pages:visible.size,renderedPages,...(options.campaignPreview?{preview}:{})};
}
