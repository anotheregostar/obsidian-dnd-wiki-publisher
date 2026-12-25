import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { defaultQuartzRuntime, quartzCommit } from '../src/adapters/quartz.js';
const exec=promisify(execFile);
const npm=process.env.npm_execpath;
if(!npm)throw Error('Run through npm run quartz:setup');
try{await fs.lstat(defaultQuartzRuntime);throw Error('QUARTZ_RUNTIME_EXISTS');}
catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
await fs.mkdir(path.dirname(defaultQuartzRuntime),{recursive:true});
await exec('git',['clone','--depth','1','--branch','v4.5.2','https://github.com/jackyzha0/quartz.git',defaultQuartzRuntime],{windowsHide:true});
const {stdout}=await exec('git',['-C',defaultQuartzRuntime,'rev-parse','HEAD'],{windowsHide:true});
if(stdout.trim()!==quartzCommit)throw Error('QUARTZ_REVISION_MISMATCH');
await exec(process.execPath,[npm,'ci','--no-audit','--no-fund'],{cwd:defaultQuartzRuntime,timeout:180000,maxBuffer:4*1024*1024,windowsHide:true});
console.log('Pinned Quartz runtime ready; no content exported.');

