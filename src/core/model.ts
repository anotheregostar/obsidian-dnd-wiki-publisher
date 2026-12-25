export type Audience = 'players' | 'dm';
export type Metadata = Record<string, unknown>;
export interface VaultReader {
  list(): Promise<string[]>;
  read(path: string): Promise<Uint8Array>;
}
export interface Note { path: string; data: Metadata; body: string }
export interface AssetApproval { path: string; sha256: string }
export interface ProjectedNote extends Note {
  title: string; slug: string; assetApprovals: AssetApproval[];
}
export interface Diagnostic { code: string; severity: 'warning' | 'error' }
export class ExportError extends Error {
  constructor(public code: string) { super(code); this.name = 'ExportError'; }
}
export function fail(code: string): never { throw new ExportError(code); }
export function record(v: unknown): v is Metadata {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
export const array = (v: unknown): unknown[] => v == null ? [] : Array.isArray(v) ? v : [v];
export function safePath(p: string): string {
  if (!p || p.includes('\\') || /[:\x00-\x1f]/.test(p) || p.startsWith('/') ||
      p.split('/').some(s => !s || s === '.' || s === '..' || s.startsWith('.'))) fail('UNSAFE_PATH');
  return p;
}

