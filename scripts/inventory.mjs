import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {parseDocument} from 'yaml';
const root=path.resolve(process.argv[2]);
const walk=async(dir)=>{const out=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){if(e.name.startsWith('.')||e.isSymbolicLink())continue;const p=path.join(dir,e.name);if(e.isDirectory())out.push(...await walk(p));else if(e.isFile())out.push(p);}return out;};
const tracked=new Set(execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,'-C',root,'ls-files','-z'],{maxBuffer:32*1024*1024}).toString().split('\0'));
const files=await walk(root); const notes=[];const scripts=[];const types={};const schemas={};const extensions={};const errors=[];const basenames={};const inline=new Set();const embeds={};
const rel=p=>path.relative(root,p).replaceAll('\\','/');
for(const p of files){const ext=path.extname(p);extensions[ext]=(extensions[ext]??0)+1;if(ext!=='.md')continue;const s=(await fs.readFile(p,'utf8')).replace(/^\uFEFF/,'');const m=s.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);let fm={};if(m){const doc=parseDocument(m[1],{uniqueKeys:true});if(doc.errors.length)errors.push({path:rel(p),codes:doc.errors.map(e=>e.code)});try{fm=doc.toJS({maxAliasCount:50})??{};}catch{errors.push({path:rel(p),codes:['YAML_ALIAS_LIMIT']});}}
if(!fm||typeof fm!=='object'||Array.isArray(fm))fm={};const type=String(fm.type??'(none)');types[type]=(types[type]??0)+1;schemas[type]??={};
function keys(obj,prefix=''){if(!obj||typeof obj!=='object')return;for(const [k,v] of Object.entries(obj)){if(k.includes('[[')||/^\d/.test(k))continue;const name=prefix+k;schemas[type][name]??=new Set();schemas[type][name].add(Array.isArray(v)?'array':v===null?'null':typeof v);if(v&&typeof v==='object'&&!Array.isArray(v))keys(v,name+'.');}} keys(fm);
notes.push({path:rel(p),type,template:fm.template??null,keys:Object.keys(fm),tracked:tracked.has(rel(p)),wiki:fm.wiki??null});const base=path.basename(p).toLowerCase();(basenames[base]??=[]).push(rel(p));
const lines=s.split(/\r?\n/).map(x=>x.replace(/^(?:\s*>\s*)+/,''));let block=null;
for(let i=0;i<lines.length;i++){const line=lines[i];const f=line.match(/^\s*(`{3,}|~{3,})([\w-]*)\s*$/);if(!block&&f&&f[2])block={lang:f[2],fence:f[1][0],line:i+1,text:[]};else if(block&&f&&f[1][0]===block.fence&&!f[2]){if(/dataview|meta-bind|carousel|leaflet|statblock|js-engine/.test(block.lang)){const text=block.text.join('\n');scripts.push({path:rel(p),line:block.line,language:block.lang,hash:crypto.createHash('sha256').update(text).digest('hex'),fields:[...new Set([...text.matchAll(/(?:this|dv\.current\(\))\.([a-z_]+)/g)].map(x=>x[1]))],apis:[...new Set([...text.matchAll(/(?:dv|app|engine|mb)\.[A-Za-z]+/g)].map(x=>x[0]))]});if(block.lang==='meta-bind-embed')embeds[text.trim()]=(embeds[text.trim()]??0)+1;}block=null;}else if(block)block.text.push(line);}
for(const m of s.matchAll(/`(\$=[^`\n]+)`/g))scripts.push({path:rel(p),line:s.slice(0,m.index).split('\n').length,language:'dataviewjs-inline',hash:crypto.createHash('sha256').update(m[1]).digest('hex'),fields:[],apis:[]});
for(const m of s.matchAll(/`(=[^`\n]+)`/g))inline.add(m[1].replace(/"[^"]*"/g,'"..."'));
}
const plugins=[];for(const e of await fs.readdir(path.join(root,'.obsidian/plugins'))){try{const m=JSON.parse(await fs.readFile(path.join(root,'.obsidian/plugins',e,'manifest.json'),'utf8'));plugins.push({id:m.id,version:m.version,tracked:tracked.has(`.obsidian/plugins/${e}/main.js`)});}catch{}}
const bodies=notes.filter(n=>/ Body\.md$/.test(n.path));
const result={files:files.length,markdown:notes.length,extensions,types,schemas:Object.fromEntries(Object.entries(schemas).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([key,set])=>[key,[...set]]))])),wikiNotes:notes.filter(n=>n.wiki).length,notes,scripts,inline:[...inline].sort(),embeds,plugins,bodies,errors,duplicateBasenames:Object.values(basenames).filter(x=>x.length>1),trackedCount:tracked.size-1,trackedCampaign:notes.filter(n=>n.path.startsWith('1-Campaigns/')&&n.tracked).length,untrackedCampaign:notes.filter(n=>n.path.startsWith('1-Campaigns/')&&!n.tracked).length};
await fs.mkdir('.local',{recursive:true});await fs.writeFile('.local/inventory.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({...result,notes:undefined,scripts:undefined,inline:undefined,schemas:undefined,errors:result.errors.length,duplicateBasenames:result.duplicateBasenames.length},null,2));
