import {BRAND_ICONS,BRAND_PALETTES,DEFAULT_APPEARANCE,normalizeAppearance,readAppearance,writeAppearance,brandAsset} from '../../appearance.mjs';

export function installAppearance(doc=document,win=window){
 let storage=null;
 try{storage=win.localStorage}catch{/* blocked storage must not prevent appearance changes */}
 let current=readAppearance(storage);
 const icon=doc.getElementById('appearance-icon'),palette=doc.getElementById('appearance-palette');
 const status=doc.getElementById('appearance-status'),swatches=doc.getElementById('appearance-swatches');
 const mark=doc.getElementById('brand-mark'),favicon=doc.getElementById('brand-favicon');
 function options(select,values){
  select.replaceChildren(...Object.entries(values).map(([key,item])=>{
   const option=doc.createElement('option');option.value=key;option.textContent=item.name+' · '+item.description;return option;
  }));
 }
 options(icon,BRAND_ICONS);options(palette,BRAND_PALETTES);
 function apply(value,save=false){
  current=normalizeAppearance(value);
  icon.value=current.icon;palette.value=current.palette;
  doc.documentElement.dataset.palette=current.palette;
  mark.src=brandAsset(current);
  favicon.href=brandAsset(current,'favicon');
  doc.documentElement.style.setProperty('--brand-glyph','url("'+brandAsset(current,'glyph')+'")');
  const theme=doc.querySelector('meta[name="theme-color"]');if(theme)theme.content=BRAND_PALETTES[current.palette].swatches[0];
  swatches.replaceChildren(...BRAND_PALETTES[current.palette].swatches.map(colour=>{
   const span=doc.createElement('span');span.style.backgroundColor=colour;span.title=colour;span.setAttribute('aria-hidden','true');return span;
  }));
  swatches.setAttribute('aria-label',BRAND_PALETTES[current.palette].name+' colours: '+BRAND_PALETTES[current.palette].swatches.join(', '));
  if(save)status.textContent=writeAppearance(storage,current)?'Appearance saved on this device.':'Appearance changed for this tab; browser storage is unavailable.';
  return {...current};
 }
 icon.addEventListener('change',()=>apply({icon:icon.value,palette:current.palette},true));
 palette.addEventListener('change',()=>apply({icon:current.icon,palette:palette.value},true));
 doc.getElementById('appearance-reset').addEventListener('click',()=>apply(DEFAULT_APPEARANCE,true));
 apply(current);
 return {get current(){return {...current}}};
}
