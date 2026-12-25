import { patchQuartzSearch } from './quartz-patches.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { FileVault, validateDestination, writeFresh } from './filesystem.js';
import { stageQuartz } from './quartz-stage.js';
import { fail } from '../core/model.js';
import type { BuildOptions } from '../core/build.js';
import { carouselCss, carouselScript } from '../ui/carousel.js';
const exec=promisify(execFile);
const projectRoot=fileURLToPath(new URL('../../',import.meta.url));
export const quartzCommit='4923affa7722dfc751f1074348e6dad214fe0c08';
export const defaultQuartzRuntime=path.join(projectRoot,'.local/quartz-runtime');
/** Engine sees only an audience projection. Each run gets separate content/cache/output. */
export async function buildQuartz(vaultRoot:string,output:string,options:BuildOptions,runtime=defaultQuartzRuntime) {
 await validateDestination(vaultRoot,output);
 const gitArgs=['-c','safe.directory='+path.resolve(runtime).replaceAll('\\','/'),'-C',runtime];
 try {
  const {stdout}=await exec('git',[...gitArgs,'rev-parse','HEAD']);
  if(stdout.trim()!==quartzCommit)fail('QUARTZ_REVISION_MISMATCH');
  await exec('git',[...gitArgs,'diff','--exit-code','HEAD','--','quartz','package.json','package-lock.json']);
  await fs.access(path.join(runtime,'node_modules'));
 }catch{fail('QUARTZ_RUNTIME_NOT_READY');}
 const stage=await stageQuartz(new FileVault(vaultRoot),options);
 const runs=path.join(projectRoot,'.local/quartz-runs');
 // Resolve and check the scratch destination too, including existing parent symlinks.
 await validateDestination(vaultRoot,path.join(runs,'new-run'));
 await fs.mkdir(runs,{recursive:true});
 const run=await fs.mkdtemp(path.join(runs,options.audience+'-'));
 const engine=path.join(run,'engine');
 await fs.mkdir(engine);
 await fs.cp(path.join(runtime,'quartz'),path.join(engine,'quartz'),{
  recursive:true,filter:src=>!src.split(path.sep).includes('.quartz-cache'),
 });
 const searchPath=path.join(engine,'quartz/components/scripts/search.inline.ts');
 await fs.writeFile(searchPath,patchQuartzSearch(await fs.readFile(searchPath,'utf8')));
 await fs.copyFile(path.join(runtime,'package.json'),path.join(engine,'package.json'));
 await fs.symlink(path.resolve(runtime,'node_modules'),path.join(engine,'node_modules'),process.platform==='win32'?'junction':'dir');
 await fs.mkdir(path.join(engine,'publisher'));
 for(const name of ['quartz.config.ts','quartz.layout.ts'])await fs.copyFile(path.join(projectRoot,'quartz',name),path.join(engine,name));
 for(const name of ['Head.tsx','Carousel.ts','Navigation.tsx'])await fs.copyFile(path.join(projectRoot,'quartz',name),path.join(engine,'publisher',name));
 await fs.writeFile(path.join(engine,'publisher/carousel.inline.js'),carouselScript);
 await fs.writeFile(path.join(engine,'publisher/publisher.scss'),await fs.readFile(path.join(projectRoot,'quartz/publisher.scss'),'utf8')+carouselCss);
 await writeFresh(vaultRoot,path.join(run,'content'),stage.files);
 try {
  await exec(process.execPath,['quartz/bootstrap-cli.mjs','build','--directory',path.join(run,'content'),'--output',path.join(run,'generated'),'--concurrency','1'],{cwd:engine,maxBuffer:4*1024*1024,timeout:180000,windowsHide:true});
 }catch{fail('QUARTZ_BUILD_FAILED');}
 const generated=new FileVault(path.join(run,'generated'));
 const files=new Map<string,Uint8Array>();
 for(const name of await generated.list())files.set(name,await generated.read(name));
 const expected=[...stage.files.keys()].filter(p=>p.endsWith('.md')).map(p=>p.slice(0,-3));
 const index=JSON.parse(Buffer.from(files.get('static/contentIndex.json')??[]).toString('utf8'));
 if(Object.keys(index).sort().join('|')!==expected.sort().join('|')||
    expected.some(s=>!files.has(s+'.html')))fail('QUARTZ_INCOMPLETE_OUTPUT');
 // All cache/source artifacts stay local; only known generated web artifacts can be delivered.
 const allowed=new Set([...expected.map(s=>s+'.html'),'index.css','prescript.js','postscript.js','static/contentIndex.json',
  ...[...stage.files.keys()].filter(p=>p.startsWith('assets/'))]);
 if([...files.keys()].some(p=>!allowed.has(p)))fail('QUARTZ_UNEXPECTED_OUTPUT');
 await writeFresh(vaultRoot,output,files);
 return {pages:stage.pages,files:files.size,diagnostics:stage.diagnostics,run};
}



