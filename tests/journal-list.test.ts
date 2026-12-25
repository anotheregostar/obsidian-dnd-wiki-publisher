import test from 'node:test';
import assert from 'node:assert/strict';
import {journalListHtml} from '../src/ui/journal-list.js';
import {renderCharacter,type EntityPageContext} from '../src/renderers/entity-pages.js';
import type {ProjectedNote} from '../src/core/model.js';
const rows=Array.from({length:9},(_,i)=>'<details class="session-entry">ROW'+i+'</details>');
test('no older disclosure for zero or five journals',()=>{
 assert.equal(journalListHtml([]),'');
 assert.equal(journalListHtml(rows.slice(0,5)),'<div class="session-entry-list">'+rows.slice(0,5).join('')+'</div>');
});
test('most recent five remain outside a collapsed older journal group',()=>{
 const html=journalListHtml(rows);
 const [recent,older]=html.split('<details class="journal-more">');
 assert.equal(recent,'<div class="session-entry-list">'+rows.slice(0,5).join('')+'</div>');
 assert.match(older,/Show more \(4 older journals\)/);
 assert.match(older,/Show fewer/);
 assert.ok(older.includes(rows.slice(5).join('')));
 for(const row of rows)assert.equal(html.split(row).length-1,1);
 assert.match(journalListHtml(rows.slice(0,6)),/1 older journal\)/);
});
test('renderer sorts dates descending, scopes journals to the exact character, and retains every eligible entry',async()=>{
 const hero:ProjectedNote={path:'Test/Hero.md',data:{type:'player',campaign:'Test'},body:'',title:'Hero',slug:'hero',assetApprovals:[]};
 const others:ProjectedNote[]=[1,7,3,5,2,6,4].map(i=>({path:'Test/'+i+'.md',data:{type:'playersummary',campaign:'Test',character:'[[Hero]]',session_date:'2026-01-0'+i,summary:'Account '+i},body:'',title:String(i),slug:String(i),assetApprovals:[]}));
 others.push({...others[0],path:'Test/other.md',data:{...others[0].data,character:'[[Other]]',summary:'Unrelated account'}});
 const c:EntityPageContext={notes:[...others,hero],resolve:r=>r==='Hero'?hero:undefined,value:async v=>String(v??''),image:async()=>'',markdown:async v=>v,dateLink:(_n,label)=>label,diagnostic:()=>{}};
 const html=await renderCharacter(hero,c);
 const [recent,older]=html.split('<details class="journal-more">');
 assert.deepEqual([...recent.matchAll(/Account (\d)/g)].map(m=>Number(m[1])),[7,6,5,4,3]);
 assert.deepEqual([...older.matchAll(/Account (\d)/g)].map(m=>Number(m[1])),[2,1]);
 assert.doesNotMatch(html,/Unrelated account/);
});
