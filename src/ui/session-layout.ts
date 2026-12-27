import {array} from '../core/model.js';
/** Chapter values are links, not lists. Render each approved value inline. */
export async function inlineChapter(value:unknown,render:(v:unknown)=>Promise<string>):Promise<string>{
 return (await Promise.all(array(value).filter(v=>v!=null&&v!=='').map(async v=>(await render(v)).replace(/^<p>|<\/p>\s*$/g,'')))).join(' · ');
}
export const timelineActions='<span class="timeline-actions"><button type="button" data-timeline-expand>Expand all</button><button type="button" data-timeline-collapse>Collapse all</button></span>';
