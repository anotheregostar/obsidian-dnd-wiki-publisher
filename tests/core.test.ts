import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';
import sharp from 'sharp';
import { build } from '../src/core/build.js';
import { parseNote } from '../src/core/parse.js';
import { project } from '../src/core/visibility.js';
import { hash } from '../src/core/assets.js';
import { renderNpc } from '../src/renderers/npc.js';
import { FileVault, validateDestination, writeFresh } from '../src/adapters/filesystem.js';
import { type VaultReader, type Metadata, type Diagnostic } from '../src/core/model.js';
const enc=new TextEncoder();
class MemoryVault implements VaultReader {
 files=new Map<string,Uint8Array>();
 constructor(entries:Record<string,string|Uint8Array>){for(const [k,v] of Object.entries(entries))this.files.set(k,typeof v==='string'?enc.encode(v):v);}
 async list(){return [...this.files.keys()];}
 async read(p:string){const b=this.files.get(p);assert.ok(b);return b;}
}
const p=(name:string)=>'1-Campaigns/Test/'+name+'.md';
const md=(data:Metadata,body='')=>'---\n'+stringify(data)+'---\n'+body;
const policy=(extra:Metadata={})=>({visibility:'players',hidden_fields:['secrets'],player:{title:'Public Scholar',slug:'public-scholar',fields:['summary'],body:true,assets:[],...extra}});
const strings=(files:Map<string,Uint8Array>)=>[...files].map(([p,b])=>p+'\n'+Buffer.from(b).toString('utf8')).join('\n');
test('default deny, DM scope and hidden notes',async()=>{
 const v=new MemoryVault({[p('Unknown')]:md({summary:'PRIVATE_SENTINEL'},'PRIVATE_SENTINEL'),[p('Hidden')]:md({wiki:{visibility:'hidden'}},'HIDDEN_SENTINEL')});
 const pub=await build(v,{audience:'players',notes:[p('Unknown'),p('Hidden')]});assert.equal(pub.pages,0);assert.doesNotMatch(strings(pub.files),/SENTINEL/);
 const dm=await build(v,{audience:'dm',notes:[p('Unknown'),p('Hidden')]});assert.equal(dm.pages,1);assert.match(strings(dm.files),/PRIVATE_SENTINEL/);assert.doesNotMatch(strings(dm.files),/HIDDEN_SENTINEL/);
});
test('allowlist and hidden fields precede inline rendering; identity projection',async()=>{
 const v=new MemoryVault({[p('SECRET_IDENTITY')]:md({name:'SECRET_IDENTITY',aliases:['ALIAS_SENTINEL'],summary:'Approved detail',secrets:'SECRET_SENTINEL',wiki:policy({fields:['summary','secrets']})},'`=this.summary`\n\n`=this.secrets`')});
 const r=await build(v,{audience:'players',notes:[p('SECRET_IDENTITY')]});assert.equal(r.pages,1);const out=strings(r.files);assert.match(out,/Approved detail/);assert.match(out,/Public Scholar/);
 for(const s of ['SECRET_IDENTITY','ALIAS_SENTINEL','SECRET_SENTINEL'])assert.ok(!out.includes(s));
});
test('malformed YAML, duplicate keys, missing review and selectors fail',async()=>{
 for(const s of ['---\na: 1\na: 2\n---\n','---\nx: [\n---\n','---\nx: 1'])assert.throws(()=>parseNote(p('x'),s));
 for(const wiki of [true,{visibility:'typo'},{visibility:'players'},{visibility:'players',hidden_fields:['nested.secret'],player:{}},{visibility:'players',unsupported:true}])await assert.rejects(build(new MemoryVault({[p('x')]:md({wiki})}),{audience:'players',notes:[p('x')]}));
});
test('body defaults to denied even when public',async()=>{
 const v=new MemoryVault({[p('x')]:md({wiki:policy({body:false})},'PROSE_SECRET')});assert.doesNotMatch(strings((await build(v,{audience:'players',notes:[p('x')]})).files),/PROSE_SECRET/);
});
test('restricted wiki and Markdown links and embeds expose no labels',async()=>{
 const v=new MemoryVault({[p('Safe')]:md({wiki:policy()},'[[HIDDEN_NAME|ALIAS_SENTINEL]] ![[HIDDEN_NAME]] [[HIDDEN_NAME#SECRET_HEADING]] [SECRET_LABEL](HIDDEN_NAME.md) [REMOTE_SECRET](https://example.org/private)'),[p('HIDDEN_NAME')]:md({aliases:['ALIAS_SENTINEL'],wiki:{visibility:'dm'}},'SECRET_BODY')});
 const out=strings((await build(v,{audience:'players',notes:[p('Safe'),p('HIDDEN_NAME')]})).files);assert.match(out,/Unavailable/);assert.doesNotMatch(out,/HIDDEN_NAME|ALIAS_SENTINEL|SECRET_|example\.org/);
});
test('public links use reviewed title; transclusions use projected content',async()=>{
 const v=new MemoryVault({[p('a')]:md({wiki:policy()},'[[alias|SECRET_LINK_LABEL]] ![[b]]'),[p('b')]:md({aliases:['alias'],wiki:policy({title:'Second',slug:'second'})},'Approved second')});
 const out=strings((await build(v,{audience:'players',notes:[p('a'),p('b')]})).files);assert.match(out,/href="second.html">Second/);assert.match(out,/Approved second/);assert.doesNotMatch(out,/SECRET_LINK_LABEL/);
});
test('ambiguous shorthand and cycles fail; exact paths disambiguate',async()=>{
 const entries={[p('a')]:md({wiki:policy()},'[[same]]'),['1-Campaigns/A/same.md']:md({wiki:policy({slug:'one'})}),['1-Campaigns/B/same.md']:md({wiki:policy({slug:'two'})})};
 await assert.rejects(build(new MemoryVault(entries),{audience:'players',notes:Object.keys(entries)}),/AMBIGUOUS_LINK/);
 await assert.rejects(build(new MemoryVault({[p('a')]:md({wiki:policy()},'![[a]]')}),{audience:'players',notes:[p('a')]}),/CYCLIC_TRANSCLUSION/);
 entries[p('a')]=md({wiki:policy()},'[[1-Campaigns/A/same]]');assert.equal((await build(new MemoryVault(entries),{audience:'players',notes:Object.keys(entries)})).pages,3);
});
test('unknown JS, authoring expressions and anchors fail',async()=>{
 for(const body of ['```dataviewjs\nprocess.exit()\n```','`$=dv.current().secrets`','<% tp.file.title %>','[[a#Unimplemented]]','`INPUT[text:name]`'])await assert.rejects(build(new MemoryVault({[p('a')]:md({wiki:policy()},body)}),{audience:'players',notes:[p('a')]}));
});
test('raw HTML cannot execute',async()=>{
 const r=await build(new MemoryVault({[p('a')]:md({wiki:policy()},'<script>alert(1)</script> [click](javascript:alert(1))')}),{audience:'players',notes:[p('a')]});assert.doesNotMatch(strings(r.files),/<script>|href="javascript:/);
});
test('attribute-free HTML line breaks render safely in quoted Markdown without enabling raw HTML',async()=>{
 const body='> Example first line <br>\n> Example second line <BR />\n> Final line\n\n<script>alert(1)</script> <br onclick="alert(1)"> '+String.fromCharCode(96)+'<br>'+String.fromCharCode(96);
 const r=await build(new MemoryVault({[p('a')]:md({wiki:policy()},body)}),{audience:'players',notes:[p('a')]});
 const html=Buffer.from(r.files.get('a.html')??new Uint8Array()).toString();
 const output=html||strings(r.files);
 assert.match(output,/Example first line\s*<br\s*\/?>(?:\s|\n)*Example second line\s*<br\s*\/?>(?:\s|\n)*Final line/);
 assert.doesNotMatch(output,/<script>alert\(1\)|<br onclick=/);
 assert.match(output,/<code>&lt;br&gt;<\/code>/);
});
test('asset approvals, metadata stripping, hashed names and determinism',async()=>{
 const image=await sharp({create:{width:2,height:2,channels:3,background:'#123456'}}).withExif({IFD0:{ImageDescription:'EXIF_SECRET'}}).jpeg().toBuffer();
 const secret=await sharp({create:{width:2,height:2,channels:3,background:'#ff0000'}}).png().toBuffer();
 const approved={path:'z-Assets/SECRET_FILENAME.jpg',sha256:hash(image)};
 const v=new MemoryVault({[p('a')]:md({wiki:policy({assets:[approved]})},'![[SECRET_FILENAME.jpg]] ![[RESTRICTED.png]] ![SECRET_ALT](z-Assets/SECRET_FILENAME.jpg)'),[approved.path]:image,'z-Assets/RESTRICTED.png':secret});
 const r=await build(v,{audience:'players',notes:[p('a')]});assert.equal([...r.files.keys()].filter(k=>k.startsWith('assets/')).length,1);
 for(const [name,b] of r.files){assert.doesNotMatch(name,/SECRET|RESTRICTED/);assert.doesNotMatch(Buffer.from(b).toString('utf8'),/EXIF_SECRET|SECRET_FILENAME|SECRET_ALT|RESTRICTED/);if(name.startsWith('assets/')){const m=await sharp(b).metadata();assert.equal(m.exif,undefined);assert.equal(m.xmp,undefined);}}
 assert.deepEqual(r.files,(await build(v,{audience:'players',notes:[p('a')]})).files);
 v.files.set(approved.path,secret);await assert.rejects(build(v,{audience:'players',notes:[p('a')]}),/ASSET_APPROVAL_STALE/);
});
test('traversal and duplicate public routes fail',async()=>{
 await assert.rejects(build(new MemoryVault({}),{audience:'dm',notes:['../bad.md']}),/UNSAFE_PATH/);
 await assert.rejects(build(new MemoryVault({[p('a')]:md({wiki:policy()},'![[..\\secret.png]]')}),{audience:'players',notes:[p('a')]}),/UNSAFE_ASSET/);
 await assert.rejects(build(new MemoryVault({[p('a')]:md({wiki:policy()}),[p('b')]:md({wiki:policy()})}),{audience:'players',notes:[p('a'),p('b')]}),/DUPLICATE_ROUTE/);
});
test('unknown template body never executes',async()=>{
 await assert.rejects(build(new MemoryVault({[p('a')]:md({type:'npc',template:'npctemplate'},'```meta-bind-embed\n[[NPC Body]]\n```'),'templates/NPC Body.md':'malicious code'}),{audience:'dm',notes:[p('a')]}),/TEMPLATE_CHANGED/);
});
test('NPC structured renderer order and audience projection',async()=>{
 const raw=parseNote(p('Scholar'),md({type:'npc',name:'Scholar',campaign:'Candlekeep',summary:'Summary value',description_appearance:'Appearance value',personality_overview:'Personality value',npc_events:{'[[Meeting]]':{summary:'Encounter value'}},npc_relationships:{'[[Contact]]':{relationship:'Relationship value'}},revealed_secrets:{shared_personal:['SECRET_SENTINEL']},wiki:policy({fields:['summary','description_appearance','personality_overview','npc_events','npc_relationships']})}));
 for(const audience of ['players','dm'] as const){
  const d:Diagnostic[]=[];const note=project(raw,audience,d)!;const html=await renderNpc(note,{value:async v=>v==null?'':JSON.stringify(v),image:async()=>'',notes:[note],diagnostic:()=>{}});
  const positions=['Summary','Physical Description','Personality','Events &amp; Interactions','Relationships'].map(s=>html.indexOf('<h2>'+s+'</h2>'));assert.ok(positions.every((n,i)=>n>=0&&(!i||n>positions[i-1])));
  if(audience==='players')assert.doesNotMatch(html,/SECRET_SENTINEL/);else assert.match(html,/SECRET_SENTINEL/);
 }
});
test('timeline reads only supplied audience projections',async()=>{
 const n=project(parseNote(p('Scholar'),md({type:'npc',name:'Scholar',campaign:'Candlekeep'})),'dm',[])!;
 const event=project(parseNote(p('Event'),md({type:'event',campaign:'Candlekeep',related_npcs:['[[Scholar]]'],session_date:['2026-01-01'],npc_activity:{'2026-01-01':{'[[Scholar]]':'Visible action'}}})),'dm',[])!;
 const session=project(parseNote(p('Session'),md({type:'sessionsummary',campaign:'Candlekeep',session_date:'2026-01-01',chapter:['[[Chapter]]']})),'dm',[])!;
 const render=(notes:typeof n[])=>renderNpc(n,{value:async v=>String(v??''),image:async()=>'',notes,diagnostic:()=>{}});
 assert.match(await render([n,event,session]),/Visible action/);assert.match(await render([n,event,session]),/Chapter/);assert.doesNotMatch(await render([n]),/Visible action/);
});
test('fresh output only, disjoint from source; source unchanged',async()=>{
 await fs.mkdir('.local/tests',{recursive:true});const base=await fs.mkdtemp(path.resolve('.local/tests/run-'));const source=path.join(base,'vault');await fs.mkdir(path.join(source,'1-Campaigns/Test'),{recursive:true});
 const original=md({wiki:policy()},'Approved');await fs.writeFile(path.join(source,p('a')),original);const out=path.join(base,'player');
 const r=await build(new FileVault(source),{audience:'players',notes:[p('a')]});await writeFresh(source,out,r.files);
 await assert.rejects(writeFresh(source,out,r.files),/OUTPUT_EXISTS/);await assert.rejects(validateDestination(source,path.join(source,'exports')),/OUTPUT_OVERLAPS_SOURCE/);assert.equal(await fs.readFile(path.join(source,p('a')),'utf8'),original);
});


test('restricted headings do not create leaking fragment IDs',async()=>{
 const v=new MemoryVault({[p('a')]:md({wiki:policy()},'# [[HIDDEN_SENTINEL|ALIAS_SENTINEL]]'),[p('HIDDEN_SENTINEL')]:md({wiki:{visibility:'dm'}})});
 assert.doesNotMatch(strings((await build(v,{audience:'players',notes:[p('a'),p('HIDDEN_SENTINEL')]})).files),/hidden.sentinel|alias.sentinel/i);
});
test('rename/removal produces a fresh graph without old route references',async()=>{
 const old=await build(new MemoryVault({[p('a')]:md({wiki:policy()},'[[b]]'),[p('b')]:md({wiki:policy({slug:'old-name'})},'Old approved text')}),{audience:'players',notes:[p('a'),p('b')]});
 assert.match(strings(old.files),/old-name/);
 const next=await build(new MemoryVault({[p('a')]:md({wiki:policy()},'[[b]]'),[p('b')]:md({wiki:{visibility:'hidden'}},'Old approved text')}),{audience:'players',notes:[p('a'),p('b')]});
 assert.doesNotMatch(strings(next.files),/old-name|Old approved text/);
});
test('source symlinks and an output path through a symlink into source are rejected',async()=>{
 await fs.mkdir('.local/tests',{recursive:true});
 const base=await fs.mkdtemp(path.resolve('.local/tests/links-'));const source=path.join(base,'vault'),outside=path.join(base,'outside');
 await fs.mkdir(source);await fs.mkdir(outside);await fs.symlink(source,path.join(outside,'link'),process.platform==='win32'?'junction':'dir');
 await assert.rejects(validateDestination(source,path.join(outside,'link','export')),/OUTPUT_OVERLAPS_SOURCE/);
 await fs.symlink(outside,path.join(source,'link'),process.platform==='win32'?'junction':'dir');
 await assert.rejects(new FileVault(source).list(),/SOURCE_SYMLINK/);
});
test('unsupported image types are never copied',async()=>{
 const v=new MemoryVault({[p('a')]:md({},'![[unsafe.svg]]'),'z-Assets/unsafe.svg':'<svg><script>bad()</script></svg>'});
 await assert.rejects(build(v,{audience:'dm',notes:[p('a')]}),/UNSUPPORTED_ASSET/);
});

test('explicit asset scope resolves colliding basenames without guessing',async()=>{
 const img=await sharp({create:{width:1,height:1,channels:3,background:'red'}}).png().toBuffer();
 const v=new MemoryVault({[p('a')]:md({},'![[portrait.png]]'),'z-Assets/portrait.png':img,'mechanics/portrait.png':img});
 await assert.rejects(build(v,{audience:'dm',notes:[p('a')]}),/AMBIGUOUS_ASSET/);
 const r=await build(v,{audience:'dm',notes:[p('a')],assetRoots:['z-Assets']});assert.equal([...r.files.keys()].filter(p=>p.startsWith('assets/')).length,1);
});
test('sanitization preserves generated carousel controls through note transclusion',async()=>{
 const {Renderer}=await import('../src/core/render.js');
 const {Resolver}=await import('../src/core/links.js');
 const {Assets}=await import('../src/core/assets.js');
 const {renderCarousel}=await import('../src/ui/carousel.js');
 const n=project(parseNote(p('a'),md({primary_image:'portrait'})),'dm',[])!;
 const diagnostics:Diagnostic[]=[];
 const resolver=new Resolver([n],new Map([[n.path,n]]),diagnostics);
 const assets=new Assets(new MemoryVault({}),[],'dm',diagnostics);
 const generated=await renderCarousel(n,{image:async()=>'<img src="assets/portrait.png">',value:async()=>''});
 class GeneratedRenderer extends Renderer {override async page(){return generated;}}
 const renderer=new GeneratedRenderer('dm',resolver,assets,diagnostics,undefined);
 const html=await renderer.markdown('![[a]]',n,[]);
 assert.match(html,/<button[^>]*data-carousel-next/);
 assert.match(html,/class="carousel-controls" hidden/);
 assert.match(html,/aria-live="polite"/);
});
