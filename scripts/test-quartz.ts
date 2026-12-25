import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { stringify } from 'yaml';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { buildQuartz } from '../src/adapters/quartz.js';
import { FileVault } from '../src/adapters/filesystem.js';
import { hash } from '../src/core/assets.js';

await fs.mkdir('.local/quartz-tests',{recursive:true});
const root=await fs.mkdtemp(path.resolve('.local/quartz-tests/run-'));
const vault=path.join(root,'vault');
await fs.mkdir(path.join(vault,'1-Campaigns/Test'),{recursive:true});
await fs.mkdir(path.join(vault,'z-Assets'));
const photo=await sharp({create:{width:20,height:20,channels:3,background:'blue'}}).withExif({IFD0:{ImageDescription:'EXIF_SECRET_SENTINEL'}}).jpeg().toBuffer();
await fs.writeFile(path.join(vault,'z-Assets/IMAGE_SECRET_SENTINEL.jpg'),photo);
const notes=['SOURCE_SECRET_SENTINEL','Second','HIDDEN_SECRET_SENTINEL','Unclassified'].map(n=>'1-Campaigns/Test/'+n+'.md');
const md=(data:unknown,body:string)=>'---\n'+stringify(data)+'---\n'+body;
const policy=(title:string,slug:string)=>({visibility:'players',player:{title,slug,fields:['summary'],body:true,assets:[{path:'z-Assets/IMAGE_SECRET_SENTINEL.jpg',sha256:hash(photo)}]}});
await fs.writeFile(path.join(vault,notes[0]),md({aliases:['ALIAS_SECRET_SENTINEL'],secret:'FIELD_SECRET_SENTINEL',wiki:policy('Approved Scholar','scholar')},'Public discovery. [[Second]] [[HIDDEN_SECRET_SENTINEL|LABEL_SECRET_SENTINEL]] ![[IMAGE_SECRET_SENTINEL.jpg]]'));
await fs.writeFile(path.join(vault,notes[1]),md({wiki:policy('Approved Library','library')},'[[SOURCE_SECRET_SENTINEL]] Public archives.'));
await fs.writeFile(path.join(vault,notes[2]),md({name:'DM <img data-search-attack src=x> title',wiki:{visibility:'dm'}},'BODY_SECRET_SENTINEL'));
await fs.writeFile(path.join(vault,notes[3]),md({},'UNCLASSIFIED_SECRET_SENTINEL'));
const source=new FileVault(vault);
async function snapshot(reader:FileVault) {const entries=await reader.list();return new Map(await Promise.all(entries.map(async p=>[p,await reader.read(p)] as const)));}
const before=await snapshot(source);
const out=path.join(root,'players');
const options={audience:'players' as const,notes,assetRoots:['z-Assets']};
const result=await buildQuartz(vault,out,options);
const repeat=path.join(root,'repeat');
const second=await buildQuartz(vault,repeat,options);
const published=await snapshot(new FileVault(out));
assert.deepEqual(published,await snapshot(new FileVault(repeat)));
async function scan(reader:FileVault) {
 for(const [name,bytes] of await snapshot(reader)){
  assert.doesNotMatch(name+'\n'+Buffer.from(bytes).toString(),/SECRET_SENTINEL/i);
 }
}
await scan(new FileVault(out));
for(const run of [result.run,second.run]){
 await scan(new FileVault(path.join(run,'content')));
 // Cache maps may contain implementation paths, but never campaign text.
 const cache=path.join(run,'engine/quartz/.quartz-cache');
 for(const name of await fs.readdir(cache))assert.doesNotMatch(await fs.readFile(path.join(cache,name),'utf8'),/SECRET_SENTINEL/);
}
const index=JSON.parse(Buffer.from(published.get('static/contentIndex.json')!).toString());
assert.deepEqual(Object.keys(index).sort(),['index','library','scholar']);
assert.deepEqual(index.scholar.links,['library']);
assert.deepEqual(index.library.links,['scholar']);
assert.equal(index.scholar.filePath,'scholar.md');
assert.match(index.scholar.content,/Public discovery/);
assert.doesNotMatch(Buffer.from(published.get('library.html')!).toString(),/ALIAS_SECRET/);
assert.match(Buffer.from(published.get('library.html')!).toString(),/backlinks/);
await assert.rejects(buildQuartz(vault,out,options),/OUTPUT_EXISTS/);
const empty=path.join(root,'empty');
await buildQuartz(vault,empty,{audience:'players',notes:[notes[3]]});
assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(path.join(empty,'static/contentIndex.json'),'utf8'))),['index']);
const dm=path.join(root,'dm');
await buildQuartz(vault,dm,{...options,audience:'dm'});
const dmFiles=await snapshot(new FileVault(dm));
assert.match([...dmFiles.values()].map(b=>Buffer.from(b).toString()).join(''),/BODY_SECRET_SENTINEL/);
assert.deepEqual(before,await snapshot(source));

// Serve only already generated files; clean Quartz routes resolve to .html.
for(const [name,bytes] of dmFiles)published.set('dm/'+name,bytes);
const server=createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url??'/','http://localhost').pathname).slice(1)||'index.html';
 const key=published.has(name)?name:name+'.html';
 const data=published.get(key);
 if(!data){res.writeHead(404);res.end();return;}
 const ext=path.extname(key);
 res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'} as Record<string,string>)[ext]??'application/octet-stream');
 res.end(data);
});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
const port=(server.address() as {port:number}).port;
const browser=await chromium.launch({channel:process.env.PUBLISHER_BROWSER_CHANNEL??(process.platform==='win32'?'msedge':undefined)});
try{
 const page=await browser.newPage();
 const errors:string[]=[];const external:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',route=>{if(new URL(route.request().url()).hostname!=='127.0.0.1'){external.push(route.request().url());return route.abort();}return route.continue();});
 await page.goto('http://127.0.0.1:'+port+'/scholar');
 await page.locator('article a[href="./library"]').click();
 await page.waitForURL('**/library');
 assert.equal(await page.locator('.backlinks a').filter({hasText:'Approved Scholar'}).count(),1);
 await page.locator('button.search-button').click();
 await page.locator('input.search-bar').fill('discovery');
 await page.locator('.result-card').first().waitFor();
 assert.match(await page.locator('.result-card').first().innerText(),/Approved Scholar/);
 await page.locator('.result-card').first().click();
 await page.waitForURL('**/scholar');
 await page.screenshot({path:path.join(root,'quartz-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await page.screenshot({path:path.join(root,'quartz-mobile.png'),fullPage:true});
 await page.goto('http://127.0.0.1:'+port+'/dm/index');
 await page.locator('button.search-button').click();
 await page.locator('input.search-bar').fill('BODY_SECRET_SENTINEL');
 await page.locator('.result-card').first().waitFor();
 assert.equal(await page.locator('[data-search-attack]').count(),0);
 assert.match(await page.locator('.result-card').first().innerText(),/DM <img/);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}finally{await browser.close();await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
await fs.writeFile('.local/latest-quartz-test.json',JSON.stringify({root,out,run:result.run}));
console.log(JSON.stringify({pages:result.pages,files:result.files,deterministic:true,sourceUnchanged:true,leakScan:'passed',browser:'passed'}));

