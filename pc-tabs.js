
for(const root of document.querySelectorAll('.pc-records')){
 const tabs=[...root.querySelectorAll('[role=tab]')],panels=[...root.querySelectorAll('[role=tabpanel]')];
 function activate(tab,focus=false){for(const t of tabs){t.setAttribute('aria-selected',String(t===tab));t.tabIndex=t===tab?0:-1}for(const p of panels)p.hidden=p.id!==tab.getAttribute('aria-controls');if(focus)tab.focus()}
 for(const a of document.querySelectorAll('.reader-outline a[href^="#"]')){a.addEventListener('click',()=>{const target=document.getElementById(a.getAttribute('href').slice(1));const panel=target?.closest('.pc-tab-panel');if(panel){const t=tabs.find(b=>b.getAttribute('aria-controls')===panel.id);if(t)activate(t)}})}
 for(const tab of tabs){tab.addEventListener('click',()=>activate(tab));tab.addEventListener('keydown',e=>{let i=tabs.indexOf(tab);if(e.key==='ArrowRight')i=(i+1)%tabs.length;else if(e.key==='ArrowLeft')i=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=tabs.length-1;else return;e.preventDefault();activate(tabs[i],true)})}
}
