import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { stringify } from 'yaml';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { buildQuartz } from '../src/adapters/quartz.js';
import { build } from '../src/core/build.js';
import { FileVault } from '../src/adapters/filesystem.js';
import { hash } from '../src/core/assets.js';
const vaultRoot=process.argv[2],notes=process.argv.slice(3);
if(!vaultRoot||notes.length<2)throw Error('Supply vault and two NPC paths');
const observed=new Map<string,string>();
class Observed extends FileVault {override async read(p:string){const b=await super.read(p);observed.set(p,hash(b));return b;}}
const vault=new Observed(vaultRoot);
await build(vault,{audience:'dm',notes,assetRoots:['z-Assets']});
await fs.mkdir('.local/quartz-smoke',{recursive:true});
const root=await fs.mkdtemp(path.resolve('.local/quartz-smoke/run-'));
const dm=path.join(root,'dm');
const dmResult=await buildQuartz(vaultRoot,dm,{audience:'dm',notes,assetRoots:['z-Assets']});
assert.equal(dmResult.pages,notes.length);
const players=await buildQuartz(vaultRoot,path.join(root,'players'),{audience:'players',notes,assetRoots:['z-Assets']});
assert.equal(players.pages,0);

// Private local fixture exercises the actual verified template without tracking it.
const fixture=path.join(root,'fixture');
await fs.mkdir(path.join(fixture,'templates'),{recursive:true});
await fs.mkdir(path.join(fixture,'1-Campaigns/Fixture'),{recursive:true});
await fs.mkdir(path.join(fixture,'z-Assets'));
const template=(await vault.list()).find(p=>p.endsWith('/NPC Body.md'))!;
await fs.writeFile(path.join(fixture,'templates/NPC Body.md'),await vault.read(template));
const images=await Promise.all(['blue','green','red'].map(background=>sharp({create:{width:40,height:40,channels:3,background}}).png().toBuffer()));
for(let i=0;i<images.length;i++)await fs.writeFile(path.join(fixture,'z-Assets/'+i+'.png'),images[i]);
const note='1-Campaigns/Fixture/IDENTITY_SENTINEL.md';
const data={
 type:'npc',template:'npctemplate',name:'IDENTITY_SENTINEL',summary:'Approved scholar',
 primary_image:'[[0.png]]',alternate_images:[
  {image:'[[1.png]]',label:'Approved alternate',description:'Approved caption'},
  {image:'[[2.png]]',label:'CAPTION_SENTINEL',description:'DESCRIPTION_SENTINEL'},
 ],revealed_secrets:{shared_personal:['SECRET_SENTINEL']},
 wiki:{visibility:'players',player:{title:'Scholar',slug:'scholar',fields:['summary','primary_image','alternate_images'],assets:images.slice(0,2).map((b,i)=>({path:'z-Assets/'+i+'.png',sha256:hash(b)}))}},
};
await fs.writeFile(path.join(fixture,note),'---\n'+stringify(data)+'---\n'+String.fromCharCode(96).repeat(3)+'meta-bind-embed\n[[NPC Body]]\n'+String.fromCharCode(96).repeat(3)+'\n');
const safe=path.join(root,'synthetic-players');
await buildQuartz(fixture,safe,{audience:'players',notes:[note]});
for(const dir of [safe]){
 const reader=new FileVault(dir);
 for(const p of await reader.list())assert.doesNotMatch(p+Buffer.from(await reader.read(p)).toString(),/SENTINEL/);
}
for(const [p,h] of observed)assert.equal(hash(await new FileVault(vaultRoot).read(p)),h);
const files=new Map<string,Uint8Array>();
for(const [prefix,dir] of [['real',dm],['safe',safe]]){
 const reader=new FileVault(dir);
 for(const p of await reader.list())files.set(prefix+'/'+p,await reader.read(p));
}
const server=createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url??'/','http://localhost').pathname).slice(1);
 const key=files.has(name)?name:name+'.html';
 const bytes=files.get(key);if(!bytes){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'} as Record<string,string>)[path.extname(key)]??'application/octet-stream');res.end(bytes);
});
await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
const port=(server.address() as {port:number}).port;
const browser=await chromium.launch({channel:process.env.PUBLISHER_BROWSER_CHANNEL??(process.platform==='win32'?'msedge':undefined)});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors:string[]=[];const external:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',r=>{if(new URL(r.request().url()).hostname!=='127.0.0.1'){external.push(r.request().url());return r.abort();}return r.continue();});
 const realPages=[...files].filter(([p])=>p.startsWith('real/')&&p.endsWith('.html')&&!p.endsWith('/index.html')).sort((a,b)=>Buffer.from(b[1]).toString().split('carousel-slide').length-Buffer.from(a[1]).toString().split('carousel-slide').length);
 for(const route of ['safe/scholar',realPages[0][0]]){
  await page.goto('http://127.0.0.1:'+port+'/'+route);
  const carousel=page.locator('.wiki-carousel').first();
  await carousel.locator('.carousel-controls:visible').waitFor();
  assert.ok(await carousel.locator('.carousel-slide').count()>=2);
  await carousel.locator('[data-carousel-next]:visible').click();
  assert.match(await carousel.locator('.carousel-count:visible').innerText(),/^2 \/ /);
  await carousel.locator('[data-carousel-expand]:visible').click();
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({state:'detached'});
  const imageOk=await carousel.locator('img').evaluateAll(async imgs=>{await Promise.all(imgs.map(img=>{(img as HTMLImageElement).loading='eager';return (img as HTMLImageElement).decode();}));return imgs.every(img=>(img as HTMLImageElement).naturalWidth>0);});assert.ok(imageOk);
  await page.screenshot({path:path.join(root,route.startsWith('real')?'real-desktop.png':'synthetic-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.screenshot({path:path.join(root,route.startsWith('real')?'real-mobile.png':'synthetic-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}finally{await browser.close();await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));}
await fs.writeFile('.local/latest-quartz-smoke.json',JSON.stringify({root,dm,unchangedReadFiles:observed.size}));
console.log(JSON.stringify({dmPages:dmResult.pages,dmFiles:dmResult.files,unclassifiedPlayerPages:players.pages,unchangedReadFiles:observed.size,syntheticPlayerNoLeak:true,carouselBrowser:'passed'}));


