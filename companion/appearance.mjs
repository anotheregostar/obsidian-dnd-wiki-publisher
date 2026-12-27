// Independent Companion brand preferences. Appearance is not campaign state.
export const DEFAULT_APPEARANCE=Object.freeze({icon:'archive',palette:'monolith'});
export const BRAND_ICONS=Object.freeze({
 monolith:{name:'Monolith',description:'Faceted stone'},
 archive:{name:'Archive',description:'Stacked open-book pages'},
 waystone:{name:'Waystone',description:'Compass and spire'},
 rune:{name:'Rune',description:'Ancient carved stone'}
});
export const BRAND_PALETTES=Object.freeze({
 monolith:{name:'Monolith',description:'Graphite & lavender',swatches:['#22232A','#777A8C','#C9B3FA','#E6E3FD'],accent:0xC9B3FA},
 archive:{name:'Archive',description:'Forest teal & brass',swatches:['#10302F','#537671','#9F7B42','#F2E1C8'],accent:0x9F7B42},
 waystone:{name:'Waystone',description:'Midnight & ice blue',swatches:['#15243D','#688CB5','#AAD6F8','#F9EAD5'],accent:0xAAD6F8},
 rune:{name:'Rune',description:'Charcoal & copper',swatches:['#392D28','#7D5F4F','#B16744','#F0753B','#F7E2C6'],accent:0xF0753B}
});
const own=(record,value)=>typeof value==='string'&&Object.hasOwn(record,value);
export function normalizeAppearance(value){
 return {icon:own(BRAND_ICONS,value?.icon)?value.icon:DEFAULT_APPEARANCE.icon,palette:own(BRAND_PALETTES,value?.palette)?value.palette:DEFAULT_APPEARANCE.palette};
}
export function brandAsset(appearance,format='app'){
 const {icon,palette}=normalizeAppearance(appearance);
 const file=['app','glyph','favicon'].includes(format)?format:'app';
 return 'branding/'+icon+'/'+palette+'/'+file+'.png';
}
export const APPEARANCE_STORAGE_KEY='obelisk.companion.appearance.v1';
export function readAppearance(storage){
 try{return normalizeAppearance(JSON.parse(storage?.getItem(APPEARANCE_STORAGE_KEY)??'null'))}catch{return normalizeAppearance(null)}
}
export function writeAppearance(storage,appearance){
 try{if(!storage)return false;storage.setItem(APPEARANCE_STORAGE_KEY,JSON.stringify(normalizeAppearance(appearance)));return true}catch{return false}
}
export function workerAppearance(env={}){
 return normalizeAppearance({icon:env.COMPANION_BRAND_ICON,palette:env.COMPANION_BRAND_PALETTE});
}
export function brandAccent(appearance){
 return BRAND_PALETTES[normalizeAppearance(appearance).palette].accent;
}
