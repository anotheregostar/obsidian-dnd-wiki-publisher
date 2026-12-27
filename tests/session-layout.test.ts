import test from 'node:test';
import assert from 'node:assert/strict';
import {inlineChapter} from '../src/ui/session-layout.js';
import {renderPCSceneTimeline,type PCSession} from '../src/core/pc-timeline.js';
import {renderCharacter,type EntityPageContext} from '../src/renderers/entity-pages.js';
import type {ProjectedNote} from '../src/core/model.js';
const build=(type:string,data:Record<string,unknown>,name:string):ProjectedNote=>({path:'1-Campaigns/Test/'+name+'.md',data:{type,campaign:'Test',...data},body:'',title:name,slug:name,assetApprovals:[]});
const hero=build('player',{profile_epithet:'The Grim Shield',backstory_summary:'Background prose'},'Hero');
const session=build('sessionsummary',{session_date:'2026-11-21',chapter:['Chapter one','Chapter two']},'Session');
const journal=build('playersummary',{session_date:'2026-11-21',character:'[[Hero]]',summary:'Journal prose'},'Journal');
const c:EntityPageContext={value:async v=>Array.isArray(v)?'<ul>'+v.map(x=>'<li>'+x+'</li>').join('')+'</ul>':v?'<p>'+v+'</p>':'',image:async()=>'',markdown:async v=>v,notes:[hero,session,journal],resolve:ref=>ref==='Hero'?hero:undefined,dateLink:(_n,label)=>'<a>'+label+'</a>',diagnostic:()=>{}};
test('chapter links render inline rather than bullets; PC epithet is a heading like Background',async()=>{
 assert.equal(await inlineChapter(['Chapter one','Chapter two'],c.value),'Chapter one · Chapter two');
 const html=await renderCharacter(hero,c,{timeline:'',relationships:'',backstory:'',render:h=>h});
 assert.match(html,/<h3 class="pc-epithet">The Grim Shield<\/h3>/);
 assert.match(html,/<h3>Background<\/h3>/);
 assert.match(html,/<div class="journal-chapter">Chapter one · Chapter two<\/div>/);
});
test('PC session expand and collapse controls are part of each date/chapter heading',async()=>{
 const sessions:PCSession[]=[{date:'2026-11-21',historical:false,receiver:session,scenes:[{id:'a',index:0,raw:{title:'Scene'},metadata:[],additional:[]}]},{date:'2026-10-17',historical:true,scenes:[{id:'b',index:0,raw:{title:'Earlier'},metadata:[],additional:[]}]}];
 const html=await renderPCSceneTimeline(sessions,c);
 const headings=[...html.matchAll(/<summary class="timeline-session-heading">([\s\S]*?)<\/summary>/g)];
 assert.equal(headings.length,2);
 assert.match(headings[0][1],/Chapter one · Chapter two/);
 for(const h of headings)assert.match(h[1],/data-timeline-expand[\s\S]*data-timeline-collapse/);
});
