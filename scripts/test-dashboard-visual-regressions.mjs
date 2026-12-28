import {chromium} from 'playwright';
import {readdir,readFile,access} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]),executablePath=process.argv[3];
const rosterPages=[],chapterPages=[],latestPages=[];
for(const n of (await readdir(root)).filter(n=>n.endsWith('.html'))){
 const html=await readFile(join(root,n),'utf8');
 if(html.includes('<div class="dash-roster">'))rosterPages.push(n);
 if(html.includes('<div class="dash-chapters">'))chapterPages.push(n);
 if(/<article class="dash-session">[\s\S]*?November 21, 2026[\s\S]*?The Feast Behind the Seal/.test(html))latestPages.push(n);
}
assert.equal(rosterPages.length,4);assert.equal(chapterPages.length,2);assert.equal(latestPages.length,3);
const browser=await chromium.launch({executablePath,headless:true});
let portraits=0,links=0,attendanceChecks=0;
try{
 for(const width of [1440,760,390,320]){
  const c=await browser.newContext({viewport:{width,height:950}});
  await c.route('http**/*',route=>route.abort());
  const tab=await c.newPage();
  for(const name of rosterPages){
   await tab.goto(pathToFileURL(join(root,name)).href,{waitUntil:'domcontentloaded'});
   const imgs=tab.locator('.dash-portrait img');
   assert.equal(await imgs.count(),4);
   for(const img of await imgs.all()){
    await img.scrollIntoViewIfNeeded();
    await img.evaluate(el=>el.decode());
    const d=await img.evaluate(el=>{
     const r=el.getBoundingClientRect(),style=getComputedStyle(el);return {fit:style.objectFit,nw:el.naturalWidth,nh:el.naturalHeight,w:r.width,h:r.height,scroll:el.parentElement.scrollWidth-el.parentElement.clientWidth};
    });
    assert.ok(d.fit==='contain'&&d.nw&&d.nh&&Math.abs(d.w/d.h-2/3)<.02&&d.scroll<3,JSON.stringify(d));
    const scale=Math.min(d.w/d.nw,d.h/d.nh);assert.ok(d.nw*scale<=d.w+.01&&d.nh*scale<=d.h+.01);
    portraits++;
   }
  }
  for(const name of latestPages){
   await tab.goto(pathToFileURL(join(root,name)).href,{waitUntil:'domcontentloaded'});
   const card=tab.locator('.dash-session').filter({hasText:'The Feast Behind the Seal'});
   assert.equal(await card.count(),1);
   assert.deepEqual(await card.locator('.dash-attendance a').allTextContents(),['Cote','Pip','Saman','Tinkler']);
   attendanceChecks++;
  }
  for(const name of chapterPages){
   await tab.goto(pathToFileURL(join(root,name)).href,{waitUntil:'domcontentloaded'});
   const groups=tab.locator('.dash-chapter .dash-extra');
   const chapter=tab.locator('.dash-chapter');
   assert.equal(await chapter.locator('.unavailable').count(),0);
   for(const group of await groups.all()){
    const anchors=await group.locator('a').evaluateAll(as=>as.map(a=>[a.getAttribute('href'),a.textContent]));
    const ids=new Set();
    for(const [href,label] of anchors){
     assert.match(href,/^n-[a-f0-9]{24}\.html$/);await access(join(root,href));
     assert.ok(!/^\[\[.*\]\]$/.test(label));const id=href+'|'+label;assert.ok(!ids.has(id));ids.add(id);links++;
    }
   }
  }
  await c.close();
 }
}finally{await browser.close();}
console.log('PASS: '+portraits+' full portrait checks; '+attendanceChecks+' roster checks; '+links+' valid, unique chapter-links checked at four widths.');
