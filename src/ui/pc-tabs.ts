import type {CorePreview} from '../core/core-compat.js';
import type {Renderer} from '../core/render.js';
import {renderCharacter,type EntityPageContext} from '../renderers/entity-pages.js';
import {parseNote} from '../core/parse.js';
import {project} from '../core/visibility.js';
import {extractLegacyBody} from '../core/legacy-body.js';
import {basename,linkTarget} from '../core/chronology.js';
import {array,type ProjectedNote,type VaultReader} from '../core/model.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
import relationshipEngine from '../vendor/campaign-core/entity-activity-index/relationships.js';
import sanitizeHtml from 'sanitize-html';
const empty=(message:string)=>'<p class="pc-empty">'+message+'</p>';
export async function renderIncomingPCRelationships(note:ProjectedNote,c:EntityPageContext,core:CorePreview){
 const actors=c.notes.filter(n=>n.path!==note.path&&n.data.campaign===note.data.campaign&&['npc','player','pc'].includes(String(n.data.type).toLowerCase())&&!policy.isHidden(n.data));
 const resolve=(ref:unknown)=>{if(typeof ref!=='string'||linkTarget(ref).includes('#'))return undefined;const found=c.resolve(linkTarget(ref));return found&&found.data.campaign===note.data.campaign?{path:found.path,basename:basename(found.path)}:undefined;};
 let cards='';
 for(const actor of actors){
  const group=relationshipEngine.aggregate(core.index.rows,{campaign:String(note.data.campaign),sourcePath:actor.path,resolve}).find(g=>g.counterpart.path===note.path);
  if(!group)continue;
  const title=sanitizeHtml(await c.value(actor.title),{allowedTags:[],allowedAttributes:{}});
  const status=sanitizeHtml(await c.value(group.statusLabel),{allowedTags:[],allowedAttributes:{}});
  cards+='<details class="session-entry pc-incoming"><summary><span class="session-entry-title">'+title+' → '+sanitizeHtml(await c.value(note.title),{allowedTags:[],allowedAttributes:{}})+'</span><span class="pc-relationship-status">'+status+'</span></summary><div class="session-entry-inner">'+await c.value('[['+actor.path+']]')+await c.value(group.description);
  for(const h of group.history)cards+='<div class="pc-rel-history"><strong>'+h.date+'</strong>'+await c.value(h.interaction)+'</div>';
  cards+='</div></details>';
 }
 return cards?'<section class="entity-section pc-incoming-section"><h2>Relationships toward this character</h2><p>Directional records: the other character’s recorded status, not an inferred reciprocal status.</p><div class="session-entry-list">'+cards+'</div></section>':'';
}
export async function renderPCTabsPreview(note:ProjectedNote,c:EntityPageContext,core:CorePreview,vault:VaultReader,renderer:Renderer){
 const {relationships}=await core.profileHistoryParts(note,'character',c.value,true,true);
 const timeline=await core.pcSceneTimeline(note,c);
 const ref=array(note.data.backstory_note);
 let backstory=empty('No linked backstory has been selected.');
 if(ref.length===1&&typeof ref[0]==='string'){
  const target=linkTarget(ref[0]).replace(/\.md$/i,'');
  const prefix='1-Campaigns/'+String(note.data.campaign)+'/2 - The Party/Backstories/';
  const matches=core.paths.filter(p=>p.startsWith(prefix)&&p.endsWith('.md')&&(p.slice(0,-3)===target||basename(p)===target));
  if(matches.length===1){
   try{
    const n=parseNote(matches[0],new TextDecoder().decode(await vault.read(matches[0])));
    const projected=project(n,'dm',[]);
    if(projected&&!policy.isHidden(n.data)){
     const authored=extractLegacyBody(n.body);
     backstory=await renderer.markdown(authored.markdown,projected,[],false,true);
     if(authored.omittedBlocks||authored.omittedControls||authored.unterminated)c.diagnostic('PC_BACKSTORY_AUTHORING_CONTROLS_OMITTED');
    }else backstory=empty('Linked backstory is withheld.');
   }catch{backstory=empty('Linked backstory needs review before rendering.');}
  }else backstory=empty(matches.length?'Multiple backstory matches; selection required.':'Linked backstory not found.');
 }
 const incoming=await renderIncomingPCRelationships(note,c,core);
 const legacy=array(note.data.legacy_relationships);
 const legacyHtml=legacy.length?'<section class="entity-section"><h2>Character profile relationships</h2>'+await c.value(legacy)+'</section>':'';
 const tabs=[
  ['journals','Player Journals',''],
  ['timeline','Timeline',timeline||empty('No matching session activity recorded.')],
  ['relationships','Relationships',(relationships||'')+incoming+legacyHtml||empty('No indexed directional relationships or profile relationships.')],
  ['backstory','Backstory',backstory]
 ];
 return renderCharacter(note,c,{timeline,relationships,backstory,render(journals){
  tabs[0][2]=journals||empty('No player journals indexed yet.');
  return '<section class="pc-records" aria-label="Character records"><div class="pc-records-heading"><span>Character Records</span><small>Read-only · Campaign preview</small></div><div class="pc-tab-list" role="tablist" aria-label="Character records">'+tabs.map(([id,label],i)=>'<button type="button" id="pc-tab-'+id+'" role="tab" aria-selected="'+(i===0)+'" aria-controls="pc-panel-'+id+'" tabindex="'+(i===0?0:-1)+'">'+label+'</button>').join('')+'</div>'+tabs.map(([id,label,content],i)=>'<div class="pc-tab-panel" role="tabpanel" id="pc-panel-'+id+'" aria-labelledby="pc-tab-'+id+'" tabindex="0"'+(i===0?'':' hidden')+'>'+content+'</div>').join('')+'</section>';
 }});
}
export const pcTabsCss=String.raw`
.pc-records{clear:both;margin-top:1.5rem;border:1px solid var(--wiki-line);border-radius:12px;background:var(--wiki-panel);overflow:hidden}.pc-records-heading{display:flex;justify-content:space-between;gap:1rem;padding:14px 18px 8px;color:var(--wiki-accent);letter-spacing:.1em;font-weight:700;font-size:12px}.pc-records-heading small{color:var(--wiki-dim);letter-spacing:0;font-weight:400}.pc-tab-list{display:flex;flex-wrap:wrap;gap:5px;padding:0 12px;border-bottom:1px solid var(--wiki-line)}.pc-tab-list button{font:inherit;font-weight:600;color:var(--wiki-dim);border:0;border-bottom:3px solid transparent;padding:12px 15px;background:none;cursor:pointer}.pc-tab-list button[aria-selected=true]{color:var(--wiki-accent);border-bottom-color:var(--wiki-accent);background:#243040;border-radius:6px 6px 0 0}.pc-tab-panel{padding:15px 18px;min-height:130px}.pc-tab-panel[hidden]{display:none!important}.pc-tab-panel>.entity-section:first-child{margin-top:0;border:0;background:none;padding:0}.pc-tab-panel>.entity-section h2{font-size:1rem}.pc-profile-grid{max-width:100%}.pc-epithet{color:var(--wiki-accent);font-weight:600}.pc-epigraph{border-left:3px solid var(--wiki-accent);padding:8px 14px;font-style:italic;color:var(--wiki-dim);margin:12px 0}.pc-session-group{border:1px solid var(--wiki-line);border-radius:8px;margin:10px 0;padding:10px;background:var(--wiki-panel2)}.pc-session-group>summary{font-weight:700;cursor:pointer;color:var(--wiki-accent)}.pc-session-group>.session-entry-list{margin-top:10px}.pc-empty{color:var(--wiki-dim)}.pc-tab-panel>p{max-width:75ch;line-height:1.8}.pc-relationship-status{font-size:12px;border:1px solid var(--wiki-line);border-radius:20px;padding:2px 8px;color:var(--wiki-accent);margin-right:12px}.pc-rel-history{padding:10px 0;border-top:1px solid var(--wiki-line)}.pc-tab-list button:focus-visible{outline:2px solid var(--wiki-accent);outline-offset:-3px}@media(max-width:650px){.pc-tab-list button{flex:1 1 40%;padding:9px 6px;font-size:13px}.pc-records-heading{font-size:10px}.pc-tab-panel{padding:12px}.pc-records-heading small{font-size:10px}}
`;
export const pcTabsScript=String.raw`
for(const root of document.querySelectorAll('.pc-records')){
 const tabs=[...root.querySelectorAll('[role=tab]')],panels=[...root.querySelectorAll('[role=tabpanel]')];
 function activate(tab,focus=false){for(const t of tabs){t.setAttribute('aria-selected',String(t===tab));t.tabIndex=t===tab?0:-1}for(const p of panels)p.hidden=p.id!==tab.getAttribute('aria-controls');if(focus)tab.focus()}
 for(const a of document.querySelectorAll('.reader-outline a[href^="#"]')){a.addEventListener('click',()=>{const target=document.getElementById(a.getAttribute('href').slice(1));const panel=target?.closest('.pc-tab-panel');if(panel){const t=tabs.find(b=>b.getAttribute('aria-controls')===panel.id);if(t)activate(t)}})}
 for(const tab of tabs){tab.addEventListener('click',()=>activate(tab));tab.addEventListener('keydown',e=>{let i=tabs.indexOf(tab);if(e.key==='ArrowRight')i=(i+1)%tabs.length;else if(e.key==='ArrowLeft')i=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=tabs.length-1;else return;e.preventDefault();activate(tabs[i],true)})}
}
`;
