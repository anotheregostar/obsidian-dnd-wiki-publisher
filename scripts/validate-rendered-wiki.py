#!/usr/bin/env python3
"""Fail-closed checks for generated static deployment; does not read vault files."""
import argparse, json, hashlib, re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
HTML=re.compile(r'(?:n-[a-f0-9]{24}|index|search|sessions|saved)\.html')
ASSET=re.compile(r'assets/[a-f0-9]{64}\.(?:png|webp)')
STATIC=re.compile(r'[a-z][a-z0-9-]*\.(?:js|css)|version\.json|companion-manifest\.json|companion/[a-z0-9-]+/(?:catalog|bucket-(?:[0-9]|[12][0-9]|3[01])|note-n-[a-f0-9]{24})\.json|\.nojekyll')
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
def validate_companion(files,pages,version):
 # Optional release pack. Each small catalog, posting bucket and full note is
 # digest-bound to the approved public wiki revision and checked for safe routes.
 names={n for n in files if n.startswith('companion-') or n.startswith('companion/')}
 if not names:return
 if 'companion-manifest.json' not in names:raise SystemExit('Missing Companion manifest')
 manifest=json.loads(files['companion-manifest.json'].read_bytes())
 if manifest.get('schema')!=1 or version.get('audience')!='public-rendered-vault':raise SystemExit('Invalid Companion policy')
 if manifest['release']['vaultCommit']!=version['vaultCommit'] or manifest['release']['versionSha256']!=hashlib.sha256(files['version.json'].read_bytes()).hexdigest():raise SystemExit('Companion release mismatch')
 nav=json.loads(files['navigation-index.js'].read_text(encoding='utf-8-sig').split('=',1)[1].strip().removesuffix(';'))
 allowed={'npc','player','quest','event','location','item','faction','chapter','sessionsummary','longsummary','playersummary'}
 if manifest.get('catalogueVersion')==1:allowed|={'campaignhub','partydashboard'}
 routes={r['slug']:r for r in nav['routes'] if r['kind'] in allowed}
 expected={'companion-manifest.json'};seen=set();num=0;view_count=0
 def read_asset(meta,prefix):
  name=meta['file']
  if not name.startswith(prefix) or name in expected or name not in names or not STATIC.fullmatch(name):raise SystemExit('Unsafe Companion asset')
  expected.add(name);raw=files[name].read_bytes()
  if len(raw)!=meta['bytes'] or hashlib.sha256(raw).hexdigest()!=meta['sha256']:raise SystemExit('Companion asset checksum mismatch')
  if re.search(rb'1-Campaigns/|transcript_reference|transcript reference|beat_id|Final Transcript\.md|file://|obsidian://|[A-Za-z]:\\\\|github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{25,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',raw,re.I) or re.search(rb'\bDM [A-Z][a-z]+\b',raw):raise SystemExit('Sensitive Companion derivative data requires review')
  return json.loads(raw)
 for campaign,entry in manifest['campaigns'].items():
  prefix='companion/'+campaign.lower()+'/'
  if entry['catalog']['file']!=prefix+'catalog.json':raise SystemExit('Unexpected catalog route')
  data=read_asset(entry['catalog'],prefix)
  if data['schema']!=1 or data['release']!=manifest['release'] or data['campaigns']!=[campaign] or len(data['documents'])!=entry['documents']:raise SystemExit('Companion catalog scope mismatch')
  ids=set();directory=[];asset_names=set()
  for di,d in enumerate(data['documents']):
   r=routes.get(d['id'])
   if d['id'] in seen or not r or any(d[k]!=r[k] for k in ('campaign','kind','title')) or d['campaign']!=campaign:raise SystemExit('Unexpected Companion document')
   seen.add(d['id']);ids.add(d['id'])
   filename=prefix+'note-'+d['id']+'.json';asset_names.add(filename)
   full=read_asset(data['assets'][filename],prefix)
   if any(full[k]!=d[k] for k in ('id','title','kind','campaign','status','aliases','date')):raise SystemExit('Companion summary does not match note')
   if d.get('images') or d.get('renderers') or d.get('views'):raise SystemExit('Cold catalog unexpectedly includes artwork or full renderers')
   refs=pages[d['id']+'.html'].refs
   for image in full.get('images',[]):
    asset=image['asset']
    if not ASSET.fullmatch(asset) or asset not in files or ('src',asset) not in refs:raise SystemExit('Companion image is not an approved rendered asset')
   for renderer in full.get('renderers',[]):
    if (d['kind'] not in ('sessionsummary','longsummary','playersummary') and not (d['kind']=='player' and renderer['heading']=='Timeline Summary')) or (renderer['anchor'] is not None and renderer['anchor'] not in pages[d['id']+'.html'].ids):raise SystemExit('Invalid Companion renderer anchor')
    for rec in renderer['records']:
     if not isinstance(rec['title'],str) or not rec['title']:raise SystemExit('Invalid Companion render record')
     if any(link['id'] not in routes or ('href',link['id']+'.html') not in refs for link in rec.get('links',[])):raise SystemExit('Non-visible or missing Companion render link')
   if manifest.get('catalogueVersion')==1:
    views=full.get('views')
    if not isinstance(views,list) or not views:raise SystemExit('Missing Companion renderer catalogue')
    view_ids=set()
    for view in views:
     vid=view.get('id','');heading=view.get('heading','');records=view.get('records')
     if not re.fullmatch(r'(?:infobox|overview|heading-\d+|read-section-\d+)(?:-group-\d+)?',vid) or vid in view_ids or not heading or not records or view.get('format') not in ('attributes','text','cards','table','list','checklist','mixed','directory'):raise SystemExit('Invalid catalogue record')
     if view.get('anchor') is not None and view['anchor'] not in pages[d['id']+'.html'].ids:raise SystemExit('Missing catalogue anchor')
     view_ids.add(vid);view_count+=1
     for rec in records:
      if not rec.get('title') or not isinstance(rec.get('fields'),list) or not rec['fields']:raise SystemExit('Invalid catalogue row')
      for field in rec['fields']:
       if not isinstance(field.get('value'),str) or re.fullmatch(r'player(?: name| metadata)?|real name|session transcript|transcript(?: file| path| reference)?|source path|beat[_ ]id|record[_ ]id|evidence line',field.get('label',''),re.I):raise SystemExit('Sensitive or invalid catalogue field')
      if any(link['id'] not in routes or routes[link['id']]['campaign']!=campaign or ('href',link['id']+'.html') not in refs for link in rec.get('links',[])):raise SystemExit('Invalid catalogue source link')
   if d['kind'] in ('npc','player','faction','quest','item'):
    if any(full[k]!=d[k] for k in ('fields','summary')):raise SystemExit('Typed Companion metadata mismatch')
   elif d['fields'] or d['summary']:raise SystemExit('Catalog retains unnecessary narrative metadata')
   if any(section not in full['sections'] for section in d['sections']):raise SystemExit('Catalog section not present in full note')
   for si,section in enumerate(full['sections']):
    if section['anchor'] is not None and section['anchor'] not in pages[d['id']+'.html'].ids:raise SystemExit('Missing Companion section anchor')
    directory.append([di,si,int(bool(section.get('money'))),int(section['heading']=='Infobox')])
  if directory!=data['directory']:raise SystemExit('Companion section directory mismatch')
  if any(not all(e[k] in ids for k in ('source','from','to')) or e['campaign']!=campaign for e in data['relationships']):raise SystemExit('Non-visible Companion relationship')
  for i in range(32):
   filename=prefix+'bucket-'+str(i)+'.json';asset_names.add(filename);bucket=read_asset(data['assets'][filename],prefix)
   if any(not isinstance(post,list) or any(not isinstance(j,int) or j<0 or j>=len(directory)*2 for j in post) for post in bucket.values()):raise SystemExit('Invalid Companion search posting')
  if asset_names!=set(data['assets']):raise SystemExit('Unexpected Companion asset manifest entry')
  num+=len(ids)
 if manifest.get('catalogueVersion')==1 and view_count!=manifest.get('views'):raise SystemExit('Catalogue view count mismatch')
 if names!=expected or seen!=set(routes) or num!=manifest['documents']:raise SystemExit('Companion publication coverage mismatch')
 print('Companion: '+str(num)+' published player-facing notes, exact source anchors and segmented release integrity verified')
def main():
 p=argparse.ArgumentParser()
 p.add_argument('directory',type=Path);p.add_argument('--expected-vault-commit');p.add_argument('--max-bytes',type=int,default=850_000_000)
 a=p.parse_args();root=a.directory.resolve();files={};pages={};size=0
 for x in root.rglob('*'):
  if x.is_symlink():raise SystemExit('Symlink not allowed')
  if not x.is_file():continue
  rel=x.relative_to(root).as_posix()
  if not (HTML.fullmatch(rel) or ASSET.fullmatch(rel) or STATIC.fullmatch(rel)):raise SystemExit('Unexpected generated file '+rel)
  files[rel]=x;size+=x.stat().st_size
  if ASSET.fullmatch(rel):
   if hashlib.sha256(x.read_bytes()).hexdigest()!=x.stem:raise SystemExit('Asset hash mismatch '+rel)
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
 validate_companion(files,pages,version)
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
