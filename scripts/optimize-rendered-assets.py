#!/usr/bin/env python3
"""Optimize a rendered wiki snapshot, never the source vault. Fresh output only."""
import argparse, hashlib, io, json, os, re, shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
ASSET=re.compile(r'assets/[a-f0-9]{64}\.(?:png|webp)')
BRAND_KEYS=('monolith','archive','waystone','rune')
BRAND_FILES={f'branding/{icon}/{palette}/{name}.png' for icon in BRAND_KEYS for palette in BRAND_KEYS for name in ('app','glyph','favicon')}
ALLOWED=re.compile(r'(?:n-[a-f0-9]{24}|index|search|sessions|saved)\.html|[a-z][a-z0-9-]*\.(?:js|css)|version\.json|\.nojekyll')
def digest(data): return hashlib.sha256(data).hexdigest()
def main():
 p=argparse.ArgumentParser()
 p.add_argument('source',type=Path);p.add_argument('output',type=Path);p.add_argument('--report',type=Path,required=True)
 a=p.parse_args();src=a.source.resolve();out=a.output.resolve();report=a.report.resolve()
 if out.exists() or out==src or src in out.parents or out in src.parents or out in report.parents or src in report.parents:raise SystemExit('Use a fresh separate output and report path.')
 if not (src/'index.html').is_file() or not (src/'version.json').is_file():raise SystemExit('Rendered wiki snapshot required.')
 files=[];assets=[];text={};branding={}
 for path in sorted(src.rglob('*')):
  rel=path.relative_to(src).as_posix()
  if rel=='.git' or rel.startswith('.git/'):continue
  if path.is_symlink():raise SystemExit('Symlinks not allowed: '+rel)
  if not path.is_file():continue
  if ASSET.fullmatch(rel):assets.append(rel)
  elif rel in BRAND_FILES:
   data=path.read_bytes()
   if not data.startswith(b'\x89PNG\r\n\x1a\n'):raise SystemExit('Invalid brand PNG '+rel)
   branding[rel]=data
  elif ALLOWED.fullmatch(rel):files.append(rel);text[rel]=path.read_bytes()
  else:raise SystemExit('Unexpected file: '+rel)
 if branding or "wiki-appearance.js" in text:
  if set(branding)!=BRAND_FILES or "wiki-appearance.js" not in text:raise SystemExit("Incomplete appearance assets")
 # Mark every asset appearing in a location note as detail-sensitive. Large
 # location maps use lossless encoding at unchanged dimensions.
 location_assets=set();refs=set()
 for rel,b in text.items():
  s=b.decode('utf-8')
  hits=set(ASSET.findall(s));refs|=hits
  if rel.endswith('.html') and '<span class="reader-eyebrow">Locations</span>' in s:location_assets|=hits
 if not refs<=set(assets):raise SystemExit('Missing source assets: '+repr(refs-set(assets)))
 # All assets should already be reachable from the generated output.
 if set(assets)-refs:raise SystemExit('Unexpected unreferenced assets: '+repr(set(assets)-refs))
 def optimize(rel):
  original=(src/rel).read_bytes()
  if digest(original)!=Path(rel).stem:raise ValueError('Asset digest mismatch '+rel)
  with Image.open(io.BytesIO(original)) as raw:
   raw.load()
   if getattr(raw,'n_frames',1)!=1:raise ValueError('Animated asset '+rel)
   oldsize=raw.size
   if raw.format=='WEBP' and Path(rel).suffix=='.webp':
    return rel,rel,original,{'from':rel,'to':rel,'before':len(original),'after':len(original),'oldDimensions':list(oldsize),'newDimensions':list(oldsize),'mode':'retained-webp','locationDetail':rel in location_assets,'mapLossless':False}
   if raw.format!='PNG' or Path(rel).suffix!='.png':raise ValueError('Asset format mismatch '+rel)
   # Pixel-exact, lossless for high-detail maps and images with transparency.
   # All existing artwork dimensions preserved within the generous bounds.
   is_location=rel in location_assets
   detailed_map=is_location and max(raw.size)>=2000
   alpha='A' in raw.getbands() or 'transparency' in raw.info
   im=raw.convert('RGBA' if alpha else 'RGB')
   # Preserve rendered dimensions; high-detail maps and alpha remain lossless.
   buf=io.BytesIO()
   lossless=detailed_map or alpha
   im.save(buf,'WEBP',lossless=lossless,quality=100 if lossless else (92 if is_location else 88),method=6,exact=True)
   enc=buf.getvalue()
   if len(enc)>=len(original):
    enc=original;newrel=rel;mode='retained'
   else:
    newrel='assets/'+digest(enc)+'.webp';mode='lossless' if lossless else 'webp'
   with Image.open(io.BytesIO(enc)) as check:
    check.load()
    if mode=='lossless' and im.size==oldsize and check.convert(im.mode).tobytes()!=im.tobytes():raise ValueError('Lossless pixel mismatch '+rel)
    if check.size!=(oldsize if mode=='retained' else im.size):raise ValueError('Dimensions mismatch '+rel)
   return rel,newrel,enc,{'from':rel,'to':newrel,'before':len(original),'after':len(enc),'oldDimensions':list(oldsize),'newDimensions':list(oldsize if mode=='retained' else im.size),'mode':mode,'locationDetail':is_location,'mapLossless':detailed_map}
 out.mkdir();(out/'assets').mkdir()
 for rel,b in branding.items():
  target=out/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b)
 mapping={};stats=[]
 with ThreadPoolExecutor(max_workers=min(4,os.cpu_count() or 1)) as pool:
  for old,new,enc,stat in pool.map(optimize,assets):
   mapping[old]=new;stats.append(stat);target=out/new
   if target.exists():
    if digest(target.read_bytes())!=digest(enc):raise ValueError('Asset collision')
   else:target.write_bytes(enc)
 for rel,b in text.items():
  s=b.decode('utf-8');updated=ASSET.sub(lambda m:mapping[m.group()],s)
  (out/rel).write_bytes(updated.encode('utf-8'))
  assert updated==ASSET.sub(lambda m:mapping[m.group()],s)
 # Validate every reference and ensure no unused artifacts.
 allout=set(x.relative_to(out).as_posix() for x in out.rglob('*') if x.is_file())
 for rel in files:
  s=(out/rel).read_text(encoding='utf-8')
  for hit in ASSET.findall(s):
   if hit not in allout:raise ValueError('Missing optimized asset: '+hit)
 before=sum(len(b) for b in branding.values())+sum(len(b) for b in text.values())+sum(r['before'] for r in stats)
 after=sum(x.stat().st_size for x in out.rglob('*') if x.is_file())
 result={'sourceVersion':json.loads((src/'version.json').read_text()),'beforeBytes':before,'afterBytes':after,'assetBeforeBytes':sum(r['before'] for r in stats),'assetAfterBytes':sum(x.stat().st_size for x in (out/'assets').iterdir()),'reductionPercent':round((1-after/before)*100,2),'sourceAssets':len(assets),'outputAssets':len(list((out/'assets').iterdir())),'htmlPages':sum(x.endswith('.html') for x in files),'detailAssets':len(location_assets),'losslessMaps':sum(r['mapLossless'] for r in stats),'assets':stats}
 report.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
 print(json.dumps({k:v for k,v in result.items() if k!='assets'},indent=2))
if __name__=='__main__':main()
