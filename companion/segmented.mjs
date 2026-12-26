import {CompanionEngine,words,normalize,hasPhrase,bucketFor,formatEvidence} from './engine.mjs';
// The catalog has tiny typed summaries; fetched note bodies and posting buckets
// are checksum-verified via the release loader. This avoids cold 3MB JSON parsing.
export class SegmentedEngine extends CompanionEngine {
  constructor(catalog,loadAsset){
    super(catalog);
    this.catalog=catalog;this.loadAsset=loadAsset;this.sectionDirectory=catalog.directory;
    this.cachedAssets=new Map();
    this.prefix='companion/'+catalog.campaigns[0].toLowerCase()+'/';
  }
  async asset(path){
    const meta=this.catalog.assets[path];
    if(!meta||!Object.hasOwn(this.catalog.assets,path))throw Error('Unknown Companion asset');
    if(!this.cachedAssets.has(path)){
      const pending=this.loadAsset(meta);
      this.cachedAssets.set(path,pending);
      if(this.cachedAssets.size>64)this.cachedAssets.delete(this.cachedAssets.keys().next().value);
      try{return await pending}catch(e){this.cachedAssets.delete(path);throw e}
    }
    return this.cachedAssets.get(path);
  }
  async fullDocument(d){
    const full=await this.asset(this.prefix+'note-'+d.id+'.json');
    if(full?.id!==d.id||full.campaign!==d.campaign||full.kind!==d.kind||full.title!==d.title)throw Error('Segment note scope mismatch');
    return full;
  }
  async evidence(query,campaign,kinds=null){
    const tokens=[...new Set(words(query))].slice(0,15);
    if(!tokens.length)return formatEvidence([],query);
    const ids=[...new Set(tokens.map(bucketFor))];
    const maps=new Map(await Promise.all(ids.map(async i=>[i,await this.asset(this.prefix+'bucket-'+i+'.json')])));
    const hits=new Map(),total=this.sectionDirectory.length;
    for(const term of tokens){
      const ps=maps.get(bucketFor(term))?.[term]||[];
      if(!Array.isArray(ps))continue;
      const weight=1+Math.log((total+1)/(ps.length+1));
      for(const packed of ps){
        const i=Math.floor(packed/2);if(!Number.isInteger(packed)||i<0||i>=total)throw Error('Invalid segmented posting');
        let h=hits.get(i);if(!h){h={score:0,overlap:0,bodyHits:0};hits.set(i,h)}
        h.score+=weight;h.overlap++;h.bodyHits+=packed%2;
      }
    }
    const q=normalize(query),ranked=[];
    for(const [i,h] of hits){
      if(h.overlap<Math.max(1,Math.ceil(tokens.length*.5)))continue;
      const [di,si,money,infobox]=this.sectionDirectory[i],d=this.catalog.documents[di];
      if(!d||campaign&&d.campaign!==campaign||kinds&&!kinds.includes(d.kind))continue;
      const titleHits=tokens.filter(w=>this.titleTerms.get(d.id).has(w)).length;
      let score=h.score+titleHits*2+h.bodyHits*4+(hasPhrase(this.normalizedTitles.get(d.id),q)?15:0)+infobox;
      if(money&&tokens.includes('pay'))score+=7;
      if(d.kind==='playersummary')score-=1;
      ranked.push({d,si,score});
    }
    ranked.sort((a,b)=>b.score-a.score||a.d.id.localeCompare(b.d.id)||a.si-b.si);
    // Load only likely note bodies, never the entire campaign in one invocation.
    const candidates=ranked.slice(0,24),chosen=[],seenNotes=new Set();
    for(const x of candidates){if(!seenNotes.has(x.d.id)&&seenNotes.size>=8)continue;seenNotes.add(x.d.id);chosen.push(x);}
    const notes=new Map(await Promise.all([...seenNotes].map(async id=>[id,await this.asset(this.prefix+'note-'+id+'.json')])));
    let evidence=[];const seen=new Set(),counts=new Map();
    for(const x of chosen){
      const d=notes.get(x.d.id);
      if(d?.id!==x.d.id||d.campaign!==campaign||!d.sections[x.si])throw Error('Segment note scope mismatch');
      const s=d.sections[x.si],key=d.id+'|'+s.heading;
      if(seen.has(key)||(counts.get(d.id)||0)>=2)continue;
      seen.add(key);counts.set(d.id,(counts.get(d.id)||0)+1);evidence.push({d,s});if(evidence.length>=5)break;
    }
    return formatEvidence(evidence,query);
  }
}
