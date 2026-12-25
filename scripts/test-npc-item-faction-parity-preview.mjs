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
 const results=[],graphs=[];
 for(const r of nav.routes.filter(r=>['npc','item','faction'].includes(r.kind))){
  assert.equal((await page.goto(url+r.slug+'.html')).status(),200,r.title);
  assert.ok(await page.locator('.wiki-infobox').isVisible(),r.title+' infobox');
  const main=page.locator('.reader-content');
  assert.ok(await main.isVisible());
  const headers=await main.locator('h2').allTextContents();
  assert.doesNotMatch(headers.join('|'),/Stored note fields|Campaign Core activity \(preview\)/i,r.title);
  assert.doesNotMatch(await main.innerText(),/Record type:|Renderer pending|Needs refinement|Page needs refinement/i,r.title);
  assert.ok(headers.some(x=>/summary|overview|identity/i.test(x)),r.title+' overview');
  if(r.kind==='npc'){
   assert.ok(headers.some(x=>/timeline/i.test(x)),r.title+' timeline');
   assert.ok(headers.some(x=>/relationship/i.test(x)),r.title+' relationship');
   const graph=main.locator('.wiki-relationship-graph');
   if(await graph.count()){
    await graph.locator('.rel-web-summary').filter({hasText:/entities|No visible graph/}).waitFor({timeout:8000});
    assert.equal(await graph.getByLabel('Hops',{exact:true}).inputValue(),'1',r.title+' native one-hop default');
    const list=main.locator('.npc-native-relationships.rel-web-list');
    await graph.getByRole('button',{name:'List',exact:true}).click();
    assert.ok(await list.isVisible(),r.title+' list alternative');
    await graph.getByRole('button',{name:'Graph',exact:true}).click();
    assert.ok(await graph.locator('[data-graph-view]').isVisible());
    graphs.push(r.title);
   }
  }else if(r.kind==='item'){
   assert.ok(headers.some(x=>/current state/i.test(x)),r.title+' state');
   assert.ok(headers.some(x=>/activity|timeline/i.test(x)),r.title+' activity');
  }else {
   assert.ok(headers.some(x=>/activity/i.test(x)),r.title+' activity');
   assert.ok(headers.some(x=>/membership|affiliation/i.test(x)),r.title+' membership');
  }
  results.push({title:r.title,kind:r.kind,headers,rows:await main.locator('tbody tr').count(),disclosures:await main.locator('details').count()});
  if(shots&&(/Laeral Silverhand|Stone of Golorr|Doom Raiders|Harpers|Jarlaxle/i.test(r.title))){
   await page.screenshot({path:path.join(shots,r.slug+'.png')});
   await page.setViewportSize({width:412,height:915});await page.reload();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),r.title+' mobile overflow');await page.screenshot({path:path.join(shots,r.slug+'-mobile.png')});await page.setViewportSize({width:1440,height:1020});
  }
 }
 for(const r of nav.routes.filter(r=>r.kind==='player')){
  await page.goto(url+r.slug+'.html');await page.locator('#pc-tab-relationships').click();
  const g=page.locator('#pc-panel-relationships .wiki-relationship-graph');assert.equal(await g.getByLabel('Hops',{exact:true}).inputValue(),'2',r.title+' PC graph default unchanged');
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({npcs:results.filter(r=>r.kind==='npc').length,items:results.filter(r=>r.kind==='item').length,factions:results.filter(r=>r.kind==='faction').length,graphCount:graphs.length,graphs,results,errors},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
