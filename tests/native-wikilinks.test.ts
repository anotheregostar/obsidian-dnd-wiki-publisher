import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeWikilinkCss,nativeWikilinkStyles} from '../src/ui/native-wikilinks.js';
import {build} from '../src/core/build.js';
import {stringify} from 'yaml';
const slug='n-'+'a'.repeat(24),other='n-'+'b'.repeat(24);
test('native Supercharged Links colors, icons and weights reflect saved overrides',()=>{
 assert.equal(nativeWikilinkStyles.npc.background,'#17C500');
 assert.equal(nativeWikilinkStyles.player.background,'#0039FF');
 assert.equal(nativeWikilinkStyles.faction.background,'#FF0076');
 assert.equal(nativeWikilinkStyles.location.before,'\u{1F3F0}');
 assert.equal(nativeWikilinkStyles.quest.before,'\u2754');
 assert.equal(nativeWikilinkStyles.npc.before,undefined);
 assert.equal(Object.keys(nativeWikilinkStyles).length,13);
});
test('only exact supported icon_type and safe rendered route create deterministic scoped CSS',()=>{
 const css=nativeWikilinkCss([{slug,data:{icon_type:'NPC'}},{slug:other,data:{icon_type:'unknown'}},{slug:'bad"]{}',data:{icon_type:'npc'}},{slug:other,data:{icon_type:'constructor'}},{slug:other,data:{type:'npc'}}]);
 assert.match(css,/\.reader-content :is\(a\[href="n-a+\.html"\]\)/);
 assert.match(css,/background-color:#17C500/);
 assert.doesNotMatch(css,/n-b{24}\.html|bad|::before/);
 assert.equal(css,nativeWikilinkCss([{slug,data:{icon_type:'npc'}}]));
});
test('preview styling uses target metadata, keeps alias, excludes hidden targets and does not affect non-preview output',async()=>{
 const hero='1-Campaigns/Test/2 - The Party/Hero.md',quest='1-Campaigns/Test/4 - Quests/Goal.md',secret='1-Campaigns/Test/4 - Quests/Secret.md';
 const fm=(data:Record<string,unknown>,body='')=>'---\n'+stringify({campaign:'Test',...data})+'---\n'+body;
 const files:Record<string,string>={
  [hero]:fm({type:'player',icon_type:'player'}),
  [quest]:fm({type:'quest',icon_type:'quest'},'See [[Hero|Our hero]] and [[Secret]].'),
  [secret]:fm({type:'quest',icon_type:'npc',wiki:{visibility:'hidden'}})
 };
 const vault={list:async()=>Object.keys(files),read:async(p:string)=>Buffer.from(files[p])};
 const preview=await build(vault,{notes:[],audience:'dm',campaigns:['Test'],campaignPreview:true});
 const css=Buffer.from(preview.files.get('site.css')!).toString();
 const h=preview.renderedPages.find(p=>p.title==='Goal')!;
 assert.match(h.html,/>Our hero<\/a>/);assert.match(h.html,/\[Unavailable\]/);
 assert.match(css,/background-color:#0039FF/);assert.match(css,/background-color:#AC7C26/);
 assert.doesNotMatch(css,/background-color:#17C500/);
 const regular=await build(vault,{notes:[hero,quest],audience:'dm'});
 assert.doesNotMatch(Buffer.from(regular.files.get('site.css')!).toString(),/background-color:#0039FF/);
 const players=await build(vault,{notes:[],audience:'players',campaigns:['Test']});
 assert.doesNotMatch(Buffer.from(players.files.get('site.css')!).toString(),/background-color:#0039FF/);
});