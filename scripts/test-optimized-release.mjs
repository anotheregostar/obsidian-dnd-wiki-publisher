import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';
import {servePreview} from './serve-preview.mjs';
const [site,source,reportPath]=process.argv.slice(2);
if(!site||!source||!reportPath)throw Error('Usage: node scripts/test-optimized-release.mjs SITE SOURCE REPORT');
const root=path.resolve(site),old=path.resolve(source);
const report=JSON.parse(await fs.readFile(reportPath,'utf8'));
const mapping=new Map(report.assets.map(x=>[x.from,x.to]));
const pat=/assets\/[a-f0-9]{64}\.(?:png|webp)/g;
for(const entry of await fs.readdir(old,{withFileTypes:true})){
 if(!entry.isFile())continue;
 const before=await fs.readFile(path.join(old,entry.name),'utf8');
 assert.equal(await fs.readFile(path.join(root,entry.name),'utf8'),before.replace(pat,m=>{assert.ok(mapping.has(m),m);return mapping.get(m);}),entry.name);
}
const {server,url}=await servePreview(root,0);
let browser;
try{
 const executable=process.env.WIKI_BROWSER_PATH ?? (process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined);
 browser=await chromium.launch({headless:true,...(executable?{executablePath:executable}:{})});
 const page=await browser.newPage({viewport:{width:1450,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 assert.equal((await page.goto(url+'index.html')).status(),200);
 for(let i=0;i<report.assets.length;i+=12){
  const batch=report.assets.slice(i,i+12).map(x=>({url:x.to,size:x.newDimensions}));
  const result=await page.evaluate(async batch=>Promise.all(batch.map(async item=>{const img=new Image();img.src=item.url;await img.decode();return [img.naturalWidth,img.naturalHeight]})),batch);
  assert.deepEqual(result,batch.map(x=>x.size));
 }
 await page.goto(url+'search.html');
 await page.locator('#wiki-query').fill('Jarlaxle');
 await page.locator('#wiki-campaign').selectOption('Waterdeep');
 await page.locator('#wiki-kind').selectOption('npc');
 assert.equal(await page.locator('.web-result-title a').first().textContent(),'Jarlaxle');
 await page.locator('.web-result-title a').first().click();assert.equal(await page.title(),'Jarlaxle');
 await page.locator('[data-wiki-favourite]').click();
 await page.goto(url+'saved.html');assert.equal(await page.locator('#wiki-favourites .web-route').first().textContent(),'Jarlaxle');
 await page.reload();assert.equal(await page.locator('#wiki-favourites .web-route').first().textContent(),'Jarlaxle');
 await page.goto(url+'sessions.html');assert.equal(await page.locator('.web-session:not([hidden])').count(),17);
 await page.setViewportSize({width:412,height:915});
 for(const name of ['index.html','search.html','sessions.html','saved.html']){
  await page.goto(url+name);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({decodedAssets:report.assets.length,unchangedText:true,search:'passed',saved:'passed',sessions:17,mobile:'passed',errors},null,2));
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}

