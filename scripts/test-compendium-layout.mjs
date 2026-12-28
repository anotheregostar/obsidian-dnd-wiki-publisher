import { chromium } from 'playwright';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const folder = resolve(process.argv[2] || '');
const executablePath = process.argv[3] || undefined;
const pages = [];
for (const name of (await readdir(folder)).filter(n => /^n-.*\.html$/.test(n))) {
  const html = await readFile(join(folder, name), 'utf8');
  if (html.includes('native-layout-d native-bar-left')) pages.push(name);
}
assert.ok(pages.length > 0, 'No Compendium pages found');
const browser = await chromium.launch({executablePath, headless:true});
let count = 0, stacked = 0, split = 0, noart = 0;
try {
  for (const width of [1440, 760, 390, 320]) {
    const context = await browser.newContext({viewport:{width,height:1000}});
    // Verify the local built site only. Do not load any remote assets.
    await context.route('http**/*', route => route.abort());
    const tab = await context.newPage();
    for (const name of pages) {
      await tab.goto(pathToFileURL(join(folder,name)).href,{waitUntil:'domcontentloaded'});
      const card=tab.locator('.wiki-infobox.native-layout-d');
      const result=await card.evaluate(el=>{
        const content=el.querySelector('.native-info-content'), art=el.querySelector('.native-info-art'), header=el.querySelector('.native-info-header'), facts=el.querySelector('.native-info-facts');
        const rect=n=>n.getBoundingClientRect(), c=rect(content), a=art&&rect(art), h=rect(header);
        const full=n=>Math.abs(rect(n).width-c.width)<3;
        const details=content.querySelector('[data-ci-panel="details"]'), tabs=content.querySelector('.native-info-tabs');
        const noImage=el.classList.contains('native-no-image');
        return {noImage, narrow:c.width<=340, width:c.width,
          details:full(details),tabs:full(tabs),
          factsHidden:!facts||getComputedStyle(facts).display==='none',
          headerFull:full(header), artFull:!art||full(art),
          side:!a|| (a.right<=h.left+1&&Math.abs(a.top-h.top)<3),
          stack:!a|| (a.top>=h.bottom-1),
          overflow:el.scrollWidth-el.clientWidth,
          tabsBelow:rect(tabs).top>=Math.max(h.bottom,a?.bottom||0)-2};
      });
      const msg=name+' @'+width+' '+JSON.stringify(result);
      assert.ok(result.details&&result.tabs&&result.factsHidden&&result.tabsBelow&&result.overflow<3,msg);
      if(result.noImage){assert.ok(result.headerFull,msg);noart++;}
      else if(result.narrow){assert.ok(result.headerFull&&result.artFull&&result.stack,msg);stacked++;}
      else {assert.ok(result.side,msg);split++;}
      await card.locator('button[data-ci-tab="related"]').click();
      assert.equal(await card.locator('[data-ci-panel="related"]').isVisible(),true,msg);
      assert.equal(await card.locator('[data-ci-panel="details"]').isVisible(),false,msg);
      assert.ok(await card.locator('[data-ci-panel="related"]').evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.parentElement.getBoundingClientRect().width)<3),msg);
      await card.locator('button[data-ci-tab="details"]').click();
      assert.equal(await card.locator('[data-ci-panel="details"]').isVisible(),true,msg);
      count++;
    }
    await context.close();
  }
} finally {await browser.close();}
assert.ok(stacked&&split&&noart,'Test did not cover all three layout modes');
console.log('PASS: '+count+' real Compendium page/viewport combinations; '+split+' split, '+stacked+' stacked, '+noart+' no-art; details/related tabs, geometry and overflow verified.');
