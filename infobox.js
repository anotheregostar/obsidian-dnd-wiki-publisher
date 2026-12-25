
 for(const card of document.querySelectorAll('.wiki-infobox')){
  const buttons=[...card.querySelectorAll(':scope > .native-info-content > .native-info-tabs > button')];
  const panels=[...card.querySelectorAll(':scope > .native-info-content > .native-info-panel')];
  if(buttons.length!==2||panels.length!==2)continue;
  const show=key=>{for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.ciTab===key));for(const p of panels)p.hidden=p.dataset.ciPanel!==key;};
  for(const b of buttons)b.addEventListener('click',()=>show(b.dataset.ciTab));
  show('details');
 }
