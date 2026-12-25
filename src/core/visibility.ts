import { isDmSummary, isPlayerJournal, summaryKind, summaryTitle } from './summaries.js';
import { isPlayerSourceOnly } from './inventory.js';
import { structuralBody } from './templates.js';
import { basename,linkTarget } from './chronology.js';
import { createHash } from 'node:crypto';
import { fail, record, safePath, type Audience, type Note, type ProjectedNote, type Diagnostic, type Metadata, type AssetApproval } from './model.js';
const names = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.some(s => typeof s !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s))) fail('INVALID_FIELD_POLICY');
  return v as string[];
};
function keys(v: Metadata, allowed: string[]) {
  if (Object.keys(v).some(k => !allowed.includes(k))) fail('UNSUPPORTED_POLICY');
}
export function project(note: Note, audience: Audience, diagnostics: Diagnostic[]): ProjectedNote | null {
  // Publication approval never converts a known private source/helper into a player page.
  if (audience==='players' && isPlayerSourceOnly(note)) return null;
  const policy = note.data.wiki;
  if (policy !== undefined && !record(policy)) fail('INVALID_POLICY');
  const wiki = (policy ?? {}) as Metadata;
  keys(wiki, ['visibility','hidden_fields','player']);
  const visibility = wiki.visibility;
  if (visibility !== undefined && (typeof visibility !== 'string' || !['players','dm','hidden'].includes(visibility))) fail('INVALID_VISIBILITY');
  const hidden = wiki.hidden_fields === undefined ? [] : names(wiki.hidden_fields);
  if (visibility === 'hidden' || (audience === 'players' && visibility !== 'players')) return null;
  if (audience === 'dm') {
    if (visibility === undefined) diagnostics.push({code:'UNCLASSIFIED_DM_NOTE',severity:'warning'});
    const data = structuredClone(note.data); delete data.wiki;
    // A self-link in an item name is an Obsidian authoring convention, not
    // literal display text. Other aliases or non-self links are not inferred.
    const itemName=String(data.name??data.title??basename(note.path));
    const itemRef=linkTarget(itemName);
    const cleanItem=String(data.type).toLowerCase()==='item'&&/^\[\[[^\]\n]+\]\]$/.test(itemName.trim())&&[basename(note.path),note.path,note.path.replace(/\.md$/i,'')].includes(itemRef)?basename(note.path):itemName;
    const selfChapter=['chapter','event'].includes(String(data.type).toLowerCase())&&/^\[\[[^\]\n]+\]\]$/.test(itemName.trim())&&[basename(note.path),note.path,note.path.replace(/\.md$/i,'')].includes(itemRef);
    const chapterTitle=selfChapter?(itemName.trim().slice(2,-2).split('|')[1]??basename(note.path)):itemName;
    const title = isPlayerJournal(note)||isDmSummary(note) ? note.path.split('/').pop()!.replace(/\.md$/i,'') : summaryKind(note) ? summaryTitle(note) : String(data.type).toLowerCase()==='item' ? cleanItem : ['chapter','event'].includes(String(data.type).toLowerCase()) ? chapterTitle : String(data.name ?? data.title ?? note.path.split('/').pop()!.replace(/\.md$/i,''));
    const slug = 'n-' + createHash('sha256').update(note.path).digest('hex').slice(0,24);
    return { ...note, data, title, slug, assetApprovals: [] };
  }
  if (!record(wiki.player)) fail('PLAYER_REVIEW_REQUIRED');
  const p = wiki.player;
  keys(p, ['title','slug','fields','body','assets']);
  if (typeof p.title !== 'string' || !p.title.trim() || /[\[\]<>\r\n]/.test(p.title)) fail('INVALID_PUBLIC_TITLE');
  if (typeof p.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug) ||
      ['index','assets','site','search'].includes(p.slug)) fail('INVALID_PUBLIC_SLUG');
  const fields = names(p.fields);
  if (fields.some(f => ['wiki','__proto__','constructor','prototype'].includes(f))) fail('INVALID_FIELD_POLICY');
  if (p.body !== undefined && typeof p.body !== 'boolean') fail('INVALID_BODY_POLICY');
  const approvals: AssetApproval[] = [];
  if (p.assets !== undefined) {
    if (!Array.isArray(p.assets)) fail('INVALID_ASSET_POLICY');
    for (const a of p.assets) {
      if (!record(a)) fail('INVALID_ASSET_POLICY');
      keys(a, ['path','sha256']);
      if (typeof a.path !== 'string' || typeof a.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(a.sha256)) fail('INVALID_ASSET_POLICY');
      approvals.push({path:safePath(a.path),sha256:a.sha256});
    }
  }
  const data: Metadata = {};
  for (const f of fields) if (!hidden.includes(f) && Object.hasOwn(note.data,f)) data[f] = structuredClone(note.data[f]);
  // Render dispatch is structural, not published metadata; a hidden dispatch key is not overridden.
  if (hidden.includes('type') || hidden.includes('template')) fail('HIDDEN_RENDER_DISPATCH');
  data.type = note.data.type; data.template = note.data.template;
  // All displayed identities use the explicitly reviewed title.
  data.name = p.title; data.title = p.title; data.npc_name = p.title;
  delete data.aliases;
  const body = structuralBody(note) ?? (p.body === true ? note.body : '');
  return {...note,data,body,title:p.title,slug:p.slug,assetApprovals:approvals};
}


