import test from 'node:test';
import assert from 'node:assert/strict';
import {linkLabel,pcShortLabel,rewritePcLinks} from '../src/core/pc-labels.js';
const pip={path:'1-Campaigns/Waterdeep/2 - The Party/Pip.md',slug:'n-'+'a'.repeat(24),title:'Pip Bellycobble',data:{type:'player',aliases:['Pip Bellycobble','Pip']}};
const tsu={...pip,path:'1-Campaigns/Candlekeep/2 - The Party/Old Tsu.md',title:'Old Tsu',data:{type:'player',aliases:['Old Tsu','Tsu']}};
test('PC links use the explicit canonical short alias, not the first word',()=>{
 assert.equal(linkLabel(pip,'dm'),'Pip');
 assert.equal(linkLabel(pip,'dm','Pip Bellycobble'),'Pip');
 assert.equal(linkLabel(pip,'dm','our rogue'),'our rogue');
 assert.equal(linkLabel(pip,'players'),'Pip Bellycobble');
 assert.equal(pcShortLabel(tsu),'Old Tsu');
 assert.equal(pcShortLabel({...pip,data:{type:'npc',aliases:['Pip']}}),undefined);
 assert.equal(pcShortLabel({...pip,data:{type:'player',aliases:['Pip Bellycobble']}}),undefined);
});
test('normalizes exact PC routes and full default labels without changing targets or other prose',()=>{
 const link='<a href="'+pip.slug+'.html">';
 const body=link+'Pip Bellycobble</a> '+link+'our rogue</a> Pip Bellycobble <a href="other.html">Pip Bellycobble</a>';
 const want=link+'Pip</a> '+link+'our rogue</a> Pip Bellycobble <a href="other.html">Pip Bellycobble</a>';
 assert.equal(rewritePcLinks(body,[pip],'dm'),want);
 assert.equal(rewritePcLinks(body,[pip],'players'),body);
});
