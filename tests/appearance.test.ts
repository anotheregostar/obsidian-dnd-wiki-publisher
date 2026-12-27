import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {stringify} from 'yaml';
import sharp from 'sharp';
import {build} from '../src/core/build.js';
import {appearanceChoices,appearanceDefault,appearancePalettes,appearanceScript} from '../src/ui/appearance.js';
const note='1-Campaigns/Test/4 - Quests/Approved.md';
const hidden='1-Campaigns/Test/4 - Quests/Hidden.md';
const source=(wiki:Record<string,unknown>,body:string)=>'---\n'+stringify({campaign:'Test',type:'quest',wiki})+'---\n'+body;
const map:Record<string,string>={[note]:source({visibility:'players',player:{title:'Approved quest',slug:'approved-quest',fields:[],body:true}},'Visible quest.'),[hidden]:source({visibility:'hidden'},'DO_NOT_PUBLISH_SENTINEL')};
const vault={list:async()=>Object.keys(map),read:async(p:string)=>Buffer.from(map[p])};
const markup=(files:Map<string,Uint8Array>,name:string)=>Buffer.from(files.get(name)!).toString();
test('Obelisk appearance defaults and all 48 exact static files; only reader pages receive appearance controls',async()=>{
 assert.deepEqual(appearanceDefault,{icon:'archive',palette:'monolith'});
 const result=await build(vault,{audience:'dm',campaigns:['Test'],notes:[],campaignPreview:true});
 const expected=appearanceChoices.flatMap(icon=>appearanceChoices.flatMap(palette=>['app','glyph','favicon'].map(name=>'branding/'+icon+'/'+palette+'/'+name+'.png'))).sort();
 assert.deepEqual([...result.files.keys()].filter(k=>k.startsWith('branding/')).sort(),expected);
 for(const k of expected){
  const m=await sharp(result.files.get(k)!).metadata();
  assert.equal(m.format,'png');assert.ok(m.width&&m.height&&m.width>=16&&m.height>=16);assert.equal(m.width,m.height,k);
 }
 for(const [name,b] of result.files)if(name.endsWith('.html')){
  const html=Buffer.from(b).toString();
  assert.match(html,/href="branding\/archive\/monolith\/favicon\.png"/);
  assert.match(html,/src="branding\/archive\/monolith\/glyph\.png"/);
  assert.match(html,/src="branding\/archive\/monolith\/app\.png"/);
  assert.match(html,/src="wiki-appearance\.js"/);
  assert.match(html,/data-wiki-appearance hidden/);
  assert.match(html,/data-wiki-icon>[\s\S]*?<option value="archive" selected>/);
  assert.match(html,/data-wiki-palette>[\s\S]*?<option value="monolith" selected>/);
  assert.doesNotMatch(html,/DO_NOT_PUBLISH_SENTINEL|style="|onclick=/);
 }
 assert.doesNotMatch(markup(result.files,'search-index.js'),/DO_NOT_PUBLISH_SENTINEL|Make it yours|Colour palette/);
 const plain=await build(vault,{audience:'players',campaigns:['Test'],notes:[]});
 assert.ok(![...plain.files.keys()].some(p=>p.startsWith('branding/')||p==='wiki-appearance.js'));
 assert.doesNotMatch(markup(plain.files,'approved-quest.html'),/DO_NOT_PUBLISH_SENTINEL|wiki-appearance/);
});
test('palettes preserve contrast for normal reading text, links and settings controls',()=>{
 const lum=(hex:string)=>hex.replace('#','').match(/../g)!.map((h,i)=>{const v=parseInt(h,16)/255;return (v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];}).reduce((a,b)=>a+b);
 const contrast=(a:string,b:string)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
 for(const [name,p] of Object.entries(appearancePalettes)){
  for(const fg of [p.text,p.dim,p.accent,p.link])for(const bg of [p.bg,p.panel,p.panel2,p.header,p.shade])assert.ok(contrast(fg,bg)>=4.5,name+' '+fg+' on '+bg+' = '+contrast(fg,bg));
 }
});
test('malformed or unsafe local preference cannot set arbitrary paths or CSS, and storage-denied script stays operational',()=>{
 const run=(stored:string|undefined,denial=false)=>{
  const root={dataset:{icon:'',palette:''}},favicon={href:'',setAttribute(_name:string,value:string){this.href=value;}};
  const sandbox={document:{documentElement:root,querySelector:()=>favicon,querySelectorAll:()=>[],readyState:'loading',addEventListener:()=>{}},localStorage:{getItem:()=>{if(denial)throw Error('denied');return stored;},removeItem:()=>{if(denial)throw Error('denied');}},window:{addEventListener:()=>{}}};
  vm.runInNewContext(appearanceScript,sandbox);
  return {icon:(root.dataset as any).wikiIcon,palette:(root.dataset as any).wikiPalette,href:favicon.href};
 };
 assert.deepEqual(run('{"icon":"../private","palette":"https://bad.invalid"}'),{icon:'archive',palette:'monolith',href:'branding/archive/monolith/favicon.png'});
 assert.deepEqual(run('{"icon":"rune","palette":"waystone"}'),{icon:'rune',palette:'waystone',href:'branding/rune/waystone/favicon.png'});
 assert.deepEqual(run('{bad'),{icon:'archive',palette:'monolith',href:'branding/archive/monolith/favicon.png'});
 assert.deepEqual(run(undefined,true),{icon:'archive',palette:'monolith',href:'branding/archive/monolith/favicon.png'});
});
