import { parseArgs } from 'node:util';
import { loadInventory, inventoryCounts } from '../src/core/inventory.js';
import { project } from '../src/core/visibility.js';
import { build } from '../src/core/build.js';
import { buildQuartz } from '../src/adapters/quartz.js';
import { FileVault, validateDestination, writeFresh } from '../src/adapters/filesystem.js';
import { ExportError, fail, type Audience } from '../src/core/model.js';
try {
 const {values}=parseArgs({options:{vault:{type:'string'},out:{type:'string'},audience:{type:'string'},note:{type:'string',multiple:true},campaign:{type:'string',multiple:true},inventory:{type:'boolean'},'campaign-preview':{type:'boolean'},'pc-tabs-preview':{type:'boolean'},'asset-root':{type:'string',multiple:true},format:{type:'string',default:'html'},'quartz-runtime':{type:'string'},validate:{type:'boolean'},help:{type:'boolean'}},strict:true});
 if(values.help)console.log('npm run export -- --vault <path> --audience players|dm --note <relative.md> [--note ...] [--asset-root <folder>] --out <new-directory> [--format html|quartz] [--quartz-runtime <pinned-checkout>]\nUse --validate without --out for in-memory exporter validation (does not run Quartz).\nUse --campaign <name> --inventory to inspect canonical pages (private DM report), or --campaign <name> --campaign-preview --audience dm --out <new-directory> for an HTML-only private preview.');
 else {
  if(!values.vault||!values.audience||!['players','dm'].includes(values.audience))fail('CLI_ARGUMENTS_REQUIRED');
  if(values.inventory){
   if(!values.campaign?.length||values.note?.length||values.out||values.validate||values['campaign-preview'])fail('INVENTORY_SCOPE_REQUIRED');
   const vault=new FileVault(values.vault),inventory=await loadInventory(vault,await vault.list(),values.campaign,values.audience as Audience);
   if(values.audience==='dm')console.log(JSON.stringify({audience:'dm',campaigns:inventoryCounts(inventory.entries),entries:inventory.entries,publicationEnabled:false}));
   else{
    const eligible=new Set(inventory.entries.filter(e=>e.disposition==='page'&&!e.dmOnly).map(e=>e.path));
    const pages=inventory.notes.filter(n=>eligible.has(n.path)).map(n=>project(n,'players',[])).filter(Boolean).map(n=>({title:n!.title,slug:n!.slug}));
    console.log(JSON.stringify({audience:'players',pages,publicationEnabled:false}));
   }
  }else{
  if(!values.out&&!values.validate)fail('CLI_ARGUMENTS_REQUIRED');
  if(!['html','quartz'].includes(values.format!))fail('INVALID_FORMAT');
  if(values.out)await validateDestination(values.vault,values.out);
  if(values['campaign-preview']&&values.format!=='html')fail('PRIVATE_PREVIEW_HTML_ONLY');
  const options={audience:values.audience as Audience,notes:values.note??[],campaigns:values.campaign,campaignPreview:values['campaign-preview'],pcTabsPreview:values['pc-tabs-preview'],assetRoots:values['asset-root']??(values.campaign?.length?['z-Assets']:undefined)};
  let pages:number,files:number,diagnostics:{code:string}[],preview:unknown;
  if(values.format==='quartz'&&!values.validate){
   const result=await buildQuartz(values.vault,values.out!,options,values['quartz-runtime']);
   ({pages,files,diagnostics}=result);
  }else{
   const result=await build(new FileVault(values.vault),options);
   if(values.out&&!values.validate)await writeFresh(values.vault,values.out,result.files);
   pages=result.pages;files=result.files.size;diagnostics=result.diagnostics;preview=result.preview;
  }
  console.log(JSON.stringify({audience:values.audience,format:values.format,validatedExporterOnly:!!values.validate,pages,files,diagnostics:[...new Set(diagnostics.map(d=>d.code))].sort(),publicationEnabled:false,...(preview?{preview}:{})}));
  }
 }
}catch(e){console.error(e instanceof ExportError?e.code:'BUILD_FAILED');process.exitCode=1;}

