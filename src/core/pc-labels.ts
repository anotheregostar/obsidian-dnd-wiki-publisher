import type { Audience, ProjectedNote } from './model.js';
type Identity = Pick<ProjectedNote, 'data'|'path'|'title'|'slug'>;
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

/** Use the canonical character filename only when it is also a declared alias.
 * Never guess the first word of a name, nor override a reviewed player identity. */
export function pcShortLabel(n:Identity):string|undefined {
 if(!['player','pc'].includes(String(n.data.type).toLowerCase()))return;
 const basename=n.path.split('/').pop()?.replace(/\.md$/i,'');
 if(!basename||!Array.isArray(n.data.aliases))return;
 return n.data.aliases.find((a):a is string=>typeof a==='string'&&a===basename);
}
export function linkLabel(n:Identity,audience:Audience,label?:string):string {
 if(audience==='players')return n.title;
 return label===undefined||label===n.title ? pcShortLabel(n)??n.title : label;
}
/** Structured renderers can generate canonical-title links directly. Narrow the
 * final reading view to exact PC routes and exact full canonical labels only. */
export function rewritePcLinks(html:string,notes:Iterable<Identity>,audience:Audience):string {
 if(audience==='players')return html;
 const labels=new Map<string,{full:string;short:string}>();
 for(const n of notes){const short=pcShortLabel(n);if(short&&short!==n.title&&/^n-[a-f0-9]{24}$/.test(n.slug))labels.set(n.slug+'.html',{full:esc(n.title),short:esc(short)});}
 return html.replace(/(<a\b[^>]*\bhref="(n-[a-f0-9]{24}\.html)"[^>]*>)([^<]*)(<\/a>)/g,(all,opening,href,body,closing)=>{
  const identity=labels.get(href);return identity&&body===identity.full?opening+identity.short+closing:all;
 });
}
