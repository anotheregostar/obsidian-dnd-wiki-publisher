/** Obelisk Wiki appearance is a local, cosmetic preference: no campaign reads or writes. */
export const appearanceChoices=['monolith','archive','waystone','rune'] as const;
export type AppearanceChoice=typeof appearanceChoices[number];
export const appearanceDefault={icon:'archive',palette:'monolith'} as const;
const labels:Record<AppearanceChoice,string>={monolith:'Monolith',archive:'Archive',waystone:'Waystone',rune:'Rune'};
const paletteLabels:Record<AppearanceChoice,string>={monolith:'Monolith · graphite & lavender',archive:'Archive · forest & brass',waystone:'Waystone · midnight & ice',rune:'Rune · charcoal & copper'};
const optionList=(selected:AppearanceChoice,palette=false)=>appearanceChoices.map(key=>'<option value="'+key+'"'+(key===selected?' selected':'')+'>'+(palette?paletteLabels[key].replace('&','&amp;'):labels[key])+'</option>').join('');
export function wikiBrand(){
 return '<a class="reader-brand" href="index.html"><img class="reader-mark" data-wiki-brand-icon src="branding/archive/monolith/glyph.png" width="32" height="32" alt="" aria-hidden="true"><span class="wiki-brand-name">Obelisk <span class="wiki-brand-product">Campaign Wiki</span></span></a>';
}
export function wikiAppearanceSettings(){
 // Native details/select controls are keyboard and screen-reader accessible.
 return '<details class="wiki-appearance" data-wiki-appearance hidden><summary aria-label="Wiki appearance settings">Appearance</summary><div class="wiki-appearance-panel"><div class="wiki-appearance-heading"><strong>Make it yours</strong><span>Only changes this wiki on this browser.</span></div><div class="wiki-appearance-preview"><img src="branding/archive/monolith/app.png" data-wiki-appearance-preview width="72" height="72" alt=""><div><strong data-wiki-appearance-label aria-live="polite">Archive · Monolith</strong><div class="wiki-appearance-swatches" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div></div><label>Icon<select data-wiki-icon>'+optionList(appearanceDefault.icon)+'</select></label><label>Colour palette<select data-wiki-palette>'+optionList(appearanceDefault.palette,true)+'</select></label><div class="wiki-appearance-actions"><button type="button" data-wiki-appearance-reset>Reset defaults</button><button type="button" data-wiki-appearance-close>Done</button></div><small data-wiki-appearance-storage role="status" hidden>Changes are temporary because browser storage is unavailable.</small></div></details>';
}
export const appearanceHead='<link rel="icon" type="image/png" href="branding/archive/monolith/favicon.png" data-wiki-favicon><script src="wiki-appearance.js"></script>';
// External same-origin script; no inline script/style or CSP changes. Initialize palette
// in the head before the first reading-view paint, then sync controls on DOM ready.
export const appearanceScript=String.raw`(()=>{
'use strict';
const key='obelisk.wiki.appearance.v1',allowed=new Set(['monolith','archive','waystone','rune']);
const defaults=Object.freeze({icon:'archive',palette:'monolith'});
const label=v=>v.charAt(0).toUpperCase()+v.slice(1);
const clean=v=>({icon:allowed.has(v?.icon)?v.icon:defaults.icon,palette:allowed.has(v?.palette)?v.palette:defaults.palette});
let storageOk=true,state={...defaults};
try{state=clean(JSON.parse(localStorage.getItem(key)||'null'));}catch(e){storageOk=false;try{localStorage.removeItem(key);storageOk=true;}catch{}}
const asset=name=>'branding/'+state.icon+'/'+state.palette+'/'+name+'.png';
function apply(){
 document.documentElement.dataset.wikiIcon=state.icon;
 document.documentElement.dataset.wikiPalette=state.palette;
 const favicon=document.querySelector('[data-wiki-favicon]');if(favicon)favicon.setAttribute('href',asset('favicon'));
 for(const img of document.querySelectorAll('[data-wiki-brand-icon]'))img.setAttribute('src',asset('glyph'));
 for(const img of document.querySelectorAll('[data-wiki-appearance-preview]'))img.setAttribute('src',asset('app'));
 for(const select of document.querySelectorAll('[data-wiki-icon]'))select.value=state.icon;
 for(const select of document.querySelectorAll('[data-wiki-palette]'))select.value=state.palette;
 for(const out of document.querySelectorAll('[data-wiki-appearance-label]'))out.textContent=label(state.icon)+' · '+label(state.palette);
 for(const n of document.querySelectorAll('[data-wiki-appearance-storage]'))n.hidden=storageOk;
}
function persist(reset=false){
 try{if(reset)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(state));storageOk=true;}catch{storageOk=false;}
}
function start(){
 for(const details of document.querySelectorAll('[data-wiki-appearance]')){
  const summary=details.querySelector('summary');
  details.hidden=false;
  details.querySelector('[data-wiki-icon]').addEventListener('change',e=>{state=clean({...state,icon:e.target.value});persist();apply();});
  details.querySelector('[data-wiki-palette]').addEventListener('change',e=>{state=clean({...state,palette:e.target.value});persist();apply();});
  details.querySelector('[data-wiki-appearance-reset]').addEventListener('click',()=>{state={...defaults};persist(true);apply();});
  const close=()=>{details.open=false;summary.focus();};
  details.querySelector('[data-wiki-appearance-close]').addEventListener('click',close);
  details.addEventListener('keydown',e=>{if(e.key==='Escape'&&details.open){e.preventDefault();close();}});
  document.addEventListener('pointerdown',e=>{if(details.open&&!details.contains(e.target))details.open=false;});
 }
 apply();
}
apply();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
window.addEventListener('storage',e=>{if(e.key===key||e.key===null){try{state=clean(JSON.parse(e.newValue||'null'));storageOk=true;}catch{state={...defaults};}apply();}});
})();`;

// Exact original swatch families, with contrast-adjusted neutral surfaces and
// accessible reading accents. Only neutral/chrome styles are overridden below;
// semantic callouts, item/quest status, graph edge colors and Wikilinks remain.
export const appearancePalettes={
 monolith:{bg:'#19191f',panel:'#22232a',panel2:'#2b2b35',line:'#525361',text:'#f0eff8',dim:'#b9bacb',accent:'#c9b3fa',link:'#e6e3fd',shade:'#32313d',header:'#1d1d25',swatches:['#22232A','#777A8C','#C9B3FA','#E6E3FD']},
 archive:{bg:'#102322',panel:'#10302f',panel2:'#1a3b39',line:'#496660',text:'#f2e8d8',dim:'#b3c7bf',accent:'#e5c690',link:'#f2e1c8',shade:'#27433d',header:'#112b29',swatches:['#10302F','#537671','#9F7B42','#F2E1C8']},
 waystone:{bg:'#101c2e',panel:'#15243d',panel2:'#1e314c',line:'#465e7d',text:'#f9ead5',dim:'#b6cbdd',accent:'#aad6f8',link:'#d1e9fb',shade:'#2a425d',header:'#132138',swatches:['#15243D','#688CB5','#AAD6F8','#F9EAD5']},
 rune:{bg:'#251e1b',panel:'#392d28',panel2:'#49382f',line:'#795e4e',text:'#f7e2c6',dim:'#cfbbaa',accent:'#ff9866',link:'#f7cfac',shade:'#563c31',header:'#30251f',swatches:['#392D28','#7D5F4F','#B16744','#F0753B','#F7E2C6']},
} as const;
const themes=appearanceChoices.map(key=>{
 const {swatches,...properties}=appearancePalettes[key];
 const selector=key==='monolith'?':root,:root[data-wiki-palette="monolith"]':':root[data-wiki-palette="'+key+'"]';
 return selector+'{'+Object.entries(properties).map(([name,colour])=>'--wiki-'+name+':'+colour).join(';')+';'+swatches.map((colour,i)=>'--wiki-swatch-'+i+':'+colour).join(';')+'}';
}).join('\n');
export const appearanceCss=themes+String.raw`
/* Theme both header chrome and neutral reading surfaces; do not recolour
   explicit semantic status, scene, entity type, or callout classes. */
.reader-topbar{background:var(--wiki-header);gap:12px;flex-wrap:wrap}
.reader-brand .reader-mark{width:32px;height:32px;object-fit:contain;display:block;border:0;background:none;flex:none}
.reader-brand .wiki-brand-name{line-height:1.1;font-size:16px;font-weight:800;font-family:Georgia,serif;letter-spacing:.035em}
.wiki-brand-product{font-size:11px;font-weight:600;display:block;color:var(--wiki-dim);letter-spacing:.03em}
:root[data-wiki-icon=monolith] .wiki-brand-name,:root[data-wiki-icon=waystone] .wiki-brand-name{font-family:system-ui,sans-serif;letter-spacing:.015em}
.wiki-brand-product{font-family:system-ui,sans-serif}
.reader-shell a:hover{color:var(--wiki-text)}
.reader-switcher a[aria-current],.reader-nav-group[open]>summary,.reader-home-group[open]>summary,.reader-nav-group summary span,.reader-home-group summary span{background:var(--wiki-panel2)}
.reader-nav-group li a[aria-current=page],.reader-web-tools a:hover,.reader-web-tools a[aria-current=page]{color:var(--wiki-accent);background:var(--wiki-shade)}
.reader-web-tools a{color:var(--wiki-dim)}
.reader-shortcuts>a{background:var(--wiki-panel2);border-color:var(--wiki-line)}
.reader-shortcuts>a[aria-current=page]{color:var(--wiki-accent);border-color:var(--wiki-accent)}
.reader-home-directory>summary,.dash-kicker,.dash-section>h2,.dash-session-date,.dash-portrait-meta,.web-meta,.web-session-date{color:var(--wiki-accent)}
.dash-muted,.dash-tile-label span,.reader-filter label,.reader-filter output,.web-tool-hero p,.web-field,.web-search-status,.web-result-snippet,.web-empty,.web-session-chapter,.dash-extra>span,.dash-attendance>span{color:var(--wiki-dim)}
:is(.dash-banner,.dash-tile,.dash-portrait,.dash-session,.dash-chapter,.dash-recent-group,.web-tool-panel,.web-result,.web-session,.entity-portrait,.entity-field,.npc-relationship-card,.journal-context>div,.faction-day,.faction-extra,.item-overview,.session-native-overview,.session-native-row){background:var(--wiki-panel);border-color:var(--wiki-line);color:var(--wiki-text)}
.dash-recent-group>summary,.dash-chips>a,.reader-filter input,.web-field input,.web-field select,.web-button,.pc-tab-list button[aria-selected=true]{background:var(--wiki-panel2);border-color:var(--wiki-line);color:var(--wiki-text)}
.dash-tile:hover,.dash-portrait:hover,.dash-chips>a:hover,.web-button:hover{border-color:var(--wiki-accent)}
.web-button:hover{background:var(--wiki-shade)}.dash-tile:hover,.dash-portrait:hover{box-shadow:0 0 0 2px var(--wiki-accent)}
.reader-title .web-button[aria-pressed=true]{background:var(--wiki-shade);color:var(--wiki-accent);border-color:var(--wiki-accent)}
.reader-filter input:focus,.web-field input:focus,.web-field select:focus,.web-button:focus-visible{outline-color:var(--wiki-accent)}
.character-profile-stack>.entity-section:not([class*=theme-]):not([data-callout]),.character-card:not([class*=theme-]):not([data-callout]),.session-card:not(:nth-child(4)),.session-entry:not([class*=scene-]),.session-native-chronology,.session-native-highlights,.session-native-handoff,.session-native-unresolved,.session-native-spotlights{background:var(--wiki-panel2);border-color:var(--wiki-line);color:var(--wiki-text)}
.reader-content .quest-reading-card:not([data-callout]),.reader-content .event-reading-card:not([data-callout]){background:var(--wiki-panel2);color:var(--wiki-text);border-color:var(--wiki-line)}
.session-entry:not([class*=scene-])[open]>summary,.session-native-widget button[aria-pressed=true]{background:var(--wiki-shade);color:var(--wiki-text)}
.session-native-widget button,.timeline-toolbar button,.timeline-actions button{background:var(--wiki-panel);border-color:var(--wiki-line);color:var(--wiki-text)}
.entity-section h2,.dash-section>h2,.dash-table td,.dash-table th,.dash-recent,.web-panel-heading,.web-saved-row,.session-entry-inner{border-color:var(--wiki-line)}
.wiki-relationship-graph{--background-primary:var(--wiki-bg);--background-secondary:var(--wiki-panel);--background-modifier-border:var(--wiki-line);--text-normal:var(--wiki-text);--text-muted:var(--wiki-dim);--interactive-accent:var(--wiki-accent)}
.wiki-appearance[hidden],.wiki-appearance [hidden]{display:none!important}
.wiki-appearance{position:relative;margin:0 0 0 auto;flex:none;color:var(--wiki-text)}
.wiki-appearance>summary{font:inherit;font-size:13px;font-weight:700;cursor:pointer;list-style:none;display:flex;align-items:center;gap:6px;border:1px solid var(--wiki-line);border-radius:7px;padding:7px 10px;background:var(--wiki-panel2);color:var(--wiki-text);min-height:36px}
.wiki-appearance>summary::-webkit-details-marker{display:none}.wiki-appearance>summary:after{content:'▾';color:var(--wiki-accent)}
.wiki-appearance[open]>summary:after{content:'▴'}.wiki-appearance[open]>summary{border-color:var(--wiki-accent)}
.wiki-appearance-panel{position:absolute;right:0;top:calc(100% + 8px);width:290px;max-width:calc(100vw - 28px);max-height:calc(100vh - 100px);overflow:auto;z-index:30;padding:15px;display:grid;gap:12px;border:1px solid var(--wiki-line);border-radius:12px;box-shadow:0 10px 32px #0008;background:var(--wiki-panel);color:var(--wiki-text)}
.wiki-appearance-heading{display:grid;gap:2px}.wiki-appearance-heading strong{font-size:16px}.wiki-appearance-heading span,.wiki-appearance-panel small{font-size:12px;color:var(--wiki-dim)}
.wiki-appearance-preview{display:flex;align-items:center;gap:10px;min-width:0}.wiki-appearance-preview img{object-fit:contain;border-radius:8px;flex:none}
.wiki-appearance-preview strong{font-size:13px;font-weight:700;color:var(--wiki-accent)}
.wiki-appearance-swatches{display:flex;gap:4px;margin-top:5px}.wiki-appearance-swatches i{width:21px;height:14px;display:block;border:1px solid #8888;border-radius:3px}
.wiki-appearance-swatches i:nth-child(1){background:var(--wiki-swatch-0)}.wiki-appearance-swatches i:nth-child(2){background:var(--wiki-swatch-1)}.wiki-appearance-swatches i:nth-child(3){background:var(--wiki-swatch-2)}.wiki-appearance-swatches i:nth-child(4){background:var(--wiki-swatch-3)}
.wiki-appearance-swatches i:nth-child(5){background:var(--wiki-swatch-4);display:none}:root[data-wiki-palette=rune] .wiki-appearance-swatches i:nth-child(5){display:block}
.wiki-appearance-panel label{display:grid;gap:5px;font-size:13px;font-weight:650}
.wiki-appearance-panel select,.wiki-appearance-panel button{font:inherit;font-size:13px;min-height:39px;box-sizing:border-box;color:var(--wiki-text);background:var(--wiki-panel2);border:1px solid var(--wiki-line);border-radius:7px;padding:7px 9px;cursor:pointer;max-width:100%}
.wiki-appearance-panel select{width:100%;min-width:0}.wiki-appearance-actions{display:flex;justify-content:space-between;gap:6px}
.wiki-appearance-panel button[data-wiki-appearance-close]{border-color:var(--wiki-accent);color:var(--wiki-accent)}
.wiki-appearance :focus-visible{outline:2px solid var(--wiki-accent);outline-offset:2px}
@media(max-width:760px){
.reader-topbar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px}
.reader-brand{grid-column:1;grid-row:1;justify-self:start;min-width:0}
.reader-brand .reader-mark{width:29px;height:29px}.reader-brand .wiki-brand-name{font-size:14px}.wiki-brand-product{font-size:10px}
.wiki-appearance{grid-column:2;grid-row:1;position:static;justify-self:end;margin:0}.wiki-appearance>summary{padding:6px 8px;font-size:12px}
.reader-preview-badge{grid-column:2;grid-row:2;justify-self:end;margin:0}
.reader-switcher{grid-column:1;grid-row:2;width:100%;min-width:0;flex-wrap:wrap}
.reader-web-tools{grid-column:1/-1;grid-row:3;width:100%;flex-wrap:wrap}
.reader-content h1[id],.reader-content h2[id],.reader-content h3[id]{scroll-margin-top:155px}
.wiki-appearance-panel{top:48px;right:12px;max-width:calc(100% - 24px);max-height:calc(100vh - 68px)}
}
`;
