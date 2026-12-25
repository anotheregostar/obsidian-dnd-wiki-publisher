import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../.local/core-preview');
const inside=(parent,child)=>{const rel=path.relative(parent,child);return rel!==''&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel);};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
export async function servePreview(directory,port=0){
 const parent=await fs.realpath(base),root=await fs.realpath(path.resolve(directory));
 if(!inside(parent,root))throw Error('Choose an isolated preview directory inside .local/core-preview.');
 if(!(await fs.stat(path.join(root,'index.html'))).isFile())throw Error('No preview index.html.');
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  try{
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
   const u=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(u.pathname);
   if(pathname.includes('\\')||pathname.includes('\0')||pathname.split('/').includes('..'))throw Error('Invalid path');
   const p=await fs.realpath(path.join(root,pathname==='/'?'index.html':pathname.slice(1)));
   if(!inside(root,p)||!Object.hasOwn(types,path.extname(p).toLowerCase())||!(await fs.stat(p)).isFile())throw Error('Invalid file');
   const bytes=await fs.readFile(p);
   res.writeHead(200,{'Content-Type':types[path.extname(p).toLowerCase()],'Content-Length':bytes.length});res.end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Not found');}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return {server,url:'http://127.0.0.1:'+server.address().port+'/'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const directory=process.argv[2];if(!directory)throw Error('Usage: npm run preview:local -- .local/core-preview/<preview-directory>');
 const port=process.argv[3]===undefined?8766:Number(process.argv[3]);
 if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid port');
 const {url}=await servePreview(directory,port);console.log('Private local preview: '+url+'  (Ctrl+C to stop)');
}
