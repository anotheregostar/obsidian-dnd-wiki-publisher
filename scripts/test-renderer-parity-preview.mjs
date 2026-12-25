
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {servePreview} from './serve-preview.mjs';
const root=path.resolve(process.argv[2]),shots=process.argv[3]?path.resolve(process.argv[3]):null;
const nav=JSON.parse((await fs.readFile(path.join(root,'navigation-index.js'),'utf8')).split('=',2)[1].trim().replace(/;$/,''));
const {server,url}=await servePreview(root,0);
if(shots)await fs.mkdir(shots,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}:{})});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1020}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const profiles=[],locations=[];
 for(const r of nav.routes.filter(r=>r.kind==='player')){
  assert.equal((await page.goto(url+r.slug+'.html')).status(),200);
  await page.locator('#pc-tab-timeline').click();
  const panel=page.locator('#pc-panel-timeline');assert.ok(await panel.isVisible());
  const n=await panel.locator('.pc-timeline-scene').count();
  assert.equal(await panel.locator('details.session-entry').count(),n,r.title+' standalone supplementary cards');
  assert.doesNotMatch(await panel.innerText(),/Record type:|Related session activity/);
  const dates=await panel.locator('.pc-session-group > summary').evaluateAll(ns=>ns.map(n=>n.textContent.match(/\d{4}-\d{2}-\d{2}/)?.[0]));
  assert.deepEqual(dates,[...dates].sort().reverse());
  const names=await panel.locator('.pc-timeline-scene .session-entry-title').allTextContents();
  if(r.title==='Cote'||r.title==='Saman Mirza'){
   const first=panel.locator('.pc-timeline-scene').first();if(await first.count())await first.locator('summary').first().click();
   if(shots){await panel.evaluate(e=>e.scrollIntoView({block:'start'}));await page.screenshot({path:path.join(shots,r.title.split(' ')[0]+'-timeline.png')});}
  }
  profiles.push({title:r.title,scenes:n,sessions:dates.length});
  await page.locator('#pc-tab-journals').click();assert.ok((await page.locator('#pc-panel-journals .entity-section > .session-entry-list > details.session-entry').count())<=5);
  await page.locator('#pc-tab-relationships').click();assert.ok(await page.getByText('Relationship web',{exact:true}).isVisible());
 }
 for(const r of nav.routes.filter(r=>r.kind==='location')){
  assert.equal((await page.goto(url+r.slug+'.html')).status(),200);
  const main=page.locator('main');assert.ok(await page.locator('.wiki-infobox').isVisible());
  assert.equal(await page.getByRole('heading',{name:'Player Discoveries',exact:true}).count(),1,r.title);
  assert.doesNotMatch(await main.innerText(),/Record type:|Related session activity|sensory_details|points_of_interest|known_history|rumors_legends/);
  const encounters=await page.locator('.location-encounter').count();
  locations.push({title:r.title,encounters});
  if(r.title==='Seven Masks Theatre'){
   const image=page.locator('.native-info-art img').first();assert.ok(await image.count());await image.evaluate(img=>img.decode());
   const h=page.getByRole('heading',{name:'Player Discoveries',exact:true});const discoveries=await h.locator('..').locator('li').count();assert.equal(discoveries,3);
   if(shots){await page.screenshot({path:path.join(shots,'Seven-Masks-Theatre.png')});await page.getByRole('heading',{name:'Events & Interactions',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(shots,'Seven-Masks-history.png')});}
   await page.setViewportSize({width:412,height:915});await page.reload();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(shots)await page.screenshot({path:path.join(shots,'Seven-Masks-mobile.png')});await page.setViewportSize({width:1440,height:1020});
  }
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({profiles,locations,sceneCount:profiles.reduce((n,p)=>n+p.scenes,0),encounterCount:locations.reduce((n,p)=>n+p.encounters,0),errors},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
