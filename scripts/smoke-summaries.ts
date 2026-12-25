import { summaryKind } from '../src/core/summaries.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { stringify } from 'yaml';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { build } from '../src/core/build.js';
import { FileVault } from '../src/adapters/filesystem.js';
import { buildQuartz } from '../src/adapters/quartz.js';
import { hash } from '../src/core/assets.js';
import { parseNote } from '../src/core/parse.js';
import { project } from '../src/core/visibility.js';
import { npcTimeline } from '../src/core/timeline.js';
import { bodyContracts } from '../src/core/templates.js';
const vaultRoot=process.argv[2],scope=process.argv.slice(3);
if(!vaultRoot||scope.length<8)throw Error('Supply vault, two NPCs, two quests and four session/long summaries');
const observed=new Map<string,string>();
class Observed extends FileVault {override async read(p:string){const bytes=await super.read(p);observed.set(p,hash(bytes));return bytes;}}
const vault=new Observed(vaultRoot);
const options={audience:'dm' as const,notes:scope,assetRoots:['z-Assets']};
const dm=await build(vault,options);
assert.deepEqual(dm.files,(await build(vault,options)).files);
const projected=await Promise.all(scope.map(async p=>project(parseNote(p,Buffer.from(await vault.read(p)).toString()),'dm',[])!));
let realTimelineRows=0;
for(const npc of projected.filter(n=>n.data.type==='npc')){
 const rows=npcTimeline(npc,projected);assert.ok(rows.length>0);realTimelineRows+=rows.length;
 const html=dm.renderedPages.find(p=>p.slug===npc.slug)!.html;
 assert.match(html,/Timeline Summary/);
 for(const row of rows)assert.ok(html.includes(row.formattedDate)&&html.includes(row.page.slug+'.html'));
}
assert.equal(projected.filter(n=>n.data.type==='quest').length,2);
await fs.mkdir('.local/summary-smoke',{recursive:true});
const root=await fs.mkdtemp(path.resolve('.local/summary-smoke/run-'));
const realOut=path.join(root,'dm');
const real=await buildQuartz(vaultRoot,realOut,options);
const unclassified=await buildQuartz(vaultRoot,path.join(root,'players'),{...options,audience:'players'});
assert.equal(unclassified.pages,0);

// Only fabricated data and private local template copies enter the local fixture.
const fixture=path.join(root,'fixture');
await fs.mkdir(path.join(fixture,'1-Campaigns/Test'),{recursive:true});
await fs.mkdir(path.join(fixture,'Templates'));
await fs.mkdir(path.join(fixture,'z-Assets'));
for(const contract of [bodyContracts.npc,bodyContracts.quest]){
 const p=(await vault.list()).find(p=>p.endsWith('/'+contract.body+'.md'))!;
 await fs.writeFile(path.join(fixture,'Templates',contract.body+'.md'),await vault.read(p));
}
const png=await sharp({create:{width:32,height:32,channels:3,background:'blue'}}).png().toBuffer();
await fs.writeFile(path.join(fixture,'z-Assets/IMAGE_SENTINEL.png'),png);
await fs.writeFile(path.join(fixture,'z-Assets/DENIED_SENTINEL.png'),png);
const embed=(body:string)=>'\x60\x60\x60meta-bind-embed\n[['+body+']]\n\x60\x60\x60';
const policy=(title:string,slug:string,fields:string[],extra:Record<string,unknown>={})=>({visibility:'players',player:{title,slug,fields,...extra}});
const entries:Record<string,{data:Record<string,unknown>;body:string}>={
 'NPC_SENTINEL':{data:{type:'npc',template:'npctemplate',name:'NPC_SENTINEL',campaign:'Test',summary:'Public archivist',wiki:policy('Archivist','archivist',['campaign','summary'])},body:embed('NPC Body')},
 'QUEST_SENTINEL':{data:{type:'quest',template:'questtemplate',name:'QUEST_SENTINEL',aliases:['ALIAS_SENTINEL'],campaign:'Test',
 summary_prose:['Approved festival [[NPC_SENTINEL|LABEL_SENTINEL]]'],objectives:['- [ ] Deliver','- [x] Collect'],rewards_promised:['Public reward'],rewards_received:['Private REWARD_SENTINEL'],session_date:'2026-01-02',chapter:['[[Chapter]]','[[Chapter]]'],related_sessions:['[[SOURCE_SENTINEL]]','[[Session]]'],
 timeline:['2026-01-02: Opened the public archive'],
 related_npcs:['[[NPC_SENTINEL]]','[[ACTOR_SENTINEL]]'],source:['[[SOURCE_SENTINEL]]'],
 npc_activity:{'2026-01-02':{'  [[NPC_SENTINEL|LABEL_SENTINEL]]  ':'Read the public charter','[[ACTOR_SENTINEL]]':'ACTIVITY_SENTINEL'}},
 consequences:'CONSEQUENCE_SENTINEL',hooks_and_threads:'HOOK_SENTINEL',
 primary_image:'[[IMAGE_SENTINEL.png]]',alternate_images:[{image:'[[DENIED_SENTINEL.png]]',label:'CAPTION_SENTINEL',description:'DESCRIPTION_SENTINEL'}],
 wiki:{...policy('Festival','festival',['related_sessions','summary_prose','objectives','rewards_promised','campaign','chapter','session_date','timeline','related_npcs','npc_activity','source','primary_image','alternate_images','consequences'],{assets:[{path:'z-Assets/IMAGE_SENTINEL.png',sha256:hash(png)}]}),hidden_fields:['consequences']}},
 body:'%% COMMENT_SENTINEL %%\n'+embed('Quest Body')},
 'ACTOR_SENTINEL':{data:{wiki:{visibility:'dm'}},body:'ACTOR_BODY_SENTINEL'},
 'SOURCE_SENTINEL':{data:{wiki:{visibility:'hidden'}},body:'SOURCE_BODY_SENTINEL'},
 'Session':{data:{type:'sessionsummary',campaign:'Test',session_date:'2026-01-02',chapter:['[[Chapter]]','[[Chapter]]'],related_sessions:['[[SOURCE_SENTINEL]]','[[Session]]'],wiki:policy('Session','session',['campaign','session_date','chapter'],{body:true})},body:'# Session Overview\n\nDate: \x60=this.session_date\x60\n\n## Narrative\nApproved session'},
 'Long':{data:{type:'longsummary',campaign:'Test',session_date:'2026-01-02',wiki:policy('Chronicle','chronicle',['campaign','session_date'],{body:true})},body:'## Longform Narrative Summary\n\nApproved chronicle\n\n## Related Summaries\n[[Session]]'},
 'Chapter':{data:{wiki:policy('Chapter','chapter',[],{body:true})},body:'Approved chapter'},
};
const notes=Object.keys(entries).map(n=>'1-Campaigns/Test/'+n+'.md');
for(const [name,{data,body}] of Object.entries(entries))await fs.writeFile(path.join(fixture,'1-Campaigns/Test/'+name+'.md'),'---\n'+stringify(data)+'---\n'+body);
const publicOut=path.join(root,'synthetic-players');
const pub=await buildQuartz(fixture,publicOut,{audience:'players',notes});
const repeatOut=path.join(root,'synthetic-repeat');
await buildQuartz(fixture,repeatOut,{audience:'players',notes});
async function snapshot(root:string){const v=new FileVault(root);return new Map(await Promise.all((await v.list()).map(async p=>[p,await v.read(p)] as const)));}
const publicFiles=await snapshot(publicOut);
assert.deepEqual(publicFiles,await snapshot(repeatOut));
for(const [p,b] of publicFiles)assert.doesNotMatch(p+Buffer.from(b).toString(),/SENTINEL/);
for(const [p,b] of await snapshot(path.join(pub.run,'content')))assert.doesNotMatch(p+Buffer.from(b).toString(),/SENTINEL/);
const cache=path.join(pub.run,'engine/quartz/.quartz-cache');
for(const p of await fs.readdir(cache))assert.doesNotMatch(await fs.readFile(path.join(cache,p),'utf8'),/SENTINEL/);
const idx=JSON.parse(Buffer.from(publicFiles.get('static/contentIndex.json')!).toString());
assert.ok(idx.archivist.links.includes('festival'));
assert.ok(idx.festival.links.includes('archivist')&&idx.festival.links.includes('chronicle')&&idx.festival.links.includes('chapter'));
assert.match(idx.archivist.content,/Read the public charter/);
assert.match(idx.festival.content,/Opened the public archive/);
for(const [p,h] of observed)assert.equal(hash(await new FileVault(vaultRoot).read(p)),h);
const routes=new Map<string,Uint8Array>();
for(const [p,b] of publicFiles)routes.set('safe/'+p,b);
for(const [p,b] of await snapshot(realOut))routes.set('real/'+p,b);
const server=createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url??'/','http://localhost').pathname).slice(1);
 const p=routes.has(name)?name:name+'.html',bytes=routes.get(p);
 if(!bytes){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.png':'image/png'} as Record<string,string>)[path.extname(p)]??'application/octet-stream');res.end(bytes);
});
await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
const port=(server.address() as {port:number}).port;
const browser=await chromium.launch({channel:process.env.PUBLISHER_BROWSER_CHANNEL??(process.platform==='win32'?'msedge':undefined)});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',r=>{if(new URL(r.request().url()).hostname!=='127.0.0.1'){errors.push('EXTERNAL_REQUEST');return r.abort();}return r.continue();});
 await page.goto('http://127.0.0.1:'+port+'/safe/festival');
 assert.equal(await page.locator('article table').count(),3);
 assert.match(await page.locator('article').innerText(),/☐ Deliver/);
 assert.match(await page.locator('article').innerText(),/☑ Collect/);
 assert.match(await page.locator('article').innerText(),/Public reward/);
 assert.equal(await page.locator('article').getByRole('link',{name:'January 2, 2026',exact:true}).count(),2);
 assert.match(await page.locator('article').innerText(),/Read the public charter/);
 assert.doesNotMatch(await page.locator('article').innerText(),/SENTINEL/);
 await page.locator('article').getByRole('link',{name:'January 2, 2026',exact:true}).first().click();
 await page.waitForURL('**/safe/chronicle');
 await page.goto('http://127.0.0.1:'+port+'/safe/archivist');
 assert.match(await page.locator('article').innerText(),/Read the public charter/);
 await page.locator('article').getByRole('link',{name:'Festival',exact:true}).click();
 await page.waitForURL('**/safe/festival');
 for(const [i,route] of ['safe/festival',...projected.filter(n=>n.data.type==='quest').map(n=>'real/'+n.slug)].entries()){
  await page.goto('http://127.0.0.1:'+port+'/'+route);
  await page.locator('.carousel-controls:not([hidden])').first().waitFor();
  await page.locator('article img').evaluateAll(async imgs=>{await Promise.all(imgs.map(img=>{(img as HTMLImageElement).loading='eager';return (img as HTMLImageElement).decode();}));});
  assert.ok(await page.locator('.infobox .table-container').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)));
  await page.screenshot({path:path.join(root,'quest-'+i+'-desktop.png')});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.screenshot({path:path.join(root,'quest-'+i+'-mobile.png')});
  await page.setViewportSize({width:1440,height:1000});
 }
  for(const summary of projected.filter(n=>summaryKind(n))){
  await page.goto('http://127.0.0.1:'+port+'/real/'+summary.slug);
  assert.ok(await page.locator('article h1,article h2').count()>=2);
  assert.doesNotMatch(await page.title(),/\[\[/);
  await page.screenshot({path:path.join(root,summary.slug+'-desktop.png')});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.screenshot({path:path.join(root,summary.slug+'-mobile.png')});
  await page.setViewportSize({width:1440,height:1000});
 }
 for(const npc of projected.filter(n=>n.data.type==='npc')){
  const row=npcTimeline(npc,projected).find(r=>r.dateTarget)!;
  assert.ok(row.dateTarget&&summaryKind(row.dateTarget)==='longsummary');
  await page.goto('http://127.0.0.1:'+port+'/real/'+npc.slug);
  await page.locator('article').getByRole('link',{name:row.formattedDate,exact:true}).first().click();
  await page.waitForURL('**/real/'+row.dateTarget.slug);
  assert.match(await page.locator('article').innerText(),/Longform Narrative Summary/);
 }
 const longs=projected.filter(n=>summaryKind(n)==='longsummary');
 for(const long of longs){
  const session=projected.find(n=>summaryKind(n)==='sessionsummary'&&n.data.campaign===long.data.campaign)!;
  await page.goto('http://127.0.0.1:'+port+'/real/'+long.slug);
  await page.locator('article').getByRole('link',{name:session.title,exact:true}).first().click();
  await page.waitForURL('**/real/'+session.slug);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));}
await fs.writeFile('.local/latest-summary-smoke.json',JSON.stringify({root,dm:realOut,player:publicOut,sourceFiles:observed.size,realTimelineRows}));
console.log(JSON.stringify({dmPages:real.pages,dmFiles:real.files,realTimelineRows,realPlayerPages:unclassified.pages,sourceFilesUnchanged:observed.size,syntheticPlayerPages:pub.pages,deterministic:true,artifactScans:'passed',browser:'passed'}));






