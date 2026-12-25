/* SVG relationship renderer. Uses native Obsidian APIs only (no CDN/network). */
'use strict';
const { RELATION_TYPES } = require('./adapter');
const NS = 'http://www.w3.org/2000/svg';
let graphCounter = 0;
function svg(tag, attrs = {}, parent) {
  const el = (parent?.ownerDocument||document).createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) if (value != null) el.setAttribute(name, String(value));
  if (parent) parent.appendChild(el);
  return el;
}
function hash(str) {
  let n = 2166136261;
  for (const ch of str) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}
/**
 * A deterministic, focus-first radial *tree* layout.
 *
 * The root's relationships are genuine spokes. Each first-hop neighbour owns
 * a contiguous angular sector and its downstream relationships occupy that
 * sector, like smaller spokes. Unlike a spring/force layout, a crowded branch
 * can never pull another branch across the centre. No relationship is deleted.
 *
 * In a densely connected graph the focused spanning tree is planar. Extra
 * (non-tree) edges are routed independently; a graph with arbitrary cross-links
 * cannot promise to be entirely crossing-free without hiding relationships.
 */
function createLayout(nodes, edges, focusId) {
  const positions = new Map();
  if (!nodes.length) return positions;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const adj = new Map(nodes.map(n => [n.id, new Set()]));
  const pairs = new Map();
  for (const e of edges) {
    if (!adj.has(e.source) || !adj.has(e.target) || e.source===e.target) continue;
    adj.get(e.source).add(e.target); adj.get(e.target).add(e.source);
    const key=[e.source,e.target].sort().join('\u0000');
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(e);
  }
  const degree = id => adj.get(id)?.size || 0;
  const nodeOrder = (a,b) => degree(b)-degree(a) ||
    byId.get(a).name.localeCompare(byId.get(b).name) || a.localeCompare(b);
  const root=byId.has(focusId)?focusId:[...byId.keys()].sort(nodeOrder)[0];
  positions.set(root,{x:0,y:0,level:0,parentId:null});

  // BFS only determines *depth*. Select the parent separately, using the
  // strongest documented relationship when several branches reach a node.
  const levels=new Map([[root,0]]),queue=[root];
  for(let i=0;i<queue.length;i++) {
    const id=queue[i];
    for(const other of [...adj.get(id)].sort(nodeOrder)) {
      if(levels.has(other))continue;
      levels.set(other,levels.get(id)+1);queue.push(other);
    }
  }
  const parent=new Map(),children=new Map(queue.map(id=>[id,[]]));
  const priority=e => e.type==='member'?0:e.type==='party_contact'?1:
    e.type==='ally'?2:e.type==='neutral'?3:e.type==='unknown'?4:
    e.type==='party_peer'?5:e.type==='reference'?6:3;
  for(const id of queue.slice(1)) {
    const choices=[...adj.get(id)].filter(candidate=>levels.get(candidate)===levels.get(id)-1);
    choices.sort((a,b)=>{
      const pairEdges=c=>pairs.get([id,c].sort().join('\u0000'))||[];
      return Math.min(...pairEdges(a).map(priority)) - Math.min(...pairEdges(b).map(priority)) ||
        degree(b)-degree(a) || byId.get(a).name.localeCompare(byId.get(b).name) || a.localeCompare(b);
    });
    const p=choices[0];
    parent.set(id,p);children.get(p).push(id);
  }
  const mass=new Map();
  for(const id of [...queue].reverse())
    mass.set(id,1+(children.get(id)||[]).reduce((total,child)=>total+mass.get(child),0));
  const orderKids=kids=>[...kids].sort((a,b)=>mass.get(b)-mass.get(a)||
    byId.get(a).name.localeCompare(byId.get(b).name)||a.localeCompare(b));
  const first=orderKids(children.get(root)||[]);
  if(first.length) {
    // Distribute busy sectors around the wheel rather than adjoining every
    // large cluster. Small sectors still have adequate room for their hub.
    const slots=new Array(first.length);
    first.forEach((id,i)=>{const ix=i%2===0?Math.floor(i/2):first.length-1-Math.floor(i/2);slots[ix]=id;});
    const weight=id=>1+0.40*Math.min(9,mass.get(id)-1);
    const weights=slots.map(weight);
    if(weights.length>1) {
      const top=Math.max(...weights),index=weights.indexOf(top),others=weights.reduce((a,b)=>a+b,0)-top;
      if(top>others)weights[index]=others; // no hub owns more than half of the wheel
    }
    const total=weights.reduce((a,b)=>a+b,0);
    const sectors=[];let cursor=-Math.PI/2;
    for(let i=0;i<slots.length;i++){
      const size=2*Math.PI*weights[i]/total;
      sectors.push({id:slots[i],start:cursor,end:cursor+size,angle:cursor+size/2});
      cursor+=size;
    }
    if(sectors.length===1){
      const mid=-Math.PI/2;
      sectors[0].angle=mid;
      sectors[0].start=mid-0.9;sectors[0].end=mid+0.9;
    }
    const gaps=sectors.map((s,i)=>{
      const next=sectors[(i+1)%sectors.length];
      return ((next.angle-s.angle+2*Math.PI)%(2*Math.PI))||2*Math.PI;
    });
    const minGap=slots.length===1?2*Math.PI:Math.min(...gaps);
    // Tighten simple first-hop webs, but leave the existing multi-hop
    // sector clearances untouched.
    const simple=queue.length===first.length+1&&queue.length<=10;
    const radius1=Math.max(simple?185:225,170/(2*Math.sin(Math.min(Math.PI,minGap)/2))+6);
    const tierDistance=210;
    const minNodeDistance=163;
    for(const sector of sectors){
      const {id,angle,start,end}=sector;
      positions.set(id,{x:radius1*Math.cos(angle),y:radius1*Math.sin(angle),
        parentId:root,level:1,branchId:id,angle,radius:radius1,sectorStart:start,sectorEnd:end});
    }
    /** Each branch owns a wedge; fan its children out in radial tiers. */
    function placeBranch(parentId, wedgeStart, wedgeEnd, parentRadius, depth){
      const kids=orderKids(children.get(parentId)||[]);
      if(!kids.length)return;
      // At depth 3+, siblings with descendants must occupy disjoint angular
      // sub-wedges. Stacking their parents on repeated tiers would let two
      // grandchildren branches overlap even if the parents themselves fit.
      if(kids.some(id=>(children.get(id)||[]).length>0)) {
        const span=wedgeEnd-wedgeStart;
        const weights=kids.map(id=>Math.sqrt(mass.get(id)));
        const total=weights.reduce((a,b)=>a+b,0);
        let radius=Math.max(parentRadius+tierDistance,220*kids.length/Math.max(0.35,span));
        let allocations=[];
        for(let step=0;step<24;step++){
          const margin=Math.min(span*0.15,Math.asin(Math.min(0.95,88/radius)));
          const free=Math.max(0.01,span-2*margin);
          let consumed=0;
          allocations=kids.map((id,i)=>{
            const start=wedgeStart+margin+consumed/total*free;
            consumed+=weights[i];
            const end=wedgeStart+margin+consumed/total*free;
            const angle=(start+end)/2;
            return {id,start,end,angle};
          });
          let minGap=Infinity;
          for(let i=1;i<allocations.length;i++)
            minGap=Math.min(minGap,2*radius*Math.sin((allocations[i].angle-allocations[i-1].angle)/2));
          if(minGap>=171 || allocations.length===1)break;
          radius*=1.16;
        }
        for(const cell of allocations)positions.set(cell.id,{
          x:radius*Math.cos(cell.angle),y:radius*Math.sin(cell.angle),
          parentId,level:depth,branchId:positions.get(parentId)?.branchId||parentId,
          angle:cell.angle,radius,sectorStart:cell.start,sectorEnd:cell.end});
        for(const cell of allocations)
          placeBranch(cell.id,cell.start,cell.end,radius,depth+1);
        return;
      }
      let cursor=0,tier=0;
      while(cursor<kids.length){
        const radius=parentRadius+tierDistance*(tier+1);
        // A boundary margin prevents grandchildren in neighbouring sectors
        // from colliding where two wedges touch.
        const margin=Math.min((wedgeEnd-wedgeStart)*0.22,
          Math.asin(Math.min(0.95,85/radius)));
        const innerStart=wedgeStart+margin, innerEnd=wedgeEnd-margin;
        const usable=Math.max(0,innerEnd-innerStart);
        const capacity=Math.max(1,Math.floor(usable*radius/minNodeDistance));
        const count=Math.min(capacity,kids.length-cursor);
        // Stagger successive tiers. An outer child exactly in line with an
        // inner sibling makes the spoke pass *through* that sibling's portrait.
        // Choose the best phase against the nodes already placed, retaining
        // every child inside its own branch sector.
        const parentPosition=positions.get(parentId);
        const phaseCandidates=count===1
          ?[0,-0.16,0.16,-0.32,0.32,-0.46,0.46]
          :[0,-0.12,0.12,-0.24,0.24,-0.36,0.36,-0.44,0.44];
        const pointSegmentDistance=(point,a,b)=>{
          const dx=b.x-a.x,dy=b.y-a.y;
          const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy||1)));
          return Math.hypot(point.x-a.x-dx*t,point.y-a.y-dy*t);
        };
        let bestCells=null,bestScore=Infinity;
        for(const phase of phaseCandidates){
          const cells=[];
          let score=Math.abs(phase)*12;
          for(let j=0;j<count;j++){
            const unit=(j+0.5+phase)/count;
            const angle=innerStart+usable*unit;
            const step=usable/count;
            const point={x:radius*Math.cos(angle),y:radius*Math.sin(angle)};
            for(const [id,existing] of positions){
              if(id===parentId || id===root)continue;
              const separation=Math.hypot(point.x-existing.x,point.y-existing.y);
              if(separation<168)score+=(168-separation)**2*16;
              const clearance=pointSegmentDistance(existing,parentPosition,point);
              if(clearance<65)score+=(65-clearance)**2*30;
            }
            cells.push({id:kids[cursor+j],angle,
              start:Math.max(innerStart,angle-step/2),
              end:Math.min(innerEnd,angle+step/2)});
          }
          if(score<bestScore-1e-7){bestScore=score;bestCells=cells;}
        }
        const cells=bestCells;
        for(const cell of cells){
          const id=cell.id;
          positions.set(id,{x:radius*Math.cos(cell.angle),y:radius*Math.sin(cell.angle),
            parentId,level:depth,branchId:positions.get(parentId)?.branchId||parentId,
            angle:cell.angle,radius,sectorStart:cell.start,sectorEnd:cell.end});
        }
        // Future layers inherit disjoint cells. Their grandchild spokes
        // cannot migrate across another branch merely because of degree.
        for(const cell of cells){
          if((children.get(cell.id)||[]).length) {
            const span=Math.max(0.13,cell.end-cell.start);
            const half=span/2;
            placeBranch(cell.id,cell.angle-half,cell.angle+half,radius,depth+1);
          }
        }
        cursor+=count;tier++;
      }
    }
    for(const sector of sectors)
      placeBranch(sector.id,sector.start,sector.end,radius1,2);
  }
  // Full-vault view may include disconnected components. Arrange them in
  // separate satellites outside the focused component rather than piling
  // every unvisited node at the centre.
  const remaining=[...byId.keys()].filter(id=>!levels.has(id)).sort(nodeOrder);
  let componentIndex=0;
  const baseOuter=Math.max(0,...[...positions.values()].map(p=>Math.hypot(p.x,p.y)))+420;
  for(const start of remaining){
    if(positions.has(start))continue;
    const group=[start];const seen=new Set(group);
    for(let i=0;i<group.length;i++)for(const other of [...adj.get(group[i])].sort(nodeOrder)){
      if(!levels.has(other)&&!seen.has(other)){seen.add(other);group.push(other);}
    }
    const theta=2*Math.PI*((componentIndex*0.61803398875)%1);
    const cx=baseOuter*Math.cos(theta),cy=baseOuter*Math.sin(theta);
    const ring=Math.max(165,group.length*160/(2*Math.PI));
    group.forEach((id,i)=>{
      const angle=2*Math.PI*i/group.length;
      positions.set(id,{x:cx+(group.length===1?0:ring*Math.cos(angle)),
        y:cy+(group.length===1?0:ring*Math.sin(angle)),level:1,parentId:null});
    });
    componentIndex++;
  }
  return positions;
}
function labelRectangle(x,y,label) {
  const width=Math.max(46,label.length*7.0+20),height=25;
  return {x:x-width/2,y:y-height/2,w:width,h:height};
}
function intersects(a,b,padding=0){
  return a.x < b.x+b.w+padding && a.x+a.w+padding > b.x &&
         a.y < b.y+b.h+padding && a.y+a.h+padding > b.y;
}
/**
 * Calculate edge paths and collision-checked text positions (SVG viewBox units).
 * Parallel edges receive DIFFERENT curves; a label with no free placement is
 * hidden by default but remains available on edge hover/focus/selection.
 */
function computeEdgeGeometry(edges,positions,nodes,focusId='') {
  const groups=new Map();
  for(const edge of edges) {
    const key=[edge.source,edge.target].sort().join('\u0000');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(edge);
  }
  const isSpoke=e=>positions.get(e.source)?.parentId===e.target ||
    positions.get(e.target)?.parentId===e.source;
  const treeSegments=edges.filter(isSpoke).map(e=>({
    edge:e,a:positions.get(e.source),b:positions.get(e.target)
  }));
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const segmentsCross=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<-1e-6 &&
    cross(c,d,a)*cross(c,d,b)<-1e-6;
  const geometries=[];
  const excluded=[];
  for(const n of nodes) {
    const p=positions.get(n.id);if(!p)continue;
    const radius=portraitRadius(n.id,focusId)+13;
    excluded.push({x:p.x-radius,y:p.y-radius,w:radius*2,h:radius*2});
    // A separate obstacle for the caption beneath each portrait.
    const label=shortName(n.name);
    excluded.push({x:p.x-(label.length*7.6+10)/2,y:p.y+portraitRadius(n.id,focusId)+13,w:label.length*7.6+10,h:24});
  }
  const occupied=[];
  const obstacleNodes=nodes.flatMap(n=>{const p=positions.get(n.id);return p?[{id:n.id,...p,clearance:portraitRadius(n.id,focusId)+12}]:[];});
  // Reserve scarce label space for relationships with the focused entity.
  // Other edges remain clickable and expose the complete label on hover.
  const ordered=[...edges].sort((a,b)=>{
    const priority=e=>(e.source===focusId||e.target===focusId?2:0)+(isSpoke(e)?1:0);
    return priority(b)-priority(a);
  });
  for (const edge of ordered) {
    const a=positions.get(edge.source), b=positions.get(edge.target);
    if(!a||!b)continue;
    const dx=b.x-a.x,dy=b.y-a.y,dist=Math.max(1,Math.hypot(dx,dy));
    const ux=dx/dist, uy=dy/dist, nx=-uy, ny=ux;
    const start=portraitRadius(edge.source,focusId)+9,end=portraitRadius(edge.target,focusId)+12;
    const sx=a.x+ux*start,sy=a.y+uy*start,ex=b.x-ux*end,ey=b.y-uy*end;
    const key=[edge.source,edge.target].sort().join('\u0000');
    const family=groups.get(key);
    const index=family.indexOf(edge);
    // Normalize opposite directed edges, so their bends don't collapse together.
    const direction=edge.source===key.split('\u0000')[0]?1:-1;
    const baseBend=(index-(family.length-1)/2)*63*direction;
    // Route around unrelated portrait nodes instead of allowing a straight
    // connection to disappear beneath another character. Preserve the base
    // offset for parallel relationships, and only curve as much as necessary.
    const obstacles=obstacleNodes.filter(n=>n.id!==edge.source&&n.id!==edge.target);
    const nonTree=!isSpoke(edge);
    const otherSpokes=nonTree?treeSegments.filter(spoke=>spoke.edge.source!==edge.source&&spoke.edge.target!==edge.source&&spoke.edge.source!==edge.target&&spoke.edge.target!==edge.target):[];
    const obstacleCost=bend=>{
      const x=(sx+ex)/2+nx*bend,y=(sy+ey)/2+ny*bend;
      let hits=0;
      let previous={x:sx,y:sy};
      for(let t=0.05;t<=1.001;t+=0.05){
        const px=(1-t)*(1-t)*sx+2*(1-t)*t*x+t*t*ex;
        const py=(1-t)*(1-t)*sy+2*(1-t)*t*y+t*t*ey;
        for(const o of obstacles){const dx=px-o.x,dy=py-o.y;if(Math.abs(dx)<=o.clearance&&Math.abs(dy)<=o.clearance&&Math.hypot(dx,dy)<o.clearance)hits++;}
        if(nonTree){
          const current={x:px,y:py};
          for(const spoke of otherSpokes){
            if(segmentsCross(previous,current,spoke.a,spoke.b))hits+=6;
          }
          previous=current;
        }
      }
      return hits*180+Math.abs(bend-baseBend)*0.09+Math.abs(bend)*0.012;
    };
    const baseScore=obstacleCost(baseBend);
    const bend=baseScore<0.001 ? baseBend : [baseBend,...[-240,-180,-130,-85,-45,45,85,130,180,240].map(x=>baseBend+x)]
      .map((value,i)=>({value,cost:i===0?baseScore:obstacleCost(value)}))
      .sort((a,b)=>a.cost-b.cost)[0].value;
    const cx=(sx+ex)/2+nx*bend,cy=(sy+ey)/2+ny*bend;
    const d=`M ${sx.toFixed(2)} ${sy.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
    const label=typeLabel(edge.type),tries=[];
    const at=t=>({x:(1-t)*(1-t)*sx+2*(1-t)*t*cx+t*t*ex,
      y:(1-t)*(1-t)*sy+2*(1-t)*t*cy+t*t*ey});
    const tangent=t=>({x:2*(1-t)*(cx-sx)+2*t*(ex-cx),
      y:2*(1-t)*(cy-sy)+2*t*(ey-cy)});
    for(const t of [0.5,0.37,0.63,0.26,0.74]) {
      const p=at(t),v=tangent(t),len=Math.max(1,Math.hypot(v.x,v.y));
      for(const offset of [-17,17,-30,30,-45,45,0]){
        const x=p.x-v.y/len*offset,y=p.y+v.x/len*offset;
        const box=labelRectangle(x,y,label);
        let collisions=0;
        for(const r of excluded)if(intersects(box,r,3))collisions+=3;
        for(const r of occupied)if(intersects(box,r,5))collisions+=5;
        tries.push({x,y,box,collisions,centerDistance:Math.abs(t-0.5)*40+Math.abs(offset+17)*0.12});
      }
    }
    tries.sort((a,b)=>a.collisions-b.collisions || a.centerDistance-b.centerDistance);
    const best=tries[0];
    const secondary=!!focusId && edge.source!==focusId && edge.target!==focusId;
    const visible=!!best && best.collisions===0 && !(secondary && nodes.length>10);
    if(visible)occupied.push(best.box);
    geometries.push({edge,d,x:best?.x??(sx+ex)/2,y:best?.y??(sy+ey)/2,
      labelWidth:best?.box.w??60,labelHeight:best?.box.h??23,visible,bend});
  }
  return geometries;
}
function subgraph(graph, focusId, scope='local', depth=2, limit=170, showCrossLinks=true, spotlightId='') {
  const allNodes = new Map(graph.nodes.map(n=>[n.id,n]));
  const valid = graph.edges.filter(e=>allNodes.has(e.source)&&allNodes.has(e.target));
  const adjacency = new Map();
  for (const edge of valid) {
    if(!adjacency.has(edge.source))adjacency.set(edge.source,[]);
    if(!adjacency.has(edge.target))adjacency.set(edge.target,[]);
    adjacency.get(edge.source).push(edge.target);
    adjacency.get(edge.target).push(edge.source);
  }
  let keep;
  if (scope==='full' || !allNodes.has(focusId)) {
    const degrees = [...allNodes.keys()].map(id=>[id,(adjacency.get(id)||[]).length]);
    degrees.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
    keep = new Set(degrees.slice(0,limit).map(([id])=>id));
    if(allNodes.has(focusId))keep.add(focusId);
  } else {
    keep=new Set([focusId]);
    let frontier=[focusId];
    for(let i=0;i<(scope==='connected'?Math.max(1,limit):depth);i++) {
      const next=[];
      for(const id of frontier)for(const n of adjacency.get(id)||[]) if(!keep.has(n)&&keep.size<limit){keep.add(n);next.push(n);}
      frontier=next;
      if(!frontier.length||keep.size>=limit)break;
    }
  }
  const allEdges=valid.filter(e=>keep.has(e.source)&&keep.has(e.target));
  let chosen=allEdges;
  let hiddenCrossLinks=0;
  if (!showCrossLinks && scope==='local' && keep.has(focusId)) {
    // A focus-first spanning web: retain ALL edges touching the focus and one
    // explicit supporting relationship for each 2+-hop node. This suppresses
    // cross-links between nearby branches without losing any reachable node.
    const levels=new Map([[focusId,0]]),queue=[focusId];
    for(let i=0;i<queue.length;i++){
      const id=queue[i];
      for(const next of adjacency.get(id)||[]){
        if(!keep.has(next)||levels.has(next))continue;
        levels.set(next,levels.get(id)+1);queue.push(next);
      }
    }
    const selected=new Set(allEdges.filter(e=>e.source===focusId||e.target===focusId));
    const incident=new Map();
    for(const e of allEdges)for(const id of new Set([e.source,e.target])){if(!incident.has(id))incident.set(id,[]);incident.get(id).push(e);}
    const priority=e=>e.type==='reference'?4:e.type==='party_peer'?3:e.type==='unknown'?2:e.origin==='tracking'?0:1;
    for(const id of [...queue].slice(1)){
      if(levels.get(id)===1)continue;
      const possible=(incident.get(id)||[]).filter(e=>
        (e.source===id&&levels.get(e.target)===levels.get(id)-1)||
        (e.target===id&&levels.get(e.source)===levels.get(id)-1));
      possible.sort((a,b)=>priority(a)-priority(b)||
        `${a.source}\0${a.target}\0${a.type}`.localeCompare(`${b.source}\0${b.target}\0${b.type}`));
      if(possible.length)selected.add(possible[0]);
    }
    // Preserve documented organizational relationships between ALL visible
    // nodes, even when neither is directly connected to the focused character.
    // A 2-hop graph must not hide Renaer's Harper affiliation or Laeral's
    // explicit alliance with the Order of the Gauntlet merely because their
    // nodes are already reached through other branches. This does not add
    // nodes or invent relationships; it displays existing indexed evidence.
    const pair=e=>[e.source,e.target].sort().join('\0');
    const membershipPairs=new Set(allEdges.filter(e=>e.type==='member').map(pair));
    const isFactionPair=e=>allNodes.get(e.source)?.type==='faction' ||
      allNodes.get(e.target)?.type==='faction';
    for(const e of allEdges){
      if(e.type==='member')selected.add(e);
      // Preserve the explicitly documented organizational alliance or feud.
      // Generic personal relationships stay under the regular Cross-links
      // filter so the focused tree remains readable.
      if(isFactionPair(e) && (
        (e.type==='ally' || e.type==='enemy') &&
        (e.field==='primary_allies' || e.field==='primary_enemies' ||
         e.field==='faction_relationships' || e.field==='allies' ||
         e.field==='enemies' || membershipPairs.has(pair(e)))
      )) selected.add(e);
    }
    // Reveal only the already visible neighbours of one selected secondary
    // character. Do not expand the hop radius or unleash all cross-links.
    if(spotlightId && spotlightId!==focusId && keep.has(spotlightId))
      for(const e of allEdges)if(e.source===spotlightId||e.target===spotlightId)selected.add(e);
    chosen=allEdges.filter(e=>selected.has(e));
    hiddenCrossLinks=allEdges.length-chosen.length;
  }
  return { nodes:graph.nodes.filter(n=>keep.has(n.id)), edges:chosen,
    hiddenCrossLinks, availableEdges:allEdges.length,
    truncated: graph.nodes.length>keep.size && (scope==='full'||scope==='connected'||keep.size>=limit) };
}
/**
 * Widen a portrait-heavy radial graph when displayed in a wide pane (or
 * increase its vertical spread in a tall pane). This moves node CENTRES, not
 * the SVG artwork, so the circular portraits and captions stay undistorted.
 * The factor is calculated from an immutable base layout and can be reapplied
 * after a resize without compounding the stretch.
 */
function aspectSpread(positions, targetAspect) {
  const ps=[...positions.values()];
  if(ps.length<2 || !Number.isFinite(targetAspect) || targetAspect<=0) return {x:1,y:1};
  const dx=Math.max(...ps.map(p=>p.x))-Math.min(...ps.map(p=>p.x));
  const dy=Math.max(...ps.map(p=>p.y))-Math.min(...ps.map(p=>p.y));
  const ratio=(dx+110)/(dy+115);
  const target=Math.max(0.55,Math.min(3.2,targetAspect));
  if(target>ratio*1.06) return {x:Math.min(2.4,target/ratio),y:1};
  if(target<ratio/1.06) return {x:1,y:Math.min(2.4,ratio/target)};
  return {x:1,y:1};
}
function bounds(positions, targetAspect) {
  const ps=[...positions.values()];
  if(!ps.length) return {x:-250,y:-200,w:500,h:400};
  const minX=Math.min(...ps.map(p=>p.x))-104,maxX=Math.max(...ps.map(p=>p.x))+104;
  const minY=Math.min(...ps.map(p=>p.y))-72,maxY=Math.max(...ps.map(p=>p.y))+94;
  let x=minX,y=minY,w=Math.max(240,maxX-minX),h=Math.max(230,maxY-minY);
  // Make the viewBox the SAME aspect as its canvas. SVG's default meet mode
  // otherwise letterboxes a tall graph into a wide canvas, leaving huge blank
  // side margins even though the user has plenty of space.
  if(Number.isFinite(targetAspect) && targetAspect>0){
    if(w/h<targetAspect){const extra=h*targetAspect-w; x-=extra/2;w+=extra;}
    else {const extra=w/targetAspect-h;y-=extra/2;h+=extra;}
  }
  return {x,y,w,h};
}
function clampPercent(value,fallback=50) {
  const n=Number.parseFloat(String(value??''));
  return Number.isFinite(n)?Math.max(0,Math.min(100,n)):fallback;
}
/** Compute the exact image rectangle for a circular cover crop and its focal point. */
function coverCrop(naturalW,naturalH,size=54,focusX=50,focusY=15){
  if(!(naturalW>0&&naturalH>0&&size>0)) return null;
  const scale=Math.max(size/naturalW,size/naturalH);
  const width=naturalW*scale,height=naturalH*scale;
  const x=-size/2-(width-size)*clampPercent(focusX)/100;
  const y=-size/2-(height-size)*clampPercent(focusY)/100;
  return {x,y,width,height};
}
function toColor(type) { return RELATION_TYPES[type]?.color || RELATION_TYPES.unknown.color; }
function typeLabel(type) { return RELATION_TYPES[type]?.label || type; }
function portraitRadius(id,focus){return id===focus?43:34;}
function relationshipLayer(edge){return edge.type==='member'?'membership':edge.type==='party_peer'?'peers':edge.type==='party_contact'?'contacts':edge.type==='reference'?'reference':'social';}
function edgeIdentity(edge){return JSON.stringify([edge.source,edge.target,edge.type,edge.origin||'',edge.field||'',edge.recordPath||'',edge.recordId||'',edge.date||'']);}
function sidebarLabel(edge,owner){if(edge.type==='member'&&edge.target===owner)return 'Has member';return typeLabel(edge.type);}
function shortName(name) { return name.length>23 ? name.slice(0,20)+'...' : name; }

/** Attach an SVG graph. Interactions: pan, wheel zoom, drag, click select, double-click open. */
// Cache only detached routing geometry, never graph records, edit bindings,
// DOM, or event handlers. Ordered topology and exact coordinates determine
// every input to computeEdgeGeometry. Rebind shapes to fresh edge objects.
function memoizedEdgeGeometry(memo,edges,positions,nodes,focus){
  if(!memo||nodes.length>170||positions.size>170||edges.length>512)return computeEdgeGeometry(edges,positions,nodes,focus);
  const key=JSON.stringify([focus,nodes.map(n=>[n.id,n.name]),edges.map(e=>[e.source,e.target,e.type]),[...positions].map(([id,p])=>[id,p.x,p.y,p.parentId])]);
  // Do not retain unusually large names or paths.
  if(key.length>65536||[...positions.values()].some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return computeEdgeGeometry(edges,positions,nodes,focus);
  // Repeated references to the very same edge object have different indexOf
  // behavior from distinct but identical records; never reuse those inputs.
  const byEdge=new Map(edges.map((e,i)=>[e,i]));
  if(byEdge.size!==edges.length)return computeEdgeGeometry(edges,positions,nodes,focus);
  if(memo.key===key&&memo.shapes){memo.hits=(memo.hits||0)+1;return memo.shapes.map(({index,...shape})=>({...shape,edge:edges[index]}));}
  const result=computeEdgeGeometry(edges,positions,nodes,focus);
  memo.key=key;memo.shapes=result.map(({edge,...shape})=>({index:byEdge.get(edge),...shape}));memo.misses=(memo.misses||0)+1;
  return result;
}
function renderNetwork(host, graph, options={}) {
  host.replaceChildren();
  const focus = options.focusId;
  const scope = options.scope || 'local';
  const selected=subgraph(graph,focus,scope,options.depth||2,options.maxNodes||170,options.crossLinks!==false,options.spotlightId||'');
  const nodes=selected.nodes, edges=selected.edges;
  const canvas=host.ownerDocument.createElement('div');canvas.className='cre-canvas';
  canvas.style.height = options.height || '520px';host.appendChild(canvas);
  const graphSvg=svg('svg',{class:'cre-graph',role:'img','aria-label':'Interactive campaign relationship web'},canvas);
  const prefix = `cre-graph-${++graphCounter}`;
  const markerId = prefix + '-arrow';
  if(!nodes.length){ const empty=canvas.ownerDocument.createElement('div');empty.className='cre-empty';empty.textContent='No matching relationships found. Try including context links or changing the campaign/date.'; canvas.appendChild(empty);return { nodes,edges }; }
  const defs=svg('defs',{},graphSvg);
  for(const type of Object.keys(RELATION_TYPES)){const marker=svg('marker',{id:markerId+'-'+type,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:5,markerHeight:5,orient:'auto'},defs);svg('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:toColor(type)},marker);}
  const linesLayer=svg('g',{'class':'cre-lines'},graphSvg);
  const nodesLayer=svg('g',{'class':'cre-nodes'},graphSvg);
  const positions=createLayout(nodes,edges,focus);
  const baseline=new Map([...positions].map(([id,p])=>[id,{x:p.x,y:p.y}]));
  let appliedSpread={x:1,y:1};
  const viewportAspect=()=>{
    const r=canvas.getBoundingClientRect();
    const w=canvas.clientWidth||r.width||800,h=canvas.clientHeight||r.height||520;
    return w/Math.max(1,h);
  };
  let view=bounds(positions,viewportAspect());
  const edgeShapes=[];
  let activeNode=focus, activeEdge=null;
  const nodeShapes=[];
  const updateView=()=>graphSvg.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);
  updateView();
  const withNode={};for(const n of nodes)withNode[n.id]=n;
  edges.forEach(edge=>{
    const isPrimarySpoke=positions.get(edge.source)?.parentId===edge.target || positions.get(edge.target)?.parentId===edge.source;
    const g=svg('g',{'class':`cre-edge ${isPrimarySpoke?'cre-edge-spoke':'cre-edge-cross'}`,tabindex:'0',role:'button',
      'aria-label':`${withNode[edge.source].name} ${typeLabel(edge.type)} ${withNode[edge.target].name}`},linesLayer);
    const arrow = !['party_peer','reference','family','spouse','partner'].includes(edge.type);
    const path=svg('path',{'class':'cre-edge-line',stroke:toColor(edge.type),
      'stroke-width':edge.type==='reference'?1.2:2.5,fill:'none',
      'stroke-dasharray':edge.type==='reference'?'3 7':edge.type==='party_contact'?'5 4':edge.type==='unknown'?'8 5':edge.type==='party_peer'?'5 4':edge.type==='suspicious'?'6 4':undefined,
      'marker-end':arrow?`url(#${markerId}-${edge.type})`:undefined},g);
    const hit=svg('path',{'class':'cre-edge-hit',stroke:'transparent','stroke-width':19,
      fill:'none','pointer-events':'stroke'},g);
    const chip=svg('g',{'class':'cre-edge-chip','pointer-events':'none'},g);
    const chipRect=svg('rect',{class:'cre-edge-chip-bg',rx:5,ry:5,height:25},chip);
    const text=svg('text',{class:'cre-edge-label','text-anchor':'middle',y:4},chip);
    text.textContent=typeLabel(edge.type);
    const title=svg('title',{},g);title.textContent=`${edge.description||typeLabel(edge.type)}${edge.date?'\n'+edge.date:''}`;
    g.addEventListener('click',evt=>{evt.stopPropagation();activeEdge=edge;activeNode=null;updateActive();options.onSelectEdge?.(edge);});
    g.addEventListener('keydown',evt=>{if(evt.key==='Enter'){activeEdge=edge;activeNode=null;updateActive();options.onSelectEdge?.(edge);}});
    edgeShapes.push({edge,g,path,hit,chip,chipRect,text});
  });
  nodes.forEach((n,i)=>{
    const g=svg('g',{'class':`cre-node cre-type-${n.type}${n.id===focus?' cre-focus':''}`,tabindex:'0',role:'button','aria-label':n.name},nodesLayer);
    const id=prefix+'-portrait-'+i;
    const radius=portraitRadius(n.id,focus);
    const clip=svg('clipPath',{id},defs);svg('circle',{r:radius,cx:0,cy:0},clip);
    if(n.id===focus)svg('circle',{r:radius+10,'class':'cre-focus-halo'},g);
    svg('circle',{r:radius+4,'class':'cre-node-ring'},g);
    svg('circle',{r:radius,'class':'cre-node-fill'},g);
    if(n.imageUrl){
      // Before dimensions load, bias upward instead of cropping full-body
      // portraits at their vertical midpoint (which commonly cuts off heads).
      const portrait=svg('image',{href:n.imageUrl,x:-radius,y:-radius,width:radius*2,height:radius*2,
        'preserveAspectRatio':'xMidYMin slice','clip-path':`url(#${id})`},g);
      if(typeof Image==='function'){
        const img=new Image();
        img.addEventListener('load',()=>{
          if(!canvas.isConnected)return;
          const crop=coverCrop(img.naturalWidth,img.naturalHeight,radius*2,n.portraitFocusX??50,n.portraitFocusY??15);
          if(!crop)return;
          for(const [key,value] of Object.entries(crop)){
            portrait.setAttribute(key,String(value));
          }
          portrait.setAttribute('preserveAspectRatio','none');
        });
        img.src=n.imageUrl;
      }
    }else if(n.type==='party'){
      // Party dashboards often have no primary_image; use a neutral group
      // silhouette rather than treating them as ordinary portrait initials.
      const fill='var(--text-normal)';
      svg('circle',{cx:0,cy:-9,r:7,fill},g);
      svg('circle',{cx:-14,cy:-4,r:5,fill,opacity:0.75},g);
      svg('circle',{cx:14,cy:-4,r:5,fill,opacity:0.75},g);
      svg('path',{d:'M -13 14 C -13 -1 13 -1 13 14 Z',fill},g);
      svg('path',{d:'M -24 14 C -24 3 -13 0 -10 2 L -10 14 Z M 10 14 L 10 2 C 14 0 24 3 24 14 Z',fill,opacity:0.75},g);
    }else {const f=svg('text',{class:'cre-node-fallback',y:8,'text-anchor':'middle'},g);f.textContent=n.name.slice(0,1).toUpperCase();}
    const label=svg('text',{class:'cre-node-label',y:radius+25,'text-anchor':'middle'},g);label.textContent=shortName(n.name);
    const title=svg('title',{},g);title.textContent=`${n.name} (${n.type})`;
    g.addEventListener('click',evt=>{evt.stopPropagation();if(dragged)return;activeNode=n.id;activeEdge=null;updateActive();options.onSelectNode?.(n);});
    g.addEventListener('dblclick',evt=>{evt.preventDefault();evt.stopPropagation();openPortrait(n);});
    // Obsidian's own context menu must be invoked on the portrait, not on
    // the SVG canvas as a whole. Suppressing the browser menu only when a
    // consumer supplies the Obsidian menu keeps standalone previews usable.
    g.addEventListener('contextmenu',evt=>{
      if(!options.onNodeContextMenu)return;
      evt.preventDefault();evt.stopPropagation();options.onNodeContextMenu(n,evt);
    });
    g.addEventListener('keydown',evt=>{if(evt.key==='Enter'){activeNode=n.id;activeEdge=null;updateActive();options.onSelectNode?.(n);}if(evt.key==='o')openPortrait(n);});
    nodeShapes.push({n,g});
  });
  function updateActive(){
    for(const {n,g} of nodeShapes)g.classList.toggle('cre-selected',n.id===activeNode);
    for(const {edge,g} of edgeShapes)g.classList.toggle('cre-selected',edge===activeEdge);
  }
  function geometry(reuse=false){
    const layouts=reuse?memoizedEdgeGeometry(options.geometryMemo,edges,positions,nodes,focus):computeEdgeGeometry(edges,positions,nodes,focus);
    const byEdge=new Map(layouts.map(item=>[item.edge,item]));
    for(const {edge,g,path,hit,chip,chipRect} of edgeShapes){
      const shape=byEdge.get(edge);if(!shape)continue;
      path.setAttribute('d',shape.d);
      hit.setAttribute('d',shape.d);
      chip.setAttribute('transform',`translate(${shape.x.toFixed(2)},${shape.y.toFixed(2)})`);
      chipRect.setAttribute('x',String(-shape.labelWidth/2));
      chipRect.setAttribute('y',String(-shape.labelHeight/2));
      chipRect.setAttribute('width',String(shape.labelWidth));
      g.classList.toggle('cre-label-collision',!shape.visible);
    }
    for(const {n,g} of nodeShapes){const p=positions.get(n.id);g.setAttribute('transform',`translate(${p.x},${p.y})`);}
  }
  updateActive();
  let userAdjusted=false, geometryReady=false;
  let lastViewportAspect=viewportAspect();
  const refit=(force=false)=>{
    const ratio=viewportAspect();
    if(!force && Math.abs(ratio-lastViewportAspect)<0.015)return;
    lastViewportAspect=ratio;
    const next=aspectSpread(baseline,ratio);
    const sx=next.x/appliedSpread.x,sy=next.y/appliedSpread.y;
    for(const p of positions.values()){p.x*=sx;p.y*=sy;}
    appliedSpread=next;
    // Initial mount only needs final spread geometry. Resizes that alter the
    // viewport but not positions only need a viewBox update. Drag work stays live.
    if(!geometryReady||sx!==1||sy!==1){geometry(!userAdjusted);geometryReady=true;}
    if(!userAdjusted) view=bounds(positions,ratio);
    else {
      const cx=view.x+view.w/2,cy=view.y+view.h/2;
      // Keep the user's pan/zoom, but match the new canvas aspect ratio.
      const width=view.h*ratio;
      view={x:cx-width/2,y:cy-view.h/2,w:width,h:view.h};
    }
    updateView();
  };
  refit(true);
  const Observer=canvas.ownerDocument.defaultView?.ResizeObserver;
  const observer=typeof Observer==='function' ? new Observer(()=>refit()) : null;
  observer?.observe(canvas);
  let pointer=null,dragged=false;
  let previousPortraitRelease=null;
  let lastPortraitOpen=null;
  const openPortrait=n=>{
    // The native dblclick event may follow the second pointerup. Open once.
    const now=Date.now();
    if(lastPortraitOpen?.id===n.id && now-lastPortraitOpen.at<650)return;
    lastPortraitOpen={id:n.id,at:now};
    options.onOpenNode?.(n);
  };
  const coord=evt=>{
    const rect=graphSvg.getBoundingClientRect();
    return {x:view.x+(evt.clientX-rect.left)*view.w/rect.width,y:view.y+(evt.clientY-rect.top)*view.h/rect.height};
  };
  graphSvg.addEventListener('pointerdown',evt=>{
    if(evt.button!==0)return;
    // Do not capture clicks on relationship lines: SVG-level pointer capture
    // retargets click/dblclick to the canvas, bypassing the edge handler.
    if(evt.target.closest?.('.cre-edge'))return;
    const group=evt.target.closest?.('.cre-node');
    const node=group && nodeShapes.find(o=>o.g===group)?.n;
    pointer={id:evt.pointerId,nodeId:node?.id || null,start:coord(evt),clientX:evt.clientX,clientY:evt.clientY,origin:{...view},position:node?{...positions.get(node.id)}:null};
    dragged=false;
    // Capture on the portrait group, not the outer SVG. This keeps click
    // events targeted on the node even when dragging was possible.
    (group||graphSvg).setPointerCapture?.(evt.pointerId);
  });
  graphSvg.addEventListener('pointermove',evt=>{
    if(!pointer||pointer.id!==evt.pointerId)return;
    const at=coord(evt);
    const dx=at.x-pointer.start.x,dy=at.y-pointer.start.y;
    if(Math.hypot(dx,dy)>3){dragged=true;userAdjusted=true;}
    if(pointer.nodeId){const p=positions.get(pointer.nodeId);p.x=pointer.position.x+dx;p.y=pointer.position.y+dy;geometry();}
    else {const rect=graphSvg.getBoundingClientRect();view.x=pointer.origin.x-(evt.clientX-pointer.clientX)*pointer.origin.w/rect.width;view.y=pointer.origin.y-(evt.clientY-pointer.clientY)*pointer.origin.h/rect.height;updateView();}
  });
  graphSvg.addEventListener('pointerup',evt=>{
    if(pointer?.id===evt.pointerId && pointer.nodeId && !dragged){
      const now=Date.now();
      const current={id:pointer.nodeId,at:now,x:evt.clientX,y:evt.clientY};
      const prev=previousPortraitRelease;
      if(prev && prev.id===current.id && now-prev.at<=450 &&
        Math.hypot(prev.x-current.x,prev.y-current.y)<=9){
        const node=nodeShapes.find(o=>o.n.id===current.id)?.n;
        if(node)openPortrait(node);
        previousPortraitRelease=null;
      }else previousPortraitRelease=current;
    }else previousPortraitRelease=null;
    pointer=null;setTimeout(()=>{dragged=false;},70);
  });
  graphSvg.addEventListener('pointercancel',()=>{pointer=null;previousPortraitRelease=null;});
  graphSvg.addEventListener('wheel',evt=>{
    evt.preventDefault();const mouse=coord(evt),factor=evt.deltaY>0?1.12:0.89;
    userAdjusted=true;view={x:mouse.x-(mouse.x-view.x)*factor,y:mouse.y-(mouse.y-view.y)*factor,w:view.w*factor,h:view.h*factor};updateView();
  },{passive:false});
  const controls=canvas.ownerDocument.createElement('div');controls.className='cre-web-zoom';canvas.appendChild(controls);for(const [label,factor] of [['+',0.8],['−',1.25]]){const b=canvas.ownerDocument.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',factor<1?'Zoom in':'Zoom out');b.addEventListener('click',()=>{const cx=view.x+view.w/2,cy=view.y+view.h/2;userAdjusted=true;view={x:cx-view.w*factor/2,y:cy-view.h*factor/2,w:view.w*factor,h:view.h*factor};updateView()});controls.appendChild(b);}
  const reset=canvas.ownerDocument.createElement('button');reset.type='button';reset.className='cre-reset';reset.textContent='Fit graph';reset.addEventListener('click',()=>{userAdjusted=false;view=bounds(positions,viewportAspect());updateView();});canvas.appendChild(reset);
  if(selected.truncated){const note=canvas.ownerDocument.createElement('div');note.className='cre-truncated';note.textContent=`Showing at most ${options.maxNodes||170} of ${graph.nodes.length} entities`;canvas.appendChild(note);}
  return {nodes,edges,hiddenCrossLinks:selected.hiddenCrossLinks,availableEdges:selected.availableEdges,
    selectNode(id){activeNode=id;activeEdge=null;updateActive();},
    selectEdge(edge){if(!edges.includes(edge))return false;activeNode=null;activeEdge=edge;updateActive();return true;},
    resetView(){userAdjusted=false;view=bounds(positions,viewportAspect());updateView();},
    destroy(){observer?.disconnect();}};
}
module.exports = { memoizedEdgeGeometry, renderNetwork, subgraph, createLayout, computeEdgeGeometry, toColor, typeLabel, aspectSpread, bounds, coverCrop, clampPercent, relationshipLayer, edgeIdentity, sidebarLabel, portraitRadius };

