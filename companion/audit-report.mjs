// Convert a private D1 JSON export into a local operator review. No network,
// credentials, publication, model calls or HTML from question/answer strings.
import {readFile,mkdir,writeFile,realpath} from 'node:fs/promises';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {redact} from './question-log.mjs';
const ID=/^[a-f0-9]{64}$/;
const statuses=new Set(['answered','clarification','unanswered','evidence-only','search-results','ai-assisted','restricted','invalid','declined','control','runtime-error','delivery-failed']);
const reviewOrder=['unanswered','unresolved-clarification','evidence-only','runtime-error','delivery-failed','pending','declined-clarification','ai-assisted','invalid','restricted','answered','resolved-after-clarification','search-results','control'];
const scope=new Set(['Waterdeep','Candlekeep']);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=n=>new Date(n).toISOString().replace('T',' ').slice(0,19)+' UTC';
function safeRefs(raw){
 let refs;try{refs=typeof raw==='string'?JSON.parse(raw):raw}catch{return []}
 if(!Array.isArray(refs))return [];
 return refs.filter(r=>r&&/^n-[a-f0-9]{24}$/.test(r.id)&&(!r.anchor||/^read-section-\d+$/.test(r.anchor))).slice(0,20).map(r=>({id:r.id,anchor:r.anchor||null,title:redact(r.title,120).text}));
}
export function unpackExport(data){
 if(!Array.isArray(data))throw Error('Expected D1 JSON array (or a raw row array)');
 if(data.length&&data.every(x=>Array.isArray(x.results))){
  if(data.some(x=>x.success===false))throw Error('D1 export failed');
  return data.flatMap(x=>x.results);
 }
 return data;
}
export function summarize(raw,{now=Date.now()}={}){
 const rows=unpackExport(raw);const groups=new Map(),seen=new Set();
 for(const r of rows){
  if(!r||!ID.test(r.event_id||'')||!ID.test(r.chain_id||'')||!statuses.has(r.outcome)||!scope.has(r.campaign)||!Number.isSafeInteger(r.created_ms)||r.created_ms<0||r.created_ms>now+86400000)throw Error('Invalid question log row');
  if(seen.has(r.event_id))continue;seen.add(r.event_id);
  const row={...r,question:redact(r.question,900).text,preview:redact(r.preview,1000).text,refs:safeRefs(r.refs)};
  if(!groups.has(r.chain_id))groups.set(r.chain_id,[]);
  groups.get(r.chain_id).push(row);
 }
 const chains=[];
 for(const [chainId,events] of groups){
  events.sort((a,b)=>a.created_ms-b.created_ms||a.seq-b.seq);
  // Isolation is an invariant; reject inconsistent exports rather than grouping
  // unrelated campaigns or allowing accidental cross-campaign log exposure.
  if(events.some(r=>r.campaign!==events[0].campaign))throw Error('A diagnostic chain spans campaigns');
  const first=events[0],last=events.at(-1);
  let status=last.outcome;
  if(status==='clarification')status=last.created_ms+600000>=now?'pending':'unresolved-clarification';
  if(status==='declined')status='declined-clarification';
  if(status==='answered'&&events.length>1)status='resolved-after-clarification';
  chains.push({chainId,status,first,last,events});
 }
 chains.sort((a,b)=>reviewOrder.indexOf(a.status)-reviewOrder.indexOf(b.status)||b.last.created_ms-a.last.created_ms);
 const counts=Object.fromEntries(reviewOrder.map(s=>[s,chains.filter(c=>c.status===s).length]));
 return {rows:seen.size,chains,counts,generated:now};
}
function refsHTML(refs){
 return refs.map(r=>'<a target="_blank" rel="noopener noreferrer" href="https://anotheregostar.github.io/obelisk/'+r.id+'.html'+(r.anchor?'#'+r.anchor:'')+'">'+esc(r.title||r.id)+'</a>').join(' · ');
}
export function htmlReport(data){
 const options=reviewOrder.map(s=>'<option value="'+esc(s)+'">'+esc(s.replace(/-/g,' '))+' ('+data.counts[s]+')</option>').join('');
 const cards=data.chains.map(c=>'<details class="chain" data-status="'+esc(c.status)+'" data-campaign="'+esc(c.first.campaign)+'"><summary><span class="tag">'+esc(c.status.replace(/-/g,' '))+'</span><strong>'+esc(c.first.question||'(empty)')+'</strong><small>'+esc(c.first.campaign)+' · '+c.events.length+' turn'+(c.events.length===1?'':'s')+' · '+esc(date(c.first.created_ms))+'</small></summary><div class="turns">'+c.events.map(r=>'<article><header>'+esc(date(r.created_ms))+' · /'+esc(r.command)+' · '+esc(r.operation)+' · '+esc(r.outcome)+' · '+esc(r.resolution_method)+' · '+esc(r.response_ms)+' ms'+(r.redacted?' · redacted':'')+'</header><p class="question">'+esc(r.question)+'</p><p class="preview">'+esc(r.preview||'(no preview)')+'</p><p class="refs">'+refsHTML(r.refs)+'</p><small>'+esc(r.delivery)+' · '+esc(r.cards)+' card rows · '+esc(r.images)+' images · revision '+esc((r.revision||'unknown').slice(0,12))+'</small></article>').join('')+'</div></details>').join('');
 const issueCount=['unanswered','unresolved-clarification','evidence-only'].reduce((n,s)=>n+data.counts[s],0);
 const faultCount=data.counts['runtime-error']+data.counts['delivery-failed'];
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Obelisk · Question review</title><style>body{font:15px system-ui,sans-serif;background:#101820;color:#e2e8ef;margin:0}main{max-width:1050px;margin:auto;padding:20px}h1{margin:0}.muted,small{color:#99acbe}small{display:block} .metrics{display:flex;flex-wrap:wrap;gap:12px;margin:20px 0}.metric{background:#203040;padding:12px 17px;border-radius:9px;min-width:105px}.metric b{display:block;font-size:25px;color:#f1d49e}.filters{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}input,select{font:inherit;border:1px solid #516478;background:#1b2a39;color:#f4f7fa;border-radius:6px;padding:10px}input{flex:1;min-width:200px}details{margin:8px 0;border:1px solid #405363;border-radius:8px;background:#182533;padding:12px}summary{cursor:pointer}summary strong{display:block;line-height:1.5;overflow-wrap:anywhere}.tag{display:inline-block;font-size:12px;color:#e6ce9d;text-transform:uppercase}article{border-top:1px solid #3d5060;padding:12px 0}article header{font-size:12px;color:#a7bacb}.question{font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere}.preview{white-space:pre-wrap;overflow-wrap:anywhere;color:#d1e0ed}a{color:#9ccaff}.notice{padding:10px;background:#293747;border-left:3px solid #e8cb90}.hidden{display:none}</style><main><h1>Obelisk · Question review</h1><p class="muted">Private diagnostic export · '+esc(date(data.generated))+'</p><p class="notice">Keep this file private. Questions and answer previews may contain voluntarily supplied personal details despite best-effort redaction. Clarification prompts are grouped only when the bot recognized the follow-up. An answered label indicates a delivered response, not verified factual correctness.</p><div class="metrics"><div class="metric"><b>'+data.rows+'</b>questions / turns</div><div class="metric"><b>'+data.chains.length+'</b>question chains</div><div class="metric"><b>'+issueCount+'</b>needs better answers</div><div class="metric"><b>'+data.counts['resolved-after-clarification']+'</b>resolved after clarification</div><div class="metric"><b>'+data.counts.pending+'</b>pending</div><div class="metric"><b>'+faultCount+'</b>technical failures</div></div><div class="filters"><input id="search" placeholder="Search questions or answers"><select id="status"><option value="">All outcomes</option><option value="needs-review">Needs better answer / technical review</option>'+options+'</select><select id="campaign"><option value="">All campaigns</option><option>Waterdeep</option><option>Candlekeep</option></select></div><p id="count" class="muted"></p><section>'+cards+'</section></main><script>const filters=["search","status","campaign"].map(id=>document.getElementById(id));const needs=new Set(["unanswered","unresolved-clarification","evidence-only","runtime-error","delivery-failed"]);function apply(){const [q,s,c]=filters.map(x=>x.value);let n=0;for(const row of document.querySelectorAll(".chain")){const show=(!q||row.textContent.toLowerCase().includes(q.toLowerCase()))&&(!s||(s==="needs-review"?needs.has(row.dataset.status):s===row.dataset.status))&&(!c||c===row.dataset.campaign);row.classList.toggle("hidden",!show);if(show)n++;}document.getElementById("count").textContent=n+" matching question chains";}for(const f of filters)f.addEventListener("input",apply);filters[1].value="needs-review";if(!document.querySelector(".chain[data-status=unanswered],.chain[data-status=unresolved-clarification],.chain[data-status=evidence-only],.chain[data-status=runtime-error],.chain[data-status=delivery-failed]"))filters[1].value="";apply();</script></html>';
}
function csv(v){
 let s=String(v??'');
 if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
export function csvReport(data){
 const columns=['chain_id','chain_review_status','timestamp_utc','campaign','command','question','operation','outcome','resolution_method','answer_preview','source_refs','cards','images','delivery','response_ms','followup','redacted','revision'];
 const rows=[columns.map(csv).join(',')];
 for(const c of data.chains)for(const r of c.events){
  rows.push([c.chainId,c.status,date(r.created_ms),r.campaign,r.command,r.question,r.operation,r.outcome,r.resolution_method,r.preview,JSON.stringify(r.refs),r.cards,r.images,r.delivery,r.response_ms,r.is_followup,r.redacted,r.revision].map(csv).join(','));
 }
 return rows.join('\r\n')+'\r\n';
}
async function cli(){
 const [file,dir]=process.argv.slice(2);if(!file||!dir)throw Error('Usage: node companion/audit-report.mjs <private-export.json> <private-output-folder> (outside source repo)');
 const output=resolve(dir),repo=await realpath(fileURLToPath(new URL('..',import.meta.url)));
 const inside=p=>{const rel=relative(repo,p);return !rel||!rel.startsWith('..')&&!isAbsolute(rel)};
 if(inside(output))throw Error('Choose a private output folder outside the source repository');
 // Resolve nearest existing ancestor before mkdir so symlinks cannot direct
 // a supposedly private export into the repository.
 let ancestor=output;
 for(;;){try{ancestor=await realpath(ancestor);break;}catch{const parent=resolve(ancestor,'..');if(parent===ancestor)throw Error('No output ancestor');ancestor=parent;}}
 if(inside(ancestor))throw Error('Output resolves inside repository');
 const data=summarize(JSON.parse(await readFile(resolve(file),'utf8')));
 await mkdir(output,{recursive:true,mode:0o700});const real=await realpath(output);
 if(inside(real))throw Error('Output resolves inside repository');
 await writeFile(join(real,'question-review.html'),htmlReport(data),{mode:0o600,flag:'wx'});
 await writeFile(join(real,'question-log.csv'),csvReport(data),{mode:0o600,flag:'wx'});
 console.log('Created private review for '+data.rows+' turns and '+data.chains.length+' question chains.');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)cli().catch(e=>{console.error(e.message);process.exitCode=1});
