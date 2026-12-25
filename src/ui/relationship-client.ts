import native from '../vendor/campaign-relations/render.js';
import type {CampaignGraph,GraphNode,GraphEdge,RelationshipDataset} from './relationship-data.js';
declare global {interface Window{CampaignRelationshipData?:RelationshipDataset}}
const make=<K extends keyof HTMLElementTagNameMap>(tag:K,host:HTMLElement,cls='',text=''):HTMLElementTagNameMap[K]=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;host.append(el);return el};
const btn=(host:HTMLElement,text:string,action:()=>void)=>{const b=make('button',host,'',text);b.type='button';b.addEventListener('click',action);return b};
const validRoute=(route:unknown):route is string=>typeof route==='string'&&/^n-[a-f0-9]{24}\.html$/.test(route);
const link=(host:HTMLElement,label:string,route:unknown)=>{if(!validRoute(route))return make('span',host,'',label);const a=make('a',host,'',label);a.href=route;return a};
const select=(host:HTMLElement,label:string,options:[string,string][],value:string,change:()=>void)=>{const wrap=make('label',host,'rel-web-field');make('span',wrap,'',label);const el=make('select',wrap);el.setAttribute('aria-label',label);for(const [v,t] of options){const o=make('option',el,'',t);o.value=v;}el.value=value;el.addEventListener('change',change);return el;};
const check=(host:HTMLElement,label:string,checked:boolean,change:()=>void)=>{const wrap=make('label',host,'rel-web-check');const x=make('input',wrap);x.type='checkbox';x.checked=checked;x.setAttribute('aria-label',label);x.addEventListener('change',change);make('span',wrap,'',label);return x;};
function mount(root:HTMLElement,data:CampaignGraph){
 const panel=root.closest<HTMLElement>('#pc-panel-relationships');
 const fallback=root.nextElementSibling as HTMLElement|null;
 const view=root.querySelector<HTMLElement>('[data-graph-view]')!,controls=root.querySelector<HTMLElement>('.rel-web-controls')!,summary=root.querySelector<HTMLElement>('.rel-web-summary')!,canvas=root.querySelector<HTMLElement>('.rel-web-canvas')!,inspector=root.querySelector<HTMLElement>('.rel-web-inspector')!,legend=root.querySelector<HTMLElement>('.rel-web-legend')!;
 const allNodes=new Map(data.nodes.map(n=>[n.id,n]));
 const initial=data.focusAliases[root.dataset.focus??'']??root.dataset.focus??'';
 if(!allNodes.has(initial)){summary.textContent='No visible graph entity for this note.';return;}
 let focus=initial, graphMode=true,mounted=false,rendered:ReturnType<typeof native.renderNetwork>|undefined;
 let currentEdges:GraphEdge[]=[];
 const scope=select(controls,'Reach',[['local','Nearby'],['connected','Connected'],['full','Entire campaign']],'local',draw);
 const depth=select(controls,'Hops',[['1','1 hop'],['2','2 hops'],['3','3 hops'],['4','4 hops']],root.dataset.depth==='1'?'1':'2',draw);
 const date=select(controls,'As of session',[['current','Current'],...data.dates.slice().reverse().map(d=>[d,d] as [string,string])],'current',draw);
 const type=select(controls,'Connections',[['all','All relationship types'],['social','Personal / social'],['member','Membership'],['party','Party encounters'],['reference','Context references']],'all',draw);
 const toggles=make('div',controls,'rel-web-toggles');
 const cross=check(toggles,'Cross-links',false,draw),peers=check(toggles,'Fellow PCs',false,draw),context=check(toggles,'Context links',false,draw),undated=check(toggles,'Undated notes',false,draw);
 const home=btn(toggles,'Reset focus',()=>{focus=initial;draw()});
 const initialList=fallback;
 const graphButton=root.querySelector<HTMLButtonElement>('[data-view=graph]')!,listButton=root.querySelector<HTMLButtonElement>('[data-view=list]')!;
 function toggle(mode:boolean){
  graphMode=mode;view.hidden=!mode;
  if(initialList)initialList.hidden=mode;
  graphButton.setAttribute('aria-pressed',String(mode));listButton.setAttribute('aria-pressed',String(!mode));
  if(mode)draw();else{rendered?.destroy?.();rendered=undefined;canvas.replaceChildren();}
 }
 graphButton.addEventListener('click',()=>toggle(true));listButton.addEventListener('click',()=>toggle(false));
 for(const a of document.querySelectorAll<HTMLAnchorElement>('.reader-outline a[href^="#"]'))a.addEventListener('click',()=>{const dest=document.getElementById(a.hash.slice(1));if(dest&&fallback?.contains(dest))toggle(false)});
 root.querySelector<HTMLElement>('.rel-web-nojs')!.hidden=true;
 if(initialList)initialList.hidden=true;
 function graphEdgeKind(e:GraphEdge){return e.type==='member'?'member':e.type==='party_peer'||e.type==='party_contact'?'party':e.type==='reference'?'reference':'social'}
 function draw(){
  if(!graphMode||panel?.hidden)return;
  mounted=true;home.disabled=focus===initial;depth.disabled=scope.value!=='local';undated.disabled=date.value==='current';
  const key=date.value==='current'?'current':date.value+(undated.checked?'+undated':'');
  currentEdges=(data.views[key]??[]).map(i=>data.edges[i]).filter(Boolean).filter(e=>(e.type!=='party_peer'||peers.checked)&&(e.type!=='reference'||context.checked||type.value==='reference')&&(type.value==='all'||graphEdgeKind(e)===type.value));
  rendered?.destroy?.();
  rendered=native.renderNetwork(canvas,{nodes:data.nodes,edges:currentEdges},{focusId:focus,scope:scope.value,depth:Number(depth.value),maxNodes:170,height:root.dataset.height==='600'?'600px':'500px',crossLinks:cross.checked,onSelectNode:showNode,onSelectEdge:showEdge,onOpenNode:n=>{if(validRoute(n.route))location.href=n.route}});
  summary.textContent=rendered.nodes.length+' entities · '+rendered.edges.length+' connections'+((rendered.hiddenCrossLinks??0)>0?' · '+rendered.hiddenCrossLinks+' cross-links hidden':'')+(date.value!=='current'?' · historical view'+(undated.checked?' (includes undated notes)':''):'');
  legend.replaceChildren();
  const kinds=[...new Set(rendered.edges.map(e=>e.type))].sort();
  for(const k of kinds){const item=make('span',legend,'rel-web-key');const sw=make('span',item,'rel-web-swatch');sw.style.backgroundColor=native.toColor(k);make('span',item,'',native.typeLabel(k));}
  if(!rendered.edges.length)make('span',legend,'','No relationships match these filters.');
  showNode(allNodes.get(focus)!);
 }
 function showNode(n:GraphNode){
  inspector.replaceChildren();
  const heading=make('div',inspector,'rel-web-selected');if(n.imageUrl&&/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(n.imageUrl)){const image=make('img',heading);image.src=n.imageUrl;image.alt='';}
  const info=make('div',heading);make('strong',info,'',n.name);make('div',info,'rel-web-muted',n.type==='player'?'Player character':n.type==='npc'?'NPC':n.type==='party'?'Party':'Faction');
  const actions=make('div',inspector,'rel-web-actions');link(actions,'Open note',n.route);
  if(n.id!==focus)btn(actions,'Centre graph',()=>{focus=n.id;scope.value='local';draw()});
  const nearby=(rendered?.edges??[]).filter(e=>e.source===n.id||e.target===n.id);
  make('h3',inspector,'',nearby.length+' visible connections');
  if(!nearby.length)make('p',inspector,'rel-web-muted','No connections in the current graph selection.');
  for(const e of nearby){const other=allNodes.get(e.source===n.id?e.target:e.source);const text=(e.source===n.id?'To ':'From ')+(other?.name??'Unknown')+' · '+native.typeLabel(e.type);const b=btn(inspector,text,()=>{rendered?.selectEdge?.(e);showEdge(e)});b.className='rel-web-edge-item';b.style.borderLeftColor=native.toColor(e.type);}
 }
 function showEdge(e:GraphEdge){
  inspector.replaceChildren();
  const a=allNodes.get(e.source),b=allNodes.get(e.target);make('h3',inspector,'',(a?.name??'Unknown')+' → '+(b?.name??'Unknown'));
  const badge=make('span',inspector,'rel-web-status',e.status||native.typeLabel(e.type));badge.style.borderColor=native.toColor(e.type);
  if(e.date)make('p',inspector,'rel-web-muted','As of '+e.date);
  if(e.type==='reference'||e.type==='party_peer'||e.type==='party_contact')make('p',inspector,'rel-web-muted','This is a documented reference, shared roster or group encounter, not a personal social bond.');
  if(e.description)make('p',inspector,'',e.description);
  if(e.interactions.length){make('h4',inspector,'','Recorded interactions');const ul=make('ul',inspector);for(const interaction of e.interactions)make('li',ul,'',interaction);}
  if(e.notes&&e.notes!==e.description)make('p',inspector,'',e.notes);
  if(e.historical?.length){const d=make('details',inspector);make('summary',d,'','Earlier recorded states');for(const h of e.historical){make('p',d,'',h.date+' · '+(h.status||'Unclassified')+'\n'+h.description);}}
  const actions=make('div',inspector,'rel-web-actions');if(a)link(actions,'Open '+a.name,a.route);if(b)link(actions,'Open '+b.name,b.route);if(e.sourceRoute)link(actions,'Source note / session',e.sourceRoute);btn(actions,'Back to focus',()=>{rendered?.selectNode?.(focus);showNode(allNodes.get(focus)!)});
 }
 if(!panel?.hidden)draw();
 if(panel)new MutationObserver(()=>{if(!panel.hidden&&graphMode&&!mounted)draw();}).observe(panel,{attributes:true,attributeFilter:['hidden']});
}
for(const root of document.querySelectorAll<HTMLElement>('.wiki-relationship-graph')){
 try{const data=window.CampaignRelationshipData?.[root.dataset.campaign??''];if(data)mount(root,data);}catch{root.querySelector<HTMLElement>('.rel-web-summary')!.textContent='Graph unavailable. The original relationship list is still available.';const list=root.nextElementSibling as HTMLElement|null;if(list)list.hidden=false;}
}
