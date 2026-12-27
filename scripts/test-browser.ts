import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { renderCarousel, carouselCss, carouselScript } from '../src/ui/carousel.js';
import { siteDocument, siteCss } from '../src/core/build.js';
import type { ProjectedNote } from '../src/core/model.js';
import sharp from 'sharp';
const output='.local/browser';
await fs.mkdir(output,{recursive:true});
const note:ProjectedNote={path:'1-Campaigns/Test/Scholar.md',data:{primary_image:'one',alternate_images:[{image:'two',label:'Second portrait',description:'Alternate appearance'},{image:'denied',label:'SECRET_SENTINEL'}]},body:'',title:'Test Scholar',slug:'scholar',assetApprovals:[]};
const image=async(v:unknown)=>v==='denied'||!v?'':'<img src="'+String(v)+'.png" alt="Portrait">';
const html=await renderCarousel(note,{image,value:async v=>String(v??'')});
const single=await renderCarousel({...note,data:{primary_image:'one'}},{image,value:async v=>String(v??'')});
const enc=new TextEncoder();
const files=new Map<string,Uint8Array>([
 ['index.html',enc.encode(siteDocument('Carousel test',html+single))],
 ['site.css',enc.encode(siteCss+carouselCss)],['carousel.js',enc.encode(carouselScript)],
 ['one.png',await sharp({create:{width:200,height:300,channels:3,background:'#739ac9'}}).png().toBuffer()],
 ['two.png',await sharp({create:{width:200,height:300,channels:3,background:'#be8864'}}).png().toBuffer()],
]);
for(const [name,b] of files)assert.doesNotMatch(name+Buffer.from(b).toString('utf8'),/SECRET_SENTINEL|denied/);
const server=http.createServer((req,res)=>{
 const key=(req.url??'/').slice(1)||'index.html';const bytes=files.get(key);
 if(!bytes){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',key.endsWith('.js')?'text/javascript':key.endsWith('.css')?'text/css':key.endsWith('.png')?'image/png':'text/html');
 res.end(bytes);
});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
const addr=server.address();assert.ok(addr&&typeof addr==='object');
const url='http://127.0.0.1:'+addr.port+'/';
let browser;
try {
 browser=await chromium.launch({channel:process.env.PUBLISHER_BROWSER_CHANNEL??(process.platform==='win32'?'msedge':undefined),headless:true});
 const page=await browser.newPage({viewport:{width:1100,height:850}});
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('Content Security Policy'))errors.push(msg.text());});
 await page.goto(url);
 const root=page.locator('.wiki-carousel').first();
 const count=root.locator('.carousel-count:visible');
 await root.locator('.carousel-controls:visible').waitFor({state:'visible'});
 assert.equal(await count.textContent(),'1 / 2');
 const frameBounds=await root.locator('.carousel-frame:visible').boundingBox(),nextBounds=await root.getByRole('button',{name:'Next image',exact:true}).boundingBox(),counterBounds=await count.boundingBox();
 assert.ok(frameBounds&&nextBounds&&counterBounds&&nextBounds.x>=frameBounds.x&&nextBounds.x+nextBounds.width<=frameBounds.x+frameBounds.width&&counterBounds.y+counterBounds.height<=frameBounds.y+frameBounds.height);

 await root.getByRole('button',{name:'Next image',exact:true}).click();assert.equal(await count.textContent(),'2 / 2');
 await root.getByRole('button',{name:'Next image',exact:true}).click();assert.equal(await count.textContent(),'1 / 2');
 await root.getByRole('button',{name:'Previous image',exact:true}).click();assert.equal(await count.textContent(),'2 / 2');
 await root.focus();await page.keyboard.press('Home');assert.equal(await count.textContent(),'1 / 2');
 await page.keyboard.press('ArrowRight');assert.equal(await count.textContent(),'2 / 2');
 await page.keyboard.press('ArrowLeft');assert.equal(await count.textContent(),'1 / 2');
 await root.focus();await page.keyboard.press('End');assert.equal(await count.textContent(),'2 / 2');
 assert.equal(await page.locator('.wiki-carousel').nth(1).locator('.carousel-count').textContent(),'1 / 1');
 assert.equal(await page.locator('.wiki-carousel').nth(1).locator('[data-carousel-prev]').isVisible(),false);
 await root.getByRole('button',{name:'Open fullscreen viewer',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.waitFor({state:'visible'});
 assert.equal(await dialog.locator('.carousel-count:visible').textContent(),'2 / 2');
 await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 assert.equal(await page.locator('.wiki-carousel').count(),2);
 await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Open fullscreen viewer');
 assert.equal(await page.getByRole('button',{name:'Open fullscreen viewer',exact:true}).first().evaluate(e=>document.activeElement===e),true);
 await page.screenshot({path:output+'/carousel-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await root.focus();await page.keyboard.press('Home');
 const frame=root.locator('.carousel-slides');
 await frame.dispatchEvent('touchstart',{touches:[{identifier:0,clientX:250,clientY:100}]});
 await frame.dispatchEvent('touchend',{changedTouches:[{identifier:0,clientX:100,clientY:100}]});
 assert.equal(await count.textContent(),'2 / 2');
 await frame.dispatchEvent('touchstart',{touches:[{identifier:0,clientX:200,clientY:100}]});
 await frame.dispatchEvent('touchend',{changedTouches:[{identifier:0,clientX:180,clientY:300}]});
 assert.equal(await count.textContent(),'2 / 2','vertical scrolling must not change slides');
 assert.equal(await root.locator('.carousel-slide:visible').count(),1);
 await page.screenshot({path:output+'/carousel-mobile.png',fullPage:true});
 const noJs=await browser.newContext({javaScriptEnabled:false});
 const fallback=await noJs.newPage();await fallback.goto(url);
 assert.equal(await fallback.locator('.carousel-slide:visible').count(),3);
 assert.equal(await fallback.locator('.carousel-controls:visible').count(),0);
 await noJs.close();assert.deepEqual(errors,[]);
 if(process.argv.includes('--real')) {
  const smoke=JSON.parse(await fs.readFile('.local/latest-smoke.json','utf8'));
  const dir=path.join(smoke.output,'dm');
  const candidates=[];
  for(const name of await fs.readdir(dir))if(name.endsWith('.html')&&name!=='index.html')candidates.push({name,count:((await fs.readFile(path.join(dir,name),'utf8')).match(/class="carousel-slide"/g)??[]).length});
  candidates.sort((a,b)=>b.count-a.count);
  await page.setViewportSize({width:1280,height:900});await page.goto(pathToFileURL(path.join(dir,candidates[0].name)).href);
  await page.locator('.carousel-controls:visible').waitFor({state:'visible'});
  assert.equal(await page.locator('.carousel-slide').count(),candidates[0].count);
  await page.getByRole('button',{name:'Next image',exact:true}).click();
  assert.equal(await page.locator('.carousel-count:visible').textContent(),'2 / '+candidates[0].count);
  await page.screenshot({path:output+'/real-npc-desktop.png'});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:output+'/real-npc-mobile.png'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.deepEqual(errors,[]);
 }

 console.log('Browser checks passed: arrows/wraparound, keyboard, overlay controls, independent/single carousels, fullscreen/Escape/focus, swipe, mobile, no-JS fallback, CSP, private sentinel.');
} finally {await browser?.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}

