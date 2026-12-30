// Private test transport for the already public, pinned Companion data.
// Only version.json is fetched from the public wiki. The manifest and all
// player-visible note/catalog/posting assets use the internal Worker binding.
import {createWorker} from './worker.mjs';
import {createReleaseLoader,WIKI} from './release.mjs';
const ROOT=new URL(WIKI);
const allowed=/^companion\/(?:waterdeep|candlekeep)\/(?:catalog|bucket-(?:[0-9]|[12][0-9]|3[01])|note-n-[a-f0-9]{24})\.json$/;
const notFound=()=>new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
export function pinnedAssetFetcher(binding,upstreamFetch=fetch){
 return async (input,options)=>{
  const url=new URL(input);
  // No caller-controlled origin, path traversal, query or fragment.
  if(url.origin!==ROOT.origin||!url.pathname.startsWith(ROOT.pathname)||url.search||url.hash)return notFound();
  const path=url.pathname.slice(ROOT.pathname.length);
  if(path==='version.json')return upstreamFetch(url.href,options);
  if(path!=='companion-manifest.json'&&!allowed.test(path))return notFound();
  if(!binding||typeof binding.fetch!=='function')return notFound();
  return binding.fetch(new Request(new URL(path,'https://internal-player-data.invalid/'),{method:'GET'}));
 };
}
export function createPinnedAssetWorker({upstreamFetch=fetch,discordFetch=fetch,now=()=>Date.now()}={}){
 // Cache per asset binding within a Worker isolate. A new publication binding
 // gets its own loader; no state can mix between different deployments.
 const runtime=new WeakMap();
 const unavailable=createWorker({loader:async()=>{throw Error('Private player data binding unavailable')},fetcher:discordFetch,now});
 function worker(env){
  const assets=env.PLAYER_DATA;
  if(!assets||typeof assets!=='object'||typeof assets.fetch!=='function')return unavailable;
  if(!runtime.has(assets))runtime.set(assets,createWorker({
   loader:createReleaseLoader({fetcher:pinnedAssetFetcher(assets,upstreamFetch)}),fetcher:discordFetch,now
  }));
  return runtime.get(assets);
 }
 return {
  fetch(req,env,ctx){
   // Wrangler run_worker_first=true is required: this explicit endpoint gate
   // denies every direct GET/HEAD and asset URL, even if an asset exists.
   const url=new URL(req.url);
   if(url.pathname!=='/interactions'||req.method!=='POST'||url.search||url.hash)return notFound();
   return worker(env).fetch(req,env,ctx);
  },
  scheduled(event,env,ctx){return worker(env).scheduled(event,env,ctx);}
 };
}
export default createPinnedAssetWorker();
