import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {servePreview} from './serve-preview.mjs';
const root=path.resolve(process.argv[2]),shots=process.argv[3]?path.resolve(process.argv[3]):null;
const nav=JSON.parse((await fs.readFile(path.join(root,'navigation-index.js'),'utf8')).replace(/^[^=]+=/,'').trim().replace(/;$/,''));
const {server,url}=await servePreview(root,0);
if(shots)await fs.mkdir(shots,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}:{})});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1020}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const results=[];
 for(const r of nav.routes.filter(r=>['event','quest'].includes(r.kind))){
  assert.equal((await page.goto(url+r.slug+'.html')).status(),200,r.title);
  assert.ok(await page.locator('.wiki-infobox').isVisible(),r.title+' infobox');
  const main=page.locator('.reader-content');
  assert.ok(await main.isVisible());
  const headers=await main.locator('h2').allTextContents();
  assert.doesNotMatch(headers.join('|'),/Stored note fields|Campaign Core activity \(preview\)/i,r.title);
  assert.doesNotMatch(await main.innerText(),/Record type:|Renderer pending|Needs refinement|Page needs refinement/i,r.title);
  assert.ok(headers.some(x=>/summary|overview/i.test(x)),r.title+' summary');
  assert.ok(headers.some(x=>/involvement|participation/i.test(x)),r.title+' participants');
  assert.ok(headers.some(x=>r.kind==='quest'?/progress|objectiv|activity/i.test(x):/timeline|scene/i.test(x)),r.title+' timeline/activity');
  results.push({title:r.title,kind:r.kind,headers,rows:await main.locator('tbody tr').count(),disclosures:await main.locator('details').count()});
  if(shots&&(/Free Lif from Trollskull Manor Disturbance|Clear Neverember|Meeting at Seven Masks|Pip Investigates|Sealing of Trollskull Manor/i.test(r.title))){
   await page.screenshot({path:path.join(shots,r.slug+'.png')});
   await page.setViewportSize({width:412,height:915});await page.reload();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),r.title+' mobile overflow');await page.screenshot({path:path.join(shots,r.slug+'-mobile.png')});await page.setViewportSize({width:1440,height:1020});
  }
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({events:results.filter(r=>r.kind==='event').length,quests:results.filter(r=>r.kind==='quest').length,results,errors},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
