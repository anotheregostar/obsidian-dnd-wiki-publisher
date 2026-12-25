import adapter from '../vendor/campaign-relations/adapter.js';
import policy from '../vendor/campaign-relations/record-policy.js';
import {dateKey,linkTarget} from '../core/chronology.js';
import type {ProjectedNote,Metadata,Note} from '../core/model.js';
import type {Resolver} from '../core/links.js';
import {escape} from '../core/render.js';
export interface GraphNode{id:string;name:string;type:string;route:string;imageUrl?:string;portraitFocusX?:number;portraitFocusY?:number}
export interface GraphEdge{source:string;target:string;type:string;status:string;description:string;notes:string;interactions:string[];date:string;origin:string;sourceRoute?:string;historical?:{date:string;status:string;description:string}[]}
export interface CampaignGraph{nodes:GraphNode[];edges:GraphEdge[];views:Record<string,number[]>;dates:string[];focusAliases:Record<string,string>}
export type RelationshipDataset=Record<string,CampaignGraph>;
export function buildRelationshipDataset(notes:ProjectedNote[],owners:Note[],resolver:Resolver,portraits:Map<string,string>=new Map()):RelationshipDataset{
 const result:RelationshipDataset={};
 const eligible=notes.filter(n=>!policy.isHidden(n.data)&&adapter.isEntity(n.data)&&typeof n.data.campaign==='string'&&n.path.split('/')[1]===n.data.campaign);
 for(const campaign of [...new Set(eligible.map(n=>String(n.data.campaign)))]){
  const byPath=new Map(eligible.filter(n=>n.data.campaign===campaign).map(n=>[n.path,n]));
  const ownerList=owners.filter(n=>n.data.campaign===campaign&&!policy.isHidden(n.data)&&n.data.type==='sessiontracking'&&dateKey(n.data.session_date));
  const records=[...byPath.values(),...ownerList].map(n=>({path:n.path,fm:n.data}));
  const resolve=(raw:string,from:string,camp:string):string|null=>{
   if(!raw||raw.includes('#')||camp.toLowerCase()!==campaign.toLowerCase())return null;
   try{const n=resolver.find(linkTarget(raw),from,true);return n&&byPath.has(n.path)?n.path:null;}catch{return null;}
  };
  const plain=(value:unknown,from:string):string=>{
   if(typeof value!=='string')return '';
   return value.replace(/\[\[([^\]]+)\]\]/g,(_,inside:string)=>{
    const [ref,label]=inside.split('|');const path=resolve(ref,from,campaign);return path?(label||byPath.get(path)?.title||'Linked note'):'[Unavailable]';
   }).replace(/[\u0000-\u001f]+/g,' ').trim();
  };
  const dates=[...new Set(ownerList.map(n=>dateKey(n.data.session_date)!))].sort();
  const graph:CampaignGraph={nodes:[],edges:[],views:{},dates,focusAliases:{}};
  const edgeMap=new Map<string,number>();
  const snapshot=(key:string,asOf='',includeUndatedHistorical=false)=>{
   const g=adapter.buildRelations(records,resolve,{campaign,asOf,includeUndatedHistorical,contextLinks:true,partyPeers:true,includePending:false});
   if(!graph.nodes.length){
    graph.nodes=g.nodes.flatMap(n=>{
     const projected=byPath.get(n.id);if(!projected)return [];
     for(const persona of n.personaNotes??[]){const path=typeof persona==='string'?persona:persona.path;const alias=path&&byPath.get(path);if(alias)graph.focusAliases[alias.slug]=projected.slug;}
     const imageUrl=portraits.get(n.id);
     const x=Number(projected.data.relationship_portrait_x??50),y=Number(projected.data.relationship_portrait_y??15);
     return [{id:projected.slug,name:projected.title,type:n.type,route:projected.slug+'.html',...(imageUrl&&/^assets\/[a-f0-9]{64}\.(?:png|webp)$/.test(imageUrl)?{imageUrl}:{}),portraitFocusX:Number.isFinite(x)?Math.max(0,Math.min(100,x)):50,portraitFocusY:Number.isFinite(y)?Math.max(0,Math.min(100,y)):15}];
    });
   }
   const allowedIds=new Set(graph.nodes.map(n=>n.id));
   const indexes:number[]=[];
   for(const e of g.edges){
    const a=byPath.get(e.source),b=byPath.get(e.target);if(!a||!b||!allowedIds.has(a.slug)||!allowedIds.has(b.slug))continue;
    const from=e.recordPath??e.source;
    const source=notes.find(n=>n.path===from)||notes.find(n=>n.data.campaign===campaign&&n.data.type==='sessionsummary'&&dateKey(n.data.session_date)===e.date);
    const edge:GraphEdge={source:a.slug,target:b.slug,type:e.type,status:plain(e.status,from),description:plain(e.description,from),notes:plain(e.notes,from),interactions:(e.interactions??[]).map(v=>plain(v,from)).filter(Boolean),date:e.date??'',origin:e.origin??'',...(source?{sourceRoute:source.slug+'.html'}:{}),historical:(e.historical??[]).map(h=>({date:h.date,status:plain(h.status,from),description:plain(h.description,from)}))};
    const k=JSON.stringify(edge);let i=edgeMap.get(k);if(i===undefined){i=graph.edges.length;graph.edges.push(edge);edgeMap.set(k,i);}indexes.push(i);
   }
   graph.views[key]=[...new Set(indexes)];
  };
  snapshot('current');
  for(const date of dates){snapshot(date,date);snapshot(date+'+undated',date,true);}
  result[campaign]=graph;
 }
 return result;
}
export const relationshipDataScript=(data:RelationshipDataset)=>'window.CampaignRelationshipData='+JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')+';\n';
export function embedRelationshipGraph(html:string,campaign:string,slug:string):string{
 const panel=/<div class="pc-tab-panel" role="tabpanel" id="pc-panel-relationships" aria-labelledby="pc-tab-relationships" tabindex="0" hidden>/;
 if(!panel.test(html))return html;
 return html.replace(panel,m=>m+'<section class="campaign-relations-extended wiki-relationship-graph" data-campaign="'+escape(campaign)+'" data-focus="'+escape(slug)+'" aria-label="Interactive relationship graph"><div class="rel-web-toolbar"><strong>Relationship web</strong><div class="rel-web-switch"><button type="button" data-view="graph" aria-pressed="true">Graph</button><button type="button" data-view="list" aria-pressed="false">List</button></div></div><div data-graph-view><div class="rel-web-controls"></div><div class="rel-web-summary" aria-live="polite"></div><div class="rel-web-layout"><div class="rel-web-canvas"></div><aside class="rel-web-inspector" aria-label="Selected relationship">Select a portrait or relationship.</aside></div><div class="rel-web-legend"></div></div><p class="rel-web-nojs">Interactive view loads when the Relationships tab is opened. The list below remains readable.</p></section><div class="rel-web-list">').replace(/(<\/div>)(?=<div class="pc-tab-panel" role="tabpanel" id="pc-panel-backstory")/,'</div>$1');
}

export function embedNpcRelationshipGraph(html:string,campaign:string,slug:string):string{
 const marker='<div class="npc-native-relationships">';
 if(!html.includes(marker))return html;
 return html.replace(marker,'<section class="campaign-relations-extended wiki-relationship-graph" data-campaign="'+escape(campaign)+'" data-focus="'+escape(slug)+'" data-depth="1" data-height="600" aria-label="Interactive relationship graph"><div class="rel-web-toolbar"><strong>Relationship web</strong><div class="rel-web-switch"><button type="button" data-view="graph" aria-pressed="true">Graph</button><button type="button" data-view="list" aria-pressed="false">List</button></div></div><div data-graph-view><div class="rel-web-controls"></div><div class="rel-web-summary" aria-live="polite"></div><div class="rel-web-layout"><div class="rel-web-canvas"></div><aside class="rel-web-inspector" aria-label="Selected relationship">Select a portrait or relationship.</aside></div><div class="rel-web-legend"></div></div><p class="rel-web-nojs">Interactive view loads when this page opens. The list below remains readable.</p></section>'+'<div class="npc-native-relationships rel-web-list">');
}
