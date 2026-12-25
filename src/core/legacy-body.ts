// Read-only extraction of authored prose from the observed Obsidian player and
// old Location layouts. Never run Meta Bind, DataviewJS, Mermaid or HTML code.
import sanitizeHtml from 'sanitize-html';
export interface LegacyExtraction {markdown:string;images:string[];omittedBlocks:number;omittedControls:number;unterminated:boolean}
const hasControl=(s:string)=>/\b(?:INPUT|VIEW|BUTTON)\[|`(?:=|\$=)|<%/.test(s);
const staticImage=/^!\[\[([^\]\n|]+\.(?:png|jpe?g|webp))(?:\|[^\]\n]*)?\]\]$/i;
const proseHeading=/^<(?:span|div)\s+class="(?:fake-header[-\w]*|section-header[-\w]*)"[^>]*>([\s\S]*?)<\/(?:span|div)>$/i;
const knownInstruction=new Set(['Is the person linked to any groups or quests?','List important relationships here.','---']);
export function extractLegacyBody(source:string):LegacyExtraction {
 const lines=source.replace(/%%[\s\S]*?%%/g,'').replace(/\r\n/g,'\n').split('\n')
  .map(line=>line.replace(/^(?:[ \t]*>[ \t]?)+/,'').trimEnd());
 const out:string[]=[],images:string[]=[];
 let fence:{mark:string;length:number}|undefined,htmlBlock:string|undefined,omittedBlocks=0,omittedControls=0;
 for(let i=0;i<lines.length;i++){
  const line=lines[i],s=line.trim();
  if(htmlBlock){if(s.toLowerCase().includes('</'+htmlBlock+'>'))htmlBlock=undefined;continue;}
  const dangerous=/^<(script|style|textarea|iframe|object)(?:[ \t>])/i.exec(s);
  if(!fence&&dangerous){if(!s.toLowerCase().includes('</'+dangerous[1].toLowerCase()+'>'))htmlBlock=dangerous[1].toLowerCase();omittedBlocks++;continue;}
  const marker=/^(`{3,}|~{3,})(.*)$/.exec(s);
  if(fence){if(marker&&marker[1][0]===fence.mark&&marker[1].length>=fence.length&&!marker[2].trim())fence=undefined;continue;}
  if(marker){fence={mark:marker[1][0],length:marker[1].length};omittedBlocks++;out.push('');continue;}
  if(!s){out.push('');continue;}
  const img=staticImage.exec(s);if(img){images.push(img[1]);continue;}
  const callout=/^\[!([a-z0-9_-]+)(?:\|[^\]]*)?\][+-]?\s*(.*)$/i.exec(s);
  if(callout){if(callout[1].toLowerCase()==='quote')out.push('','### Quote','');else if(callout[1].toLowerCase()==='note'&&callout[2]&&hasControl(callout[2]))omittedControls++;continue;}
  if(s.startsWith('|')){
   const table=[line];
   while(i+1<lines.length&&lines[i+1].trim().startsWith('|'))table.push(lines[++i]);
   const safe=table.filter(r=>!hasControl(r));
   omittedControls+=table.length-safe.length;
   if(safe.length>=3){out.push('',...safe,'');}
   continue;
  }
  if(hasControl(s)){omittedControls++;continue;}
  if(knownInstruction.has(s)){omittedControls++;continue;}
  const heading=proseHeading.exec(s);
  if(heading){const label=sanitizeHtml(heading[1],{allowedTags:[],allowedAttributes:{}}).trim();if(label)out.push('','### '+label,'');continue;}
  // Known visual wrappers are implementation details. Keep textual content
  // that follows ordinary harmless inline formatting, but never emit a tag.
  if(/^<\/?(?:div|span)(?:\s[^>]*)?>$/i.test(s)){omittedControls++;continue;}
  if(/^<[^>]+>/.test(s)){
   const plain=sanitizeHtml(s,{allowedTags:[],allowedAttributes:{},nonTextTags:['script','style','textarea','option']}).trim();
   if(plain&&!/^(?:Place Name|Placeholder)$/i.test(plain))out.push(plain);else omittedControls++;
   continue;
  }
  out.push(line);
 }
 return {markdown:out.join('\n').replace(/\n{3,}/g,'\n\n').trim(),images:[...new Set(images)],omittedBlocks,omittedControls,unterminated:!!fence||!!htmlBlock};
}
