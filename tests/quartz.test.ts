import test from 'node:test';
import assert from 'node:assert/strict';
import { stringify } from 'yaml';
import { stageQuartz } from '../src/adapters/quartz-stage.js';
test('Quartz input contains only approved title, HTML and reachable sanitized assets',async()=>{
 const notes=['1-Campaigns/Test/SOURCE_SECRET.md','1-Campaigns/Test/HIDDEN_SECRET.md'];
 const files=new Map([
  [notes[0],'---\n'+stringify({aliases:['ALIAS_SECRET'],unused:'FIELD_SECRET',wiki:{visibility:'players',player:{title:'Approved',slug:'approved',fields:[],body:true}}})+'---\n[[HIDDEN_SECRET|LABEL_SECRET]]'],
  [notes[1],'---\nwiki:\n  visibility: dm\n---\nBODY_SECRET'],
 ]);
 const vault={list:async()=>notes,read:async(p:string)=>Buffer.from(files.get(p)!)};
 const result=await stageQuartz(vault,{audience:'players',notes});
 assert.deepEqual([...result.files.keys()],['approved.md','index.md']);
 const output=[...result.files].map(([k,b])=>k+Buffer.from(b).toString()).join('');
 assert.doesNotMatch(output,/SECRET/);
 assert.deepEqual(Object.keys(JSON.parse(Buffer.from(result.files.get('approved.md')!).toString())).sort(),['html','title']);
 assert.deepEqual(result,await stageQuartz(vault,{audience:'players',notes}));
});


test('search title compatibility patch is exact and rejects unknown upstream code',async()=>{
 const {patchQuartzSearch}=await import('../src/adapters/quartz-patches.js');
 const original='title: searchType === "tags" ? data[slug].title : highlight(term, data[slug].title ?? ""),';
 const patched=patchQuartzSearch(original);
 assert.match(patched,/escapeHTML\(data\[slug\]\.title/);
 assert.throws(()=>patchQuartzSearch('unknown'),/QUARTZ_SEARCH_PATCH_MISMATCH/);
 assert.throws(()=>patchQuartzSearch(original+original),/QUARTZ_SEARCH_PATCH_MISMATCH/);
});

