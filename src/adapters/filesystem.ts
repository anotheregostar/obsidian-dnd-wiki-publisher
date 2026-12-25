import fs from 'node:fs/promises';
import path from 'node:path';
import { fail, safePath, type VaultReader } from '../core/model.js';
export class FileVault implements VaultReader {
  constructor(readonly root: string) {}
  async list(): Promise<string[]> {
    const base = await fs.realpath(this.root); const found:string[]=[];
    const walk=async(dir:string):Promise<void> => {
      for (const e of await fs.readdir(dir,{withFileTypes:true})) {
        if (e.name.startsWith('.')) continue;
        const p=path.join(dir,e.name);
        if (e.isSymbolicLink()) fail('SOURCE_SYMLINK');
        if (e.isDirectory()) await walk(p);
        else if(e.isFile()) found.push(path.relative(base,p).split(path.sep).join('/'));
      }
    };
    await walk(base); return found.sort();
  }
  async read(name:string):Promise<Uint8Array> {
    safePath(name); const base=await fs.realpath(this.root); const dest=path.join(base,...name.split('/'));
    let current=base;
    for(const part of name.split('/')) {current=path.join(current,part);if((await fs.lstat(current)).isSymbolicLink())fail('SOURCE_SYMLINK');}
    const real=await fs.realpath(dest);
    if(!within(base,real))fail('SOURCE_ESCAPE');
    return fs.readFile(real);
  }
}
function within(parent:string,child:string) {const rel=path.relative(parent,child);return rel==='' || (!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));}
export async function validateDestination(vaultRoot:string,output:string) {
  const source=await fs.realpath(vaultRoot); const requested=path.resolve(output);
  let ancestor=path.dirname(requested); const suffix=[path.basename(requested)];
  while(true) {try {await fs.lstat(ancestor);break;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;suffix.unshift(path.basename(ancestor));const next=path.dirname(ancestor);if(next===ancestor)fail('INVALID_OUTPUT');ancestor=next;}}
  const real=path.join(await fs.realpath(ancestor),...suffix);
  if(within(source,real)||within(real,source))fail('OUTPUT_OVERLAPS_SOURCE');
  try {await fs.lstat(requested);fail('OUTPUT_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  return real;
}
export async function writeFresh(vaultRoot:string,output:string,files:Map<string,Uint8Array>) {
  const dest=await validateDestination(vaultRoot,output);
  // Exclusive directory creation; never merge artifacts from earlier/a different audience build.
  await fs.mkdir(path.dirname(dest),{recursive:true});
  await fs.mkdir(dest);
  for(const [name,bytes] of [...files].sort(([a],[b])=>a<b?-1:a>b?1:0)) {
    safePath(name);const p=path.join(dest,...name.split('/'));await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,bytes,{flag:'wx'});
  }
}

