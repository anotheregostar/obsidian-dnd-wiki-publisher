// This is an explicit packaging step, after the source release has passed the
// existing validator and build-companion-index.py has produced reviewed artifacts.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {CompanionEngine,bucketFor} from './engine.mjs';
const folder=process.argv[2];
if(!folder)throw Error('Usage: node companion/package-release.mjs <candidate-index-folder>');
const index=JSON.parse(await readFile(join(folder,'companion-index.json'),'utf8'));
const manifest=JSON.parse(await readFile(join(folder,'companion-manifest.json'),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const original=await readFile(join(folder,'companion-index.json'));if(sha(original)!==manifest.sha256)throw Error('Index checksum mismatch');
const pack={};
for(const campaign of index.campaigns){
  const name=campaign.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  if(!/^[a-z0-9-]+$/.test(name)||Object.hasOwn(pack,campaign))throw Error('Bad campaign');
  const docs=index.documents.filter(d=>d.campaign===campaign);
  const shard={...index,campaigns:[campaign],documents:docs,relationships:index.relationships.filter(e=>e.campaign===campaign)};
  shard.postings=new CompanionEngine(shard).serializablePostings();
  shard.postingsFormat="body-flag-v1";
  for(const d of shard.documents)for(const s of d.sections)s.money=/\b\d[\d,]*\s*(?:gp|gold|platinum|pp|sp|cp)\b/i.test(s.text);
  const bytes=Buffer.from(JSON.stringify(shard)+'\n');
  const file='companion-'+name+'.json';
  await writeFile(join(folder,file),bytes);
  pack[campaign]={file,sha256:sha(bytes),bytes:bytes.length,documents:docs.length};
  // Cold-load-friendly layout: one small catalog, token posting buckets,
  // and one note record per published entity. Full shards remain offline QA.
  const dir='companion/'+name;
  await mkdir(join(folder,dir),{recursive:true});
  const assets={};
  async function save(relative,data){
    const raw=Buffer.from(JSON.stringify(data)+'\n');await writeFile(join(folder,relative),raw);
    const meta={file:relative,sha256:sha(raw),bytes:raw.length};assets[relative]=meta;return meta;
  }
  const directory=[];
  const miniDocs=[];
  for(let di=0;di<docs.length;di++){
    const d=docs[di];
    for(let si=0;si<d.sections.length;si++){
      const s=d.sections[si];directory.push([di,si,Number(!!s.money),Number(s.heading==='Infobox')]);
    }
    await save(dir+'/note-'+d.id+'.json',d);
    const typed=['npc','player','faction','quest','item'].includes(d.kind);
    const retain=new Set();
    if(typed&&!d.summary)retain.add(d.sections.find(s=>s.heading==='Infobox')||d.sections[0]);
    if(d.kind==='item')retain.add(d.sections.find(s=>/current state/i.test(s.heading)));
    if(['npc','player'].includes(d.kind))retain.add(d.sections.filter(s=>s.date&&/timeline/i.test(s.heading)).sort((a,b)=>b.date.localeCompare(a.date))[0]);
    if(d.kind==='sessionsummary'){
      const relevant=d.sections.filter(s=>/prose summary|session highlights/i.test(s.heading)).slice(0,2);
      for(const s of relevant.length?relevant:[d.sections[0]])retain.add(s);
    }
    // Optional retrieval preview, derived ONLY from verified player-facing
    // records. It is a candidate hint, never itself an answer/citation.
    // Restrict to known record kinds, exact headings and exact display labels.
    const factPreview=[];
    if(['event','quest','faction','location','item'].includes(d.kind)){
      if(d.summary)factPreview.push(String(d.summary).slice(0,400));
      for(const v of d.views||[]){
        if(!/^(?:Event Summary|NPC\s*\/\s*PC Involvement|Summary|Objectives & Progress \/ Objective checklist|Quest Rewards \/ (?:Received|Promised)|Current Overview|Faction Relationships|Overview \/ Item Abilities)$/i.test(v.heading))continue;
        for(const r of v.records||[]){
          const parts=(r.fields||[]).filter(f=>/^(?:Text|NPC \/ PC|Role \/ Action (?:in this Event|for this Quest|for this Faction)|Recorded entry|Related Entity|Status|Relationship Description|Objective|Completion)$/i.test(f.label)).map(f=>String(f.value).slice(0,260));
          if(parts.length)factPreview.push(parts.join(' · ').slice(0,330));
          if(factPreview.length>=16)break;
        }
        if(factPreview.length>=16)break;
      }
    }
    miniDocs.push({...d,fields:typed?d.fields:{},summary:typed?d.summary:'',sections:d.sections.filter(s=>retain.has(s)),images:[],renderers:[],views:[],...(factPreview.length?{factPreview}:{})});
  }
  const buckets=Array.from({length:32},()=>Object.create(null));
  for(const [word,postings] of Object.entries(shard.postings))buckets[bucketFor(word)][word]=postings;
  for(let i=0;i<buckets.length;i++)await save(dir+'/bucket-'+i+'.json',buckets[i]);
  const catalog={schema:1,release:shard.release,campaigns:[campaign],documents:miniDocs,relationships:shard.relationships,excluded:shard.excluded,postings:{},postingsFormat:'body-flag-v1',directory,assets};
  // The catalog asset manifest contains only its dependency files; top-level
  // manifest provides the catalog's own hash and length.
  const cat=await save(dir+'/catalog.json',catalog);
  pack[campaign].catalog=cat;

}
manifest.campaigns=pack;
await writeFile(join(folder,'companion-manifest.json'),JSON.stringify(manifest)+'\n');
console.log(JSON.stringify(pack,null,2));
