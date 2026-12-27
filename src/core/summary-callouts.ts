/** Normalize titled Obsidian callouts for the existing safe Markdown parser.
 * Only the marker is changed; no content is interpreted as HTML or executable
 * plugin code. Untitled markers and all authored text remain unchanged. */
export function normalizeSummaryCallouts(source:string){
 return source.replace(/^(\s*>[ \t]*)\[!([a-z0-9_-]+)\]([+-])?[ \t]+(.+)$/gim,(_line,prefix,type,_fold,title)=>prefix+'[!'+type+']\n'+prefix.trimEnd()+'\n'+prefix+'**'+title.trim()+'**');
}
