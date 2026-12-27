import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join,extname,resolve} from 'node:path';
import {chromium} from 'playwright';
import {BRAND_ICONS,BRAND_PALETTES,DEFAULT_APPEARANCE,APPEARANCE_STORAGE_KEY} from '../appearance.mjs';
const dir=resolve(process.env.COMPANION_DEMO_DIST||'companion/demo/dist');
const server=createServer(async(req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 const f=join(dir,p==='/'?'index.html':p);
 if(!f.startsWith(dir+'/')){res.writeHead(403);res.end();return}
 try {const bytes=await readFile(f);res.writeHead(200,{'Content-Type':({'html':'text/html','css':'text/css','js':'text/javascript','json':'application/json','png':'image/png'})[extname(f).slice(1)]||'application/octet-stream'});res.end(bytes)}catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const errors=[],external=[],failures=[],requests=[];
async function context(options={}){
 const c=await browser.newContext({viewport:{width:390,height:844},...options});
 await c.route('**/*',r=>{const u=r.request().url();if(!u.startsWith(url+'/')){external.push(u);return r.abort()}return r.continue()});
 const p=await c.newPage();
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('request',r=>requests.push(r.url()));
 p.on('response',r=>{if(!r.ok())failures.push(r.url())});
 return [c,p];
}
const contrast=(a,b)=>{
 function l(c){const [r,g,b]=c.trim().replace('#','').match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
 const [lo,hi]=[l(a),l(b)].sort((a,b)=>a-b);return (hi+.05)/(lo+.05)
};
async function ready(p){await p.goto(url);await p.waitForFunction(()=>document.getElementById('status').textContent==='Ready · 0 AI calls');await p.waitForFunction(()=>document.getElementById('brand-mark').complete&&document.getElementById('brand-mark').naturalWidth>0);}
async function view(p,icon,palette){
 await p.waitForFunction(({icon,palette})=>{const im=document.getElementById('brand-mark');return document.documentElement.dataset.palette===palette&&im.src.endsWith('/'+icon+'/'+palette+'/app.png')&&im.complete&&im.naturalWidth>0},{icon,palette});
 const info=await p.evaluate(async ({icon,palette})=>{
  const root=document.documentElement,style=getComputedStyle(root),css=k=>style.getPropertyValue(k).trim(),browserIcon=document.getElementById('brand-favicon');
  const [a,b]=await Promise.all([fetch(browserIcon.href),fetch('branding/'+icon+'/'+palette+'/glyph.png')]);
  const im1=await createImageBitmap(await a.blob()),im2=await createImageBitmap(await b.blob());
  return {icon:document.getElementById('appearance-icon').value,palette:document.getElementById('appearance-palette').value,favicon:browserIcon.href,theme:document.querySelector('meta[name="theme-color"]').content,swatches:document.querySelectorAll('#appearance-swatches span').length,valid:im1.width>0&&im2.width>0,scroll:root.scrollWidth,viewport:innerWidth,colors:Object.fromEntries(['--text','--panel','--panel2','--muted','--accent','--selection','--accent-ink','--blue'].map(k=>[k,css(k)]))};
 },{icon,palette});
 assert.equal(info.icon,icon);assert.equal(info.palette,palette);
 assert.ok(info.favicon.endsWith('/'+icon+'/'+palette+'/favicon.png'));assert.ok(info.valid);
 assert.equal(info.swatches,BRAND_PALETTES[palette].swatches.length);
 assert.equal(info.theme.toLowerCase(),BRAND_PALETTES[palette].swatches[0].toLowerCase());
 assert.ok(info.scroll<=info.viewport,'horizontal overflow '+JSON.stringify(info));
 const c=info.colors;for(const [a,b] of [['--text','--panel'],['--text','--panel2'],['--muted','--panel'],['--accent','--panel'],['--accent','--selection'],['--accent','--accent-ink'],['--blue','--panel2']])assert.ok(contrast(c[a],c[b])>=4.5,'contrast '+palette+' '+a+' '+b+' '+contrast(c[a],c[b]));
}
try{
 const [c,p]=await context();
 await ready(p);await p.locator('#appearance summary').click();await view(p,DEFAULT_APPEARANCE.icon,DEFAULT_APPEARANCE.palette);
 await p.evaluate(()=>localStorage.setItem('obelisk.wiki.appearance.v1','leave unchanged'));
 const before=await p.locator('#release').textContent();
 const dataRequests=requests.filter(x=>x.includes('/data/')).length;
 for(const icon of Object.keys(BRAND_ICONS)){
  await p.locator('#appearance-icon').selectOption(icon);
  for(const palette of Object.keys(BRAND_PALETTES)){
   await p.locator('#appearance-palette').selectOption(palette);
   await view(p,icon,palette);
  }
 }
 assert.equal(await p.locator('#release').textContent(),before);
 assert.equal(requests.filter(x=>x.includes('/data/')).length,dataRequests);
 assert.equal(external.length,0,'external requests during appearance changes');
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),'obelisk.wiki.appearance.v1'),'leave unchanged');
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),APPEARANCE_STORAGE_KEY),{icon:'rune',palette:'rune'});
 await p.locator('#appearance-icon').selectOption('waystone');await p.locator('#appearance-palette').selectOption('archive');
 await p.reload();await p.waitForFunction(()=>document.getElementById('status').textContent==='Ready · 0 AI calls');await view(p,'waystone','archive');
 await p.locator('#appearance summary').click();await p.locator('#appearance-reset').click();await view(p,'archive','monolith');
 await p.screenshot({path:join(dir,'appearance-mobile-default.png'),fullPage:true});
 // Real question and log; no external calls expected for this text-only response.
 await p.locator('#appearance summary').click();await p.locator('#question').fill('What can the Stone of Golorr do?');await p.locator('#send').click();
 await p.waitForFunction(()=>document.querySelectorAll('.message.bot').length===1);
 const answer=await p.locator('.message.bot .response').textContent();
 assert.match(answer,/Stone of Golorr/);
 assert.equal(await p.locator('#export').isEnabled(),true);
 const tag=await p.locator('.tag').evaluate(e=>getComputedStyle(e).color);
 await p.evaluate(()=>window.scrollTo(0,0));await p.locator('#appearance summary').click();
 await p.locator('#appearance-palette').selectOption('rune');await p.locator('#appearance-icon').selectOption('monolith');await view(p,'monolith','rune');
 assert.equal(await p.locator('.message.bot .response').textContent(),answer);
 assert.equal(await p.locator('.tag').evaluate(e=>getComputedStyle(e).color),tag);
 assert.equal(await p.locator('#export').isEnabled(),true);
 assert.match(await p.locator('.avatar').evaluate(e=>getComputedStyle(e).backgroundImage),/monolith\/rune\/glyph.png/);
 await p.locator('#appearance-reset').click();await view(p,'archive','monolith');
 assert.equal(await p.locator('.message.bot').count(),1);
 await c.close();
 // In a fresh context storage throws when accessed. Controls still work.
 const denied=await browser.newContext({viewport:{width:360,height:780}});
 await denied.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}}));
 await denied.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 const p2=await denied.newPage();p2.on('pageerror',e=>errors.push(String(e)));await ready(p2);await p2.locator('#appearance summary').click();
 await view(p2,'archive','monolith');await p2.locator('#appearance-icon').selectOption('rune');await p2.locator('#appearance-palette').selectOption('waystone');await view(p2,'rune','waystone');
 assert.match(await p2.locator('#appearance-status').textContent(),/storage is unavailable/);
 await p2.screenshot({path:join(dir,'appearance-mobile-rune-waystone.png'),fullPage:true});
 assert.equal(errors.length,0,errors.join('; '));assert.equal(failures.length,0,failures.join('; '));assert.equal(external.length,0,external.join('; '));
 console.log('PASS all 16 choices: actual browser header, glyph and favicon loading; palette token contrast; no overflow at 390px; no campaign reload or external calls.');
 console.log('PASS reload persistence, independent wiki key, reset, storage-denied at 360px.');
 console.log('PASS actual question/card/log state unchanged, semantic status colour preserved, existing bot avatar rebranded.');
 await denied.close();
}finally{await browser.close();await new Promise(r=>server.close(r))}
