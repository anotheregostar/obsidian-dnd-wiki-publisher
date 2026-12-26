import {SegmentedEngine} from './segmented.mjs';
export const WIKI='https://anotheregostar.github.io/obelisk/';
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
const decoder=new TextDecoder();
const maxIndex=1_000_000;
// Fresh version and manifest are checked for every invocation. A newly hidden
// or removed page must never be answered from an older cached index.
export function createReleaseLoader({fetcher=fetch,base=WIKI}={}){
  const cached=new Map();
  async function bytes(file,max){
    const r=await fetcher(new URL(file,base).href,{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(4000)});
    if(!r.ok)throw Error('Published companion data unavailable');
    const len=Number(r.headers.get('content-length'));if(len>max)throw Error('Oversize publication');
    // Bound streamed payload, not only an untrusted length header.
    const reader=r.body.getReader(), chunks=[];let n=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max)throw Error('Oversize publication');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
    const b=new Uint8Array(n);let pos=0;for(const c of chunks){b.set(c,pos);pos+=c.length}return b;
  }
  async function fresh(){
    const [v,m]=await Promise.all([bytes('version.json',32_768),bytes('companion-manifest.json',64_000)]);
    const version=JSON.parse(decoder.decode(v)),manifest=JSON.parse(decoder.decode(m));
    if(version.audience!=='public-rendered-vault'||manifest.schema!==1||manifest.release.vaultCommit!==version.vaultCommit||manifest.release.versionSha256!==await sha(v)||!manifest.campaigns)throw Error('Wiki and companion revisions differ');
    return manifest;
  }
  return async function load(campaign){
    const manifest=await fresh(), entry=manifest.campaigns[campaign];
    const cat=entry?.catalog,prefix='companion/'+campaign.toLowerCase()+'/';
    if(!entry||!Object.hasOwn(manifest.campaigns,campaign)||!cat||cat.file!==prefix+'catalog.json')throw Error('Unknown or unsupported campaign');
    const cacheKey=manifest.release.versionSha256+'|'+cat.sha256;
    if(cached.has(cacheKey))return cached.get(cacheKey);
    async function verified(meta){
      if(!meta||typeof meta.file!=='string'||!meta.file.startsWith(prefix)||! /^(?:catalog|bucket-(?:[0-9]|[12][0-9]|3[01])|note-n-[a-f0-9]{24})\.json$/.test(meta.file.slice(prefix.length))||! /^[a-f0-9]{64}$/.test(meta.sha256)||!Number.isInteger(meta.bytes)||meta.bytes<=0||meta.bytes>maxIndex)throw Error('Unsafe Companion asset');
      const raw=await bytes(meta.file,maxIndex);
      if(raw.length!==meta.bytes||await sha(raw)!==meta.sha256)throw Error('Companion checksum mismatch');
      return JSON.parse(decoder.decode(raw));
    }
    const data=await verified(cat);
    if(data.release.versionSha256!==manifest.release.versionSha256||data.campaigns.length!==1||data.campaigns[0]!==campaign||data.documents.length!==entry.documents)throw Error('Companion scope mismatch');
    if(data.documents.some(d=>d.campaign!==campaign)||!Array.isArray(data.directory)||!data.assets)throw Error('Unexpected campaign in index');
    const engine=new SegmentedEngine(data,verified);
    // Recheck after fetching so a concurrent release swap cannot install mixed data.
    const confirmed=await fresh();
    if(confirmed.release.versionSha256!==manifest.release.versionSha256||confirmed.campaigns[campaign]?.catalog?.sha256!==cat.sha256)throw Error('Wiki changed during index load');
    for(const key of cached.keys())if(!key.startsWith(manifest.release.versionSha256+'|'))cached.delete(key);
    cached.set(cacheKey,engine);return engine;
  };
}
export function citationUrl(ref){if(!/^n-[a-f0-9]{24}$/.test(ref.id)||ref.anchor&&!/^read-section-\d+$/.test(ref.anchor))throw Error('Invalid citation');return WIKI+ref.id+'.html'+(ref.anchor?'#'+ref.anchor:'')}
