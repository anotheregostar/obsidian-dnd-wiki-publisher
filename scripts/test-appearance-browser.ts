import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';
import {stringify} from 'yaml';
import {build} from '../src/core/build.js';
import {appearanceChoices,appearanceDefault,appearancePalettes} from '../src/ui/appearance.js';
const notes:Record<string,string>={};
const add=(campaign:string,pathName:string,properties:Record<string,unknown>,body='')=>{notes['1-Campaigns/'+campaign+'/'+pathName]='---\n'+stringify({campaign,...properties})+'---\n'+body;};
for(const c of ['Waterdeep','Candlekeep']){
 add(c,'4 - Quests/Find the stars.md',{type:'quest'},'A sample quest.\n\n> [!plain-green] Success\n> Preserve this semantic colour.\n\n> [!plain-yellow] Rumours\n> Uncertain details.');
 add(c,'1 - Session Summaries/2026-10-01/'+c+' 2026-10-01 Session Summary.md',{type:'sessionsummary',session_date:'2026-10-01'},'A session recap.\n\n## Highlights');
 add(c,'4 - Quests/Hidden.md',{type:'quest',wiki:{visibility:'hidden'}},'APPEARANCE_PRIVATE_SENTINEL');
}
const vault={list:async()=>Object.keys(notes),read:async(p:string)=>Buffer.from(notes[p])};
const result=await build(vault,{audience:'dm',campaigns:['Waterdeep','Candlekeep'],notes:[],campaignPreview:true});
for(const [name,b] of result.files)if(name.endsWith('.html')||name.endsWith('.js'))assert.doesNotMatch(Buffer.from(b).toString(),/APPEARANCE_PRIVATE_SENTINEL/);
const root='.local/appearance-browser-preview';
if(process.argv.includes('--build-only')){
 await fs.mkdir(root,{recursive:true});
 for(const [name,b] of result.files){const dest=path.join(root,name);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,b);}
 console.log('Synthetic appearance preview: '+path.resolve(root));
 process.exit(0);
}
const types:Record<string,string>={'.png':'image/png','.js':'text/javascript','.css':'text/css','.html':'text/html'};
const prefix='/obelisk/';
const server=http.createServer((req,res)=>{
 const key=req.url?.startsWith(prefix)?req.url.slice(prefix.length)||'index.html':'';
 const b=result.files.get(key);
 if(!b){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',types[path.extname(key)]);res.end(b);
});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
const address=server.address();assert.ok(address&&typeof address==='object');
const base='http://127.0.0.1:'+address.port+prefix;
const errors:string[]=[];let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PUBLISHER_BROWSER_EXECUTABLE||undefined});
 const page=await browser.newPage({viewport:{width:1350,height:900}});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('Content Security Policy'))errors.push(msg.text());});
 const external:string[]=[];page.on('request',req=>{if(!req.url().startsWith(base))external.push(req.url());});
 const failed:string[]=[];page.on('response',response=>{if(response.status()>=400)failed.push(response.url());});
 await page.goto(base);
 const details=page.locator('[data-wiki-appearance]');
 await details.locator('summary').click();
 const icon=details.locator('select[data-wiki-icon]'),palette=details.locator('select[data-wiki-palette]');
 const check=async(i:string,p:string)=>{
  assert.equal(await icon.inputValue(),i);assert.equal(await palette.inputValue(),p);
  assert.equal(await page.locator('[data-wiki-favicon]').getAttribute('href'),'branding/'+i+'/'+p+'/favicon.png');
  assert.equal(await page.locator('[data-wiki-brand-icon]').getAttribute('src'),'branding/'+i+'/'+p+'/glyph.png');
  assert.equal(await page.locator('[data-wiki-appearance-preview]').getAttribute('src'),'branding/'+i+'/'+p+'/app.png');
  await page.locator('[data-wiki-brand-icon]').evaluate((img:HTMLImageElement)=>img.decode());
  await page.locator('[data-wiki-appearance-preview]').evaluate((img:HTMLImageElement)=>img.decode());
  const fav=await page.request.get(base+'branding/'+i+'/'+p+'/favicon.png');assert.ok(fav.ok()&&fav.headers()['content-type']==='image/png');
  assert.equal(await page.locator('html').getAttribute('data-wiki-icon'),i);assert.equal(await page.locator('html').getAttribute('data-wiki-palette'),p);
  assert.equal(await page.locator('html').evaluate(e=>getComputedStyle(e).getPropertyValue('--wiki-bg').trim()),appearancePalettes[p as keyof typeof appearancePalettes].bg);
 };
 await check(appearanceDefault.icon,appearanceDefault.palette);
 for(const i of appearanceChoices)for(const p of appearanceChoices){await icon.selectOption(i);await palette.selectOption(p);await check(i,p);}
 await icon.selectOption('rune');await palette.selectOption('waystone');
 await details.getByRole('button',{name:'Done'}).click();assert.equal(await details.evaluate((e:HTMLDetailsElement)=>e.open),false);
 await page.getByRole('link',{name:'Search',exact:true}).click();
 await details.locator('summary').click();await check('rune','waystone');
 await page.reload();await details.locator('summary').click();await check('rune','waystone');
 // A real rendered entity page retains the private DM semantic badge colour after switch.
 const chosen=result.renderedPages.find(p=>p.title==='Find the stars')!;
 await page.goto(base+chosen.slug+'.html');await details.locator('summary').click();await check('rune','waystone');
 const call=page.locator('.reader-preview-badge').first();
 const semantic=await call.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,fg:getComputedStyle(e).color}));
 await palette.selectOption('archive');
 assert.deepEqual(await call.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,fg:getComputedStyle(e).color})),semantic);
 for(const width of [1024,760,390,320]){
  await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),String(width)+' overflow');
  const b=await details.locator('.wiki-appearance-panel').boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width+1,'panel within '+width);
 }
 await details.getByRole('button',{name:'Reset defaults'}).click();await check('archive','monolith');
 await page.keyboard.press('Escape');assert.equal(await details.evaluate((e:HTMLDetailsElement)=>e.open),false);
 assert.equal(await page.evaluate(()=>localStorage.getItem('obelisk.wiki.appearance.v1')),null);
 const denied=await browser.newContext();
 await denied.addInitScript(()=>Object.defineProperty(window,'localStorage',{get:()=>{throw new DOMException('denied','SecurityError');}}));
 const dp=await denied.newPage();await dp.goto(base);await dp.locator('[data-wiki-appearance] summary').click();await dp.locator('select[data-wiki-icon]').selectOption('monolith');await dp.locator('select[data-wiki-palette]').selectOption('rune');assert.equal(await dp.locator('html').getAttribute('data-wiki-palette'),'rune');assert.ok(await dp.locator('[data-wiki-appearance-storage]').isVisible());
 await dp.reload();assert.equal(await dp.locator('html').getAttribute('data-wiki-palette'),'monolith');await denied.close();
 const nojs=await browser.newContext({javaScriptEnabled:false});const fallback=await nojs.newPage();await fallback.goto(base);assert.ok(!(await fallback.locator('[data-wiki-appearance]').isVisible()));assert.ok(await fallback.locator('[data-wiki-brand-icon]').isVisible());await nojs.close();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(failed,[]);
 console.log('Appearance browser checks passed: all 16 artwork/favicon combinations, independent settings, reload & cross-page persistence, reset & Escape, semantic colours, desktop/mobile width, denied storage, no-JS fallback, relative nested hosting, CSP and zero external requests.');
}finally{await browser?.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
