import type {ProjectedNote} from '../core/model.js';

// Supercharged Links + Style Settings: the two installed vaults use identical
// icon_type selectors and overrides. Only the resolved target's explicit field
// selects a style. Keep this presentation separate from link resolution.
type LinkStyle={background:string;color:string;weight:'bold'|'bolder';before?:string;after?:string};
export const nativeWikilinkStyles:Readonly<Record<string,LinkStyle>>=Object.freeze({
 player:{background:'#0039FF',color:'#FFFFFF',weight:'bold'},
 location:{background:'#CEB000',color:'#FFFFFF',weight:'bold',before:'\u{1F3F0}'},
 npc:{background:'#17C500',color:'#FFFFFF',weight:'bold'},
 event:{background:'#A36AAA',color:'#FFFFFF',weight:'bold',before:'\u2694\uFE0F'},
 quest:{background:'#AC7C26',color:'#FFFFFF',weight:'bold',before:'\u2754'},
 summary:{background:'#6967A9',color:'#FFFFFF',weight:'bold',before:'\u{1F4DC}'},
 item:{background:'#008E9B',color:'#FFFFFF',weight:'bold',before:'\u{1F4E6}'},
 faction:{background:'#FF0076',color:'#FFFFFF',weight:'bold',before:'\u{1F465}'},
 party:{background:'#FF0000',color:'#FFFFFF',weight:'bold'},
 chapter:{background:'#6C0193',color:'#FFFFFF',weight:'bold',before:'\u{1F4D6}'},
 debugger:{background:'#FFFFFF',color:'#2C73D2',weight:'bold',before:'\u{1F6E0}\uFE0F',after:'\u{1F6E0}\uFE0F'},
 transcript:{background:'#FFFFFF',color:'#2FAB63',weight:'bold',before:'\u{1F4D3}',after:'\u{1F4D3}'},
 hub:{background:'#373737',color:'#FFFFFF',weight:'bolder',before:'\u{1F5DE}'}
});

// Each selector is generated from a rendered DM route, not an arbitrary
// frontmatter string. No note names, source paths, or hidden routes in CSS.
// Scope to the reading pane: navigation, external URLs, and outline are unchanged.
export function nativeWikilinkCss(notes:Iterable<Pick<ProjectedNote,'slug'|'data'>>):string{
 const groups=new Map<string,Set<string>>();
 for(const note of notes){
  const kind=typeof note.data.icon_type==='string'?note.data.icon_type.toLowerCase():'';
  if(!Object.hasOwn(nativeWikilinkStyles,kind)||!/^n-[a-f0-9]{24}$/.test(note.slug))continue;
  if(!groups.has(kind))groups.set(kind,new Set());
  groups.get(kind)!.add(note.slug);
 }
 const rules:string[]=[];
 for(const [kind,style] of Object.entries(nativeWikilinkStyles)){
  const slugs=groups.get(kind);if(!slugs?.size)continue;
  const selector='.reader-content :is('+[...slugs].sort().map(s=>'a[href="'+s+'.html"]').join(',')+'):not(.dash-portrait,.dash-tile)';
  rules.push(selector+'{color:'+style.color+';background-color:'+style.background+';font-weight:'+style.weight+';border-radius:5px;padding-inline:2px;text-decoration:none;box-decoration-break:clone;-webkit-box-decoration-break:clone;overflow-wrap:anywhere}');
  rules.push(selector+':hover{color:'+style.color+';text-decoration:underline}');
  if(style.before)rules.push(selector+'::before{content:'+JSON.stringify(style.before)+';margin-right:2px}');
  if(style.after)rules.push(selector+'::after{content:'+JSON.stringify(style.after)+';margin-left:2px}');
 }
 return rules.join('\n');
}
