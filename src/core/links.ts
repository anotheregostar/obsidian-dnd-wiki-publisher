import path from 'node:path';
import { array, fail, type Note, type ProjectedNote, type Diagnostic } from './model.js';
export class Resolver {
  constructor(readonly notes: Note[], readonly visible: Map<string,ProjectedNote>, readonly diagnostics: Diagnostic[]) {}
  find(target: string, from: string,privatePartyAliases=false): ProjectedNote | undefined {
    let t = target.replace(/\.md$/i,'');
    if (!t) return this.visible.get(from);
    if (t.includes('\\') || t.startsWith('/') || t.split('/').includes('..') || /[:\x00-\x1f]/.test(t)) fail('UNSAFE_LINK');
    const noext = (s:string) => s.replace(/\.md$/i,'');
    const relative = path.posix.join(path.posix.dirname(from),t);
    let matches = this.notes.filter(n => noext(n.path) === relative);
    if (!matches.length) matches = this.notes.filter(n => noext(n.path) === t);
    // A canonical filename takes precedence over aliases on auxiliary notes.
    // Stop at the first nonempty tier, including duplicate/hidden matches:
    // ambiguity must not be resolved by falling through to a visible alias.
    if (!matches.length) {
      matches = this.notes.filter(n => noext(path.posix.basename(n.path)) === t);
      // Identical filenames in different campaigns are legitimate. Use the
      // caller's explicitly consistent campaign identity only when exactly one
      // exact basename exists there. Same-campaign and alias-only ties stay ambiguous.
      if(matches.length>1){
        const origin=this.notes.find(n=>n.path===from);
        const campaign=origin?.data.campaign;
        const coherent=(n:Note)=>typeof n.data.campaign==='string'&&n.path.split('/')[0]==='1-Campaigns'&&n.path.split('/')[1]===n.data.campaign;
        if(origin&&coherent(origin)&&matches.every(coherent)){
          const local=matches.filter(n=>n.data.campaign===campaign);
          if(local.length===1)matches=local;
        }
      }
    }
    if (!matches.length) {
      matches = this.notes.filter(n => array(n.data.aliases).includes(t));
      if(privatePartyAliases&&matches.length>1){
        const origin=this.notes.find(n=>n.path===from),campaign=origin?.data.campaign;
        const canonical=matches.filter(n=>{
          const parts=n.path.split('/');
          return typeof campaign==='string'&&n.data.campaign===campaign&&parts.length===4&&parts[0]==='1-Campaigns'&&parts[1]===campaign&&parts[2]==='2 - The Party'&&['player','pc'].includes(String(n.data.type).toLowerCase());
        });
        if(canonical.length===1&&origin?.path.split('/')[1]===campaign){
          const primary=canonical[0],actor=noext(path.posix.basename(primary.path));
          const helpersMatch=matches.every(n=>{
            if(n===primary)return true;
            const p=n.path.split('/');
            if(p[0]!=='1-Campaigns'||p[1]!==campaign||p[2]!=='2 - The Party')return false;
            return (p[3]==='Backstories'&&p.length===6&&p[4]===actor&&[undefined,'playerbu'].includes(n.data.type as string|undefined))
              ||(p[3]==='Character Embeds'&&p.length===5&&n.data.type==='playerembed'&&[actor+' Embeds.md',actor+' Test.md'].includes(p[4]));
          });
          if(helpersMatch){
            this.diagnostics.push({code:'CORE_CANONICAL_PARTY_ALIAS',severity:'warning'});
            matches=canonical; // a hidden canonical actor still returns unavailable
          }
        }
      }
    }
    if (!matches.length) matches = this.notes.filter(n => noext(n.path).toLowerCase() === t.toLowerCase() || noext(path.posix.basename(n.path)).toLowerCase() === t.toLowerCase());
    if (matches.length > 1) fail('AMBIGUOUS_LINK');
    const result = matches[0] && this.visible.get(matches[0].path);
    if (!result) this.diagnostics.push({code:'UNAVAILABLE_LINK',severity:'warning'});
    return result;
  }
}

