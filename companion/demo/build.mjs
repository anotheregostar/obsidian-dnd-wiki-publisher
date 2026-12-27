// Source-only demo builder: requires a separately generated, verified public
// index. Neither the bundled app nor campaign data belong in source control.
import {copyFile,cp,mkdir,readFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
const source=dirname(fileURLToPath(import.meta.url));
const [indexDir,outArg]=process.argv.slice(2);
if(!indexDir||!outArg)throw Error('Usage: node companion/demo/build.mjs <verified-layout-index-directory> <new-output-directory>');
const out=resolve(outArg);
// Pin to exactly the already reviewed snapshot; future data updates require
// an explicit revalidation and intentional change to these checksums.
const expected={
 waterdeep:'dcfa2226e1f80f098d9ea896ea2333a160c46543c60bf5571f1473daac7cb542',
 candlekeep:'2a7c55a181bb2a3ed6d40c3870cbc2b66df0e14eff0a9806c6197a8bd2f145da'
};
for(const [campaign,hash] of Object.entries(expected)){
 const raw=await readFile(join(indexDir,'companion-'+campaign+'.json'));
 if(createHash('sha256').update(raw).digest('hex')!==hash)throw Error('Index is not the reviewed public snapshot: '+campaign);
 const data=JSON.parse(raw);if(!data.documents?.every(d=>d.campaign===({waterdeep:'Waterdeep',candlekeep:'Candlekeep'})[campaign]&&d.kind!=='dmsummary'))throw Error('Unexpected index scope');
}
await mkdir(out,{recursive:false});await mkdir(join(out,'data'));
for(const file of ['index.html','style.css'])await copyFile(join(source,file),join(out,file));
await cp(join(source,'branding'),join(out,'branding'),{recursive:true});
for(const campaign of Object.keys(expected))await copyFile(join(indexDir,'companion-'+campaign+'.json'),join(out,'data',campaign+'.json'));
await build({entryPoints:[join(source,'src','app.mjs')],bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:join(out,'app.js')});
console.log('Built exact pinned-source Companion demo to '+out+'; do not commit the generated output.');
