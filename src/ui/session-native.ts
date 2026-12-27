export const sessionNativeCss=String.raw`
.session-native-overview{border:1px solid #354356;border-top:4px solid #536078;border-radius:12px;background:#191f26;min-width:0;overflow:hidden;margin:12px 0 24px}
.session-native-overview-main{padding:15px 17px}
.session-native-eyebrow{text-transform:uppercase;color:#acbdd0;letter-spacing:.12em;font-size:11px;font-weight:800;margin-bottom:6px}
.session-native-overview-title{font-size:clamp(23px,3vw,34px);font-weight:800;line-height:1.22;letter-spacing:-.025em}
.session-native-tagline{color:var(--wiki-dim,#aab9ca);margin:6px 0}
.session-native-dm{display:inline-block;border:1px solid #354356;border-radius:6px;padding:3px 7px;font-size:12px;margin-bottom:8px}
.session-native-overview-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:6px}
.session-native-overview-grid>div{border:1px solid #354356;border-radius:8px;padding:10px 12px;min-width:0;overflow-wrap:anywhere}
.session-native-overview-grid small{display:block;text-transform:uppercase;letter-spacing:.08em;font-size:10.5px;font-weight:800;color:#a7b8cc;margin-bottom:4px}
.session-native-overview-grid ul{margin:3px 0;padding-left:18px}
.session-native-overview-tail{border-top:1px solid #354356;padding:10px 17px}
.session-native-overview-tail p,.session-native-overview-grid p{margin:3px 0 0!important}
.session-native-widget{min-width:0;max-width:100%;margin:8px 0 18px;overflow-wrap:anywhere}
.session-native-chronology,.session-native-highlights,.session-native-handoff,.session-native-unresolved,.session-native-spotlights{background:#202b3a;border:1px solid #354356;border-radius:10px;padding:13px}
.session-native-toolbar,.session-native-section-title{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:7px;margin:0 0 11px}
.session-native-section-title{font-size:16px;font-weight:700}
.session-native-filters,.session-native-actions{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
.session-native-actions{margin-left:auto}
.session-native-widget button{font:inherit;font-size:12px;font-weight:600;color:#b7cbe1;background:#141b24;border:1px solid #3e5064;border-radius:6px;padding:5px 9px;cursor:pointer;white-space:nowrap}
.session-native-widget button[aria-pressed=true]{background:#44546a;color:white;border-color:#697f9b}
.session-native-widget button:focus-visible{outline:2px solid #e1b77a;outline-offset:2px}
.session-native-cards{display:grid;gap:10px;min-width:0}
.session-native-grid{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
.session-native-row{border:1px solid #354356;background:#191f26;border-radius:8px;min-width:0;overflow:hidden}
.session-native-row[hidden]{display:none!important}
.session-native-row>summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;gap:10px;align-items:center;padding:9px 11px;line-height:1.46;min-height:40px;color:inherit}
.session-native-row>summary::-webkit-details-marker,.session-native-meta>summary::-webkit-details-marker{display:none}
.session-native-row>summary:after,.session-native-meta>summary:after{content:'›';font-size:20px;line-height:1;color:#a7b8cc;flex:none}
.session-native-row[open]>summary:after,.session-native-meta[open]>summary:after{content:'⌄'}
.session-native-head{min-width:0;overflow-wrap:anywhere}
.session-native-head p{display:inline;margin:0!important}
.session-native-body{padding:8px 12px 12px;min-width:0;border-top:1px solid #354356}
.session-native-body p{margin:.45rem 0!important}
.session-native-chronology .session-native-row>summary{background:var(--session-tint,#243240);color:#e8eef5}
.session-native-chronology .session-native-row{border-color:var(--session-border,#43536a)}
.session-native-scene-title{display:flex;flex-direction:column;font-weight:750;gap:2px}
.session-native-scene-title small{font-size:12px;color:var(--session-tone,#b7cbe1);font-weight:700}
.session-native-chronology .session-native-row>summary .session-native-head{display:flex;gap:10px;align-items:center}
.session-native-chronology .session-native-row>summary .session-native-head:before{content:'◆';color:var(--session-tone,#93adc5);font-size:14px}
.session-native-badge{display:inline-flex;align-items:center;max-width:100%;color:var(--session-tone,#b7cbe1);background:var(--session-tint,#263648);border:1px solid var(--session-border,#43536a);border-radius:7px;padding:1px 7px;font-weight:750;font-size:10px;letter-spacing:.02em;text-transform:uppercase;line-height:1.5;margin:0 7px 0 0;white-space:normal;vertical-align:baseline}
.session-native-widget .theme-roleplay{--session-tone:#efb767;--session-tint:#3a3228;--session-border:#816239}
.session-native-widget .theme-discovery{--session-tone:#64c9e0;--session-tint:#1c3947;--session-border:#39758b}
.session-native-widget .theme-decision{--session-tone:#c6a4ff;--session-tint:#352f4a;--session-border:#6e5c91}
.session-native-widget .theme-cliffhanger{--session-tone:#f291be;--session-tint:#412c3d;--session-border:#82506f}
.session-native-widget .theme-combat{--session-tone:#fbaca5;--session-tint:#432b2e;--session-border:#86504e}
.session-native-widget .theme-exploration{--session-tone:#73d7b4;--session-tint:#213e35;--session-border:#467a69}
.session-native-widget .theme-visited,.session-native-widget .theme-resolved,.session-native-widget .theme-completed,.session-native-widget .theme-closed{--session-tone:#8bdab7;--session-tint:#203d35;--session-border:#3f7664}
.session-native-widget .theme-open,.session-native-widget .theme-pending,.session-native-widget .theme-partial{--session-tone:#f4b56f;--session-tint:#4a3021;--session-border:#8d6339}
.session-native-filters button:not([aria-pressed=true]){background:var(--session-tint,#263648);color:var(--session-tone,#b7cbe1);border-color:var(--session-border,#43536a)}
.session-native-highlights .session-native-row>summary,.session-native-unresolved .session-native-row>summary{font-weight:700}
.session-native-meta{margin:9px 0 0;border-top:1px solid #354356}
.session-native-meta>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:7px;padding:5px 0;font-size:12px;color:#a9bdd1;font-weight:650}
.session-native-meta>summary:after{font-size:15px}
.session-native-fact{display:grid;grid-template-columns:minmax(80px,108px) minmax(0,1fr);gap:8px;align-items:start;font-size:12px;margin:5px 0}
.session-native-fact>span,.session-native-prose-fact small{color:#a8bbce;font-size:11px;font-weight:700}
.session-native-fact>div{min-width:0;overflow-wrap:anywhere}
.session-native-fact p{display:inline;margin:0!important}
.session-native-prose-fact{margin:7px 0;padding:6px 0 0;border-top:1px solid #344354}
.session-native-prose-fact small{display:block;text-transform:uppercase;letter-spacing:.045em;margin-bottom:3px}
.session-native-prose-fact ul{margin:3px 0;padding-left:18px}
.session-native-scene-chips{display:flex;flex-wrap:wrap;gap:4px}
.session-native-scene-chips button{font-size:11px;padding:3px 6px}
.session-native-compact-list{background:#171e27;border:1px solid #344354;border-radius:8px;padding:5px}
.session-native-compact-list>.session-native-row{border:0;border-radius:5px;background:transparent;overflow:visible}
.session-native-compact-list>.session-native-row>summary{padding:5px 8px;min-height:30px;line-height:1.45}
.session-native-compact-list>.session-native-row[open]{border-left:2px solid #526679}
.session-native-compact-list>.session-native-row[open]>summary{background:#202b36}
.session-native-compact-list>.session-native-row>.session-native-body{padding:8px 12px;border-top:0}
.session-native-plain-row{padding:5px 8px;min-height:30px}
.session-native-inner{border:1px solid #354356;border-radius:8px;background:#191f26;padding:12px}
.session-native-journal-link{margin:0!important}
.session-native-quote{margin:5px 0 11px!important;border-left:2px solid #42576e;padding-left:8px;font-style:normal}
.session-native-history-row{border-bottom:1px solid #344354;padding:10px 5px}
.session-native-history-row:last-child{border-bottom:0}
.session-native-history-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;color:#a8bbce;font-size:12px}
/* Default ITS callout treatment: colored icon/title and a subtle tinted
   background, with the normal reading text color in the body. */
.reader-content .dm-callout{--dm-callout-color:82,139,212;border:0;padding:12px 16px;margin:5px 0;border-radius:6px;background:rgba(var(--dm-callout-color),.12);color:var(--wiki-text,#dce2e9);min-width:0;overflow:visible}
.reader-content .dm-callout[data-callout=summary],.reader-content .dm-callout[data-callout=tip]{--dm-callout-color:83,190,182}
.reader-content .dm-callout[data-callout=warning]{--dm-callout-color:230,129,63}
.reader-content .dm-callout[data-callout=example]{--dm-callout-color:169,124,228}
.reader-content .dm-callout[data-callout=info],.reader-content .dm-callout[data-callout=note]{--dm-callout-color:100,159,231}
.dm-callout>.dm-callout-title{list-style:none;display:flex;align-items:center;gap:8px;cursor:pointer;color:rgb(var(--dm-callout-color));font-weight:700;line-height:1.5;margin:0;padding:0;overflow-wrap:anywhere}
.dm-callout>.dm-callout-title::-webkit-details-marker{display:none}
.dm-callout-icon,.dm-callout-fold{flex:0 0 auto;color:inherit}
.dm-callout-fold{margin-left:auto;transform:rotate(-90deg)}
.dm-callout[open] .dm-callout-fold{transform:none}
.dm-callout-body{padding-top:4px;min-width:0;color:var(--wiki-text,#dce2e9);overflow-wrap:anywhere}
.dm-callout-body>:first-child{margin-top:4px}.dm-callout-body>:last-child{margin-bottom:0}
@media(max-width:670px){.reader-content .dm-callout{padding:10px 12px}}

.dm-record-preview{display:block;margin-top:4px;color:#dce2e9;font-weight:400;font-size:13px;overflow-wrap:anywhere}.dm-record-preview p{margin:0!important}.dm-record-group>summary{background:#243240}
.session-native-journal-card>summary{align-items:flex-start}.session-native-journal-card .session-native-head{width:100%}.session-native-journal-card .session-native-head>div{margin-top:4px;font-weight:400}.session-native-journal-card .session-native-review-note{margin-top:0;margin-bottom:3px}.session-native-player-detail button[data-session-more]{margin-top:9px}
.session-native-review-note{color:#b6a78a;font-size:12px;display:block;margin-top:8px}
@media(max-width:670px){.session-native-grid,.session-native-overview-grid{grid-template-columns:1fr}.session-native-chronology,.session-native-highlights,.session-native-handoff,.session-native-unresolved,.session-native-spotlights{padding:9px}.session-native-actions{margin-left:0}.session-native-fact{grid-template-columns:minmax(0,1fr);gap:1px}.session-native-overview-main,.session-native-overview-tail{padding:12px}}
`;
export const sessionNativeScript=String.raw`
for(const widget of document.querySelectorAll('[data-session-widget]')){
 const rows=()=>[...widget.querySelectorAll('.session-native-row')].filter(r=>r.closest('[data-session-widget]')===widget);
 const filtered=()=>rows().filter(r=>!r.hidden);
 function setFilter(key){for(const b of widget.querySelectorAll('[data-session-filter]'))b.setAttribute('aria-pressed',String(b.dataset.sessionFilter===key));for(const row of rows())row.hidden=key!=='all'&&row.dataset.sessionKind!==key;}
 for(const b of widget.querySelectorAll('[data-session-filter]'))b.addEventListener('click',()=>setFilter(b.dataset.sessionFilter));
 for(const b of widget.querySelectorAll('[data-session-more]')){
  const limit=Number(b.dataset.sessionMore);if(!Number.isSafeInteger(limit)||limit<1)continue;
  const paint=all=>{rows().forEach((r,i)=>r.hidden=!all&&i>=limit);b.setAttribute('aria-expanded',String(all));b.textContent=all?'Show fewer moments':'Show more ('+(rows().length-limit)+' more)';};
  // The sanitized server HTML can omit boolean hidden attributes. Apply the
  // declared initial state at startup, not only after the first click.
  paint(false);b.addEventListener('click',()=>paint(b.getAttribute('aria-expanded')!=='true'));
 }
 for(const b of widget.querySelectorAll('[data-session-expand],[data-session-collapse]'))b.addEventListener('click',()=>{for(const row of filtered())row.open=b.hasAttribute('data-session-expand');});
 widget.addEventListener('click',event=>{
  const btn=event.target.closest('[data-session-jump]');if(!btn)return;
  const scene=[...document.querySelectorAll('[data-session-scene]')].filter(x=>x.dataset.sessionScene===btn.dataset.sessionJump);
  if(scene.length!==1)return;
  scene[0].closest('[data-session-widget]')?.querySelector('[data-session-filter="all"]')?.click();
  scene[0].open=true;scene[0].scrollIntoView({block:'center',behavior:'smooth'});scene[0].querySelector('summary')?.focus({preventScroll:true});
 });
}
`;
