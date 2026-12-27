#!/usr/bin/env python3
"""Fail-closed checks for generated static deployment; does not read vault files."""
import argparse, json, hashlib, re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
HTML=re.compile(r'(?:n-[a-f0-9]{24}|index|search|sessions|saved)\.html')
ASSET=re.compile(r'assets/[a-f0-9]{64}\.(?:png|webp)')
BRAND_KEYS=('monolith','archive','waystone','rune')
BRAND_FILES={f'branding/{icon}/{palette}/{name}.png' for icon in BRAND_KEYS for palette in BRAND_KEYS for name in ('app','glyph','favicon')}
STATIC=re.compile(r'[a-z][a-z0-9-]*\.(?:js|css)|version\.json|\.nojekyll')
class Page(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True); self.ids=set();self.refs=[]
 def handle_starttag(self,tag,attrs):
  for name,value in attrs:
   if value is None:continue
   if name=='id':
    if value in self.ids:raise ValueError('Duplicate id '+value)
    self.ids.add(value)
   elif name in ('href','src'):
    self.refs.append((name,value))
   elif name=='srcset':
    self.refs.extend(('src',part.strip().split(' ')[0]) for part in value.split(',') if part.strip())
def main():
 p=argparse.ArgumentParser()
 p.add_argument('directory',type=Path);p.add_argument('--expected-vault-commit');p.add_argument('--max-bytes',type=int,default=850_000_000)
 a=p.parse_args();root=a.directory.resolve();files={};pages={};size=0
 for x in root.rglob('*'):
  if x.is_symlink():raise SystemExit('Symlink not allowed')
  if not x.is_file():continue
  rel=x.relative_to(root).as_posix()
  if not (HTML.fullmatch(rel) or ASSET.fullmatch(rel) or STATIC.fullmatch(rel) or rel in BRAND_FILES):raise SystemExit('Unexpected generated file '+rel)
  files[rel]=x;size+=x.stat().st_size
  if ASSET.fullmatch(rel):
   if hashlib.sha256(x.read_bytes()).hexdigest()!=x.stem:raise SystemExit('Asset hash mismatch '+rel)
  elif rel in BRAND_FILES:
   if not x.read_bytes().startswith(b'\x89PNG\r\n\x1a\n'):raise SystemExit('Invalid brand PNG '+rel)
  elif HTML.fullmatch(rel):
   source=x.read_text(encoding='utf-8-sig')
   if 'Page needs refinement' in source or 'Renderer not implemented yet' in source:raise SystemExit('Blocked page '+rel)
   page=Page();page.feed(source);pages[rel]=page
 if size>a.max_bytes:raise SystemExit('Output size gate: '+str(size))
 required={'index.html','search.html','sessions.html','saved.html','site.css','version.json','.nojekyll'}
 if not required<=set(files):raise SystemExit('Missing files: '+repr(required-set(files)))
 version=json.loads(files['version.json'].read_text(encoding='utf-8-sig'))
 if a.expected_vault_commit and version.get('vaultCommit')!=a.expected_vault_commit:raise SystemExit('Vault commit mismatch')
 if version.get('htmlPages')!=len(pages):raise SystemExit('Version page count mismatch')
 if 'wiki-appearance.js' in files or BRAND_FILES.intersection(files):
  if not BRAND_FILES<=set(files) or 'wiki-appearance.js' not in files:raise SystemExit('Incomplete appearance assets')
 n=0;used=set()
 for page,parser in pages.items():
  for kind,ref in parser.refs:
   u=urlsplit(ref)
   if u.scheme or u.netloc:
    if kind!='href' or u.scheme not in ('https','http','mailto'):raise SystemExit('External resource '+ref)
    continue
   if u.query and not u.path:continue
   target=unquote(u.path) or page
   if target.startswith('/') or '\\' in target or any(part in ('..','.') for part in target.split('/')):raise SystemExit('Unsafe reference '+ref)
   if target not in files:raise SystemExit(f'Missing reference {page}: {ref}')
   if u.fragment and target in pages and unquote(u.fragment) not in pages[target].ids:raise SystemExit(f'Missing fragment {page}: {ref}')
   if ASSET.fullmatch(target):used.add(target)
   n+=1
 # Generated JS data may also reference portraits. Check only the known hashed paths.
 for rel,x in files.items():
  if rel.endswith(('.js','.css','.json')):
   for match in re.finditer(r'assets/[a-f0-9]{64}\.(?:png|webp)',x.read_text(encoding='utf-8-sig')):
    target=match.group()
    if target not in files:raise SystemExit('Missing generated asset '+target)
    used.add(target);n+=1
 assetfiles={x for x in files if ASSET.fullmatch(x)}
 if assetfiles-used:raise SystemExit('Unexpected unreferenced asset '+repr(assetfiles-used))
 print(json.dumps({'pages':len(pages),'localReferences':n,'assets':len(assetfiles),'bytes':size,'vaultCommit':version.get('vaultCommit'),'status':'passed'},indent=2))
if __name__=='__main__':main()
