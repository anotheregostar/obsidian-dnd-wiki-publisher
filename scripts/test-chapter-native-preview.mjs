import {chromium} from 'playwright';
import {readFile,access} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
if(process.argv.length<4)throw Error('Usage: node scripts/test-chapter-native-preview.mjs <preview-dir> <published-site-dir> [chromium-executable]');
const root=resolve(process.argv[2]),host=resolve(process.argv[3]);
const stats=JSON.parse(await readFile(join(root,'chapter-stats.json'),'utf8'));
const browser=await chromium.launch({executablePath:process.argv[4]||undefined,headless:true});
let count=0,disclosures=0,links=0;
try{
 for(const width of [1080,760,390,320]){
  const context=await browser.newContext({viewport:{width,height:1000},deviceScaleFactor:1});
  await context.route('http**/*',route=>route.abort());
  const page=await context.newPage();
  for(const n of stats){
   await page.goto(pathToFileURL(join(root,n.slug+'.html')).href,{waitUntil:'domcontentloaded'});
   const sections=page.locator('.chapter-native-section');
   assert.equal(await sections.count(),8);
   assert.deepEqual(await sections.locator(':scope > h2').allTextContents(),['Chapter Overview','Sessions & Progression','Major Events','Quest Developments','Discoveries & Important Items','Key Characters & Factions','Locations Visited','Chapter End State']);
   const overflow=await page.locator('.chapter-native').evaluate(el=>({content:el.scrollWidth-el.clientWidth,doc:el.ownerDocument.documentElement.scrollWidth-el.ownerDocument.documentElement.clientWidth}));
   assert.ok(overflow.content<=2&&overflow.doc<=2,n.title+' @'+width+' '+JSON.stringify(overflow));
   assert.ok(await page.locator('.chapter-native-disclosure[open]').count()===0);
   const d=page.locator('.chapter-native-disclosure');
   if(await d.count()){await d.first().locator(':scope > summary .chapter-native-chevron').click();assert.ok(await d.first().getAttribute('open')!==null);await d.first().locator(':scope > summary .chapter-native-chevron').click();disclosures++;}
   const hrefs=await page.locator('.chapter-native a[href]').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
   for(const href of hrefs){if(/^n-[0-9a-f]{24}\.html$/.test(href)){await access(join(host,href));links++;}}
   if(width===760&&n.title==='Trollskull Mystery'){
    await page.locator('.chapter-native').screenshot({path:join(root,'Trollskull-Mystery-chapter-preview.png')});
   }
   if(width===390&&n.title==='Trollskull Mystery'){
    await page.locator('.chapter-native-section').nth(2).screenshot({path:join(root,'Trollskull-Mystery-mobile-events-preview.png')});
   }
   count++;
  }
  await context.close();
 }
}finally{await browser.close();}
console.log('PASS '+count+' chapter layout/viewport checks, '+disclosures+' interactive disclosure checks, '+links+' existing public link checks.');
