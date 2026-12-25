import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fail, record, type Audience, type ProjectedNote, type VaultReader, type Diagnostic } from './model.js';
export const hash = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
export class Assets {
  files = new Map<string, Uint8Array>();
  constructor(readonly vault: VaultReader, readonly paths: string[], readonly audience: Audience, readonly diagnostics: Diagnostic[]) {}
  async image(value: unknown, note: ProjectedNote): Promise<string | null> {
    if (value == null || value === '') return null;
    let raw = record(value) ? value.path : value;
    // A legacy unquoted [[file]] YAML value is a one-by-one nested array.
    // Accept only a single plain filename in the private canonical NPC scope.
    const legacyNpc=this.audience==='dm'&&String(note.data.type).toLowerCase()==='npc'&&note.path.split('/')[2]==='3 - NPC Summaries (Player Facing)';
    if(legacyNpc&&Array.isArray(raw)&&raw.length===1&&Array.isArray(raw[0])&&raw[0].length===1&&typeof raw[0][0]==='string'&&/^[^\/\\:\x00-\x1f\[\]]+\.(png|jpe?g|webp)$/i.test(raw[0][0])){
      raw=raw[0][0];this.diagnostics.push({code:'CORE_LEGACY_NPC_IMAGE_ARRAY',severity:'warning'});
    }
    if (typeof raw !== 'string') fail('INVALID_IMAGE_REFERENCE');
    const ref = raw.trim().replace(/^!?\[\[/,'').replace(/\]\]$/,'').split('|')[0];
    if (/[:\\\x00-\x1f]/.test(ref) || ref.startsWith('/') || ref.split('/').includes('..')) fail('UNSAFE_ASSET');
    const relative = path.posix.join(path.posix.dirname(note.path),ref);
    let candidates = this.paths.filter(p => p === relative);
    if (!candidates.length) candidates = this.paths.filter(p => p === ref);
    if (!candidates.length) candidates = this.paths.filter(p => path.posix.basename(p) === ref);
    if(candidates.length>1&&this.audience==='dm'&&!ref.includes('/')&&String(note.data.type).toLowerCase()==='quest'&&note.path.split('/')[2]==='4 - Quests'){
      // Quest artwork belongs to its typed asset folder, not the identically
      // named Location illustration. Explicit full paths retain precedence.
      const typed=candidates.filter(p=>p==='z-Assets/Quests/'+ref);
      if(typed.length===1&&candidates.every(p=>p==='z-Assets/Quests/'+ref||p==='z-Assets/Locations/'+ref)){
        candidates=typed;this.diagnostics.push({code:'CORE_QUEST_ASSET_FOLDER_MATCH',severity:'warning'});
      }
    }
    if (candidates.length > 1) fail('AMBIGUOUS_ASSET');
    if(!candidates.length&&legacyNpc&&!ref.includes('/')){
      const folded=this.paths.filter(p=>p.startsWith('z-Assets/NPC Portraits/')&&p.slice('z-Assets/NPC Portraits/'.length).toLowerCase()===ref.toLowerCase());
      if(folded.length>1)fail('AMBIGUOUS_ASSET');
      if(folded.length===1){candidates=folded;this.diagnostics.push({code:'CORE_NPC_ASSET_CASE_MATCH',severity:'warning'});}
    }
    if(!candidates.length&&this.audience==='dm'&&String(note.data.type).toLowerCase()==='location'&&note.path.split('/')[2]==='5 - Locations'&&!ref.includes('/')){
      const folded=this.paths.filter(p=>p.startsWith('z-Assets/Locations/')&&p.slice('z-Assets/Locations/'.length).toLowerCase()===ref.toLowerCase());
      if(folded.length>1)fail('AMBIGUOUS_ASSET');
      if(folded.length===1){candidates=folded;this.diagnostics.push({code:'CORE_LOCATION_ASSET_CASE_MATCH',severity:'warning'});}
    }
    const source = candidates[0];
    if (!source) { this.diagnostics.push({code:'MISSING_ASSET',severity:'warning'}); return null; }
    const approval = note.assetApprovals.find(a => a.path === source);
    if (this.audience === 'players' && !approval) return null;
    // A committed item image has the misspelling ".wepb" but PNG bytes.
    // Narrow compatibility for the isolated DM preview only; validate both
    // magic bytes and decoder format, never broaden player approval rules.
    const legacyItemPng=this.audience==='dm'&&String(note.data.type).toLowerCase()==='item'&&/\.wepb$/i.test(source);
    if (!/\.(png|jpe?g|webp)$/i.test(source)&&!legacyItemPng) fail('UNSUPPORTED_ASSET');
    const original = await this.vault.read(source);
    if(legacyItemPng&&Buffer.from(original.subarray(0,8)).toString('hex')!=='89504e470d0a1a0a')fail('UNSUPPORTED_ASSET');
    if (approval && hash(original) !== approval.sha256) fail('ASSET_APPROVAL_STALE');
    let bytes: Buffer;
    try {
      // Large campaign maps are a DM-preview-only case. The general/player
      // 32MP cap remains unchanged; cap location inputs at 50MP and downscale
      // only oversized maps to a bounded browser-friendly preview.
      const mapPreview=this.audience==='dm'&&String(note.data.type).toLowerCase()==='location';
      const input = sharp(original,{limitInputPixels:mapPreview?50_000_000:32_000_000,animated:true});
      const metadata = await input.metadata();
      if(legacyItemPng&&metadata.format!=='png')fail('IMAGE_DECODE_FAILED');
      if(legacyItemPng)this.diagnostics.push({code:'ITEM_LEGACY_PNG_EXTENSION',severity:'warning'});
      if ((metadata.pages ?? 1) > 1) fail('ANIMATED_IMAGE_UNSUPPORTED');
      const pipeline=input.rotate();
      if(mapPreview&&(metadata.width??0)*(metadata.height??0)>32_000_000){
       pipeline.resize({width:3200,height:3200,fit:'inside',withoutEnlargement:true});
       this.diagnostics.push({code:'MAP_PREVIEW_RESIZED',severity:'warning'});
      }
      bytes = await pipeline.png({compressionLevel:9}).toBuffer();
    } catch(e) { if (e instanceof Error && e.message === 'ANIMATED_IMAGE_UNSUPPORTED') throw e; fail('IMAGE_DECODE_FAILED'); }
    const output = 'assets/' + hash(bytes) + '.png';
    this.files.set(output,bytes);
    return output;
  }
}

