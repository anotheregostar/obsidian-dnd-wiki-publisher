import { build, type BuildOptions } from '../core/build.js';
import { fail, type VaultReader } from '../core/model.js';
import { escape } from '../core/render.js';
/** Generated intermediary only: no raw note, source path, aliases or arbitrary metadata. */
export async function stageQuartz(vault:VaultReader, options:BuildOptions) {
 if(options.campaignPreview)fail('PRIVATE_PREVIEW_HTML_ONLY');
 const result=await build(vault,options);
 const files=new Map<string,Uint8Array>();
 const enc=new TextEncoder();
 const pages=[...result.renderedPages,{slug:'index',title:options.audience==='players'?'Player Wiki':'DM Wiki',
  html:'<ul>'+result.renderedPages.map(p=>'<li><a href="'+p.slug+'.html">'+escape(p.title)+'</a></li>').join('')+'</ul>'}];
 for(const p of pages) files.set(p.slug+'.md',enc.encode(JSON.stringify({title:p.title,html:p.html})));
 for(const [p,b] of result.files) if(p.startsWith('assets/'))files.set(p,b);
 return {files,diagnostics:result.diagnostics,pages:result.pages};
}

