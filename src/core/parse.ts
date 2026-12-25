import { parseDocument } from 'yaml';
import { fail, record, type Note } from './model.js';
export function parseNote(path: string, source: string): Note {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (text.startsWith('---\n') && !match) fail('UNCLOSED_FRONTMATTER');
  if (!match) return { path, data: {}, body: text };
  const doc = parseDocument(match[1], { uniqueKeys: true, strict: true });
  if (doc.errors.length || doc.warnings.length) fail('INVALID_YAML');
  let data: unknown;
  try { data = doc.toJS({ maxAliasCount: 50 }); } catch { fail('INVALID_YAML'); }
  if (!record(data)) fail('INVALID_FRONTMATTER');
  const forbidden = (v: unknown): boolean => !!v && typeof v === 'object' &&
    Object.entries(v).some(([k, val]) => ['__proto__','prototype','constructor'].includes(k) || forbidden(val));
  try { if (forbidden(data)) fail('UNSAFE_YAML_KEY'); } catch { fail('UNSAFE_YAML_KEY'); }
  return { path, data, body: text.slice(match[0].length) };
}

