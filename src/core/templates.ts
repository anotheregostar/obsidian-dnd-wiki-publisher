import type { Note } from './model.js';
export const bodyContracts = {
 chapter: {body:"Chapter Body",template:"chapter_summary",hash:"dfa3834a3326f3e6986ee082ef137791660c151401c9d0d84bfb226532201710"},
 faction: {body:'Faction Body',template:'factiontemplate',hash:'e421f5c8c4f0f8c9e171e1395d5ecab135ce53e89262db3e8c3f3da142788038'},
 item: {body:'Item Body',template:'itemtemplate',hash:'416d7fdf6e55d39bb131e0b832559244ec8a949ee906ac8739a885ff1fb543c2'},
 location: {body:'Location Body',template:'locationtemplate',hash:'50e14637fc3fe8015241ac8d69c6a3dbd7ddd1622777f05a5c7e52595a76d65a'},
 npc: {body:'NPC Body',template:'npctemplate',hash:'3b3ea0cf9bc68af6bc2c5f92d9302865a880477f64fd01070cb3c1bf80e1485a'},
 quest: {body:'Quest Body',template:'questtemplate',hash:'61ba67df79e1b7a93211d913a828f552a4f6a63e886073208c726ef2c61c0378'},
 event: {body:'Event Body',template:'eventtemplate',hash:'104a064dac21cf37b1b5844e0a51fdabfdfc07b6c547372799f0c3772979acb5'},
} as const;
export type BodyType=keyof typeof bodyContracts;
export function bodyType(note:Note):BodyType|undefined {
 const type=String(note.data.type).toLowerCase();
 return Object.hasOwn(bodyContracts,type)?type as BodyType:undefined;
}
export function structuralBody(note:Note):string|undefined {
 const type=bodyType(note);if(!type)return undefined;
 const body=note.body.replace(/%%[\s\S]*?%%/g,'').replace(/\r\n/g,'\n').split('\n').map(line=>line.trimEnd()).join('\n').trim();
 const canonical='\x60\x60\x60meta-bind-embed\n[['+bodyContracts[type].body+']]\n\x60\x60\x60';
 return body===canonical?canonical:undefined;
}



/** Known leading embed plus authored tail; only used by the DM Core preview.
 * The exact structural body used by the player policy is intentionally unchanged.
 */
export function coreAuthoredTail(tail:string|undefined):string {return (tail??'').replace(/<!--[\s\S]*?-->/g,'').trim();}
export function coreBodyTail(note:Note):string|undefined {
 const type=bodyType(note); if(!type)return undefined;
 const text=note.body.replace(/%%[\s\S]*?%%/g,'').replace(/\r\n/g,'\n').trimStart();
 const lines=text.split('\n');
 if(lines[0]?.trimEnd()!=='\x60\x60\x60meta-bind-embed')return undefined;
 let i=1;
 while(i<lines.length&&!lines[i].trim())i++;
 if(lines[i]?.trimEnd()!=='[['+bodyContracts[type].body+']]')return undefined;
 i++;
 while(i<lines.length&&!lines[i].trim())i++;
 if(lines[i]?.trimEnd()!=='\x60\x60\x60')return undefined;
 return lines.slice(i+1).join('\n').trim();
}
