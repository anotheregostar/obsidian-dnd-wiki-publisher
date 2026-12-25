"""Package the explicitly approved current rendered preview only.
No raw vault reads, no git operations, no network, no public upload.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
from datetime import datetime, timezone
import argparse, hashlib, json, re, shutil

p=argparse.ArgumentParser()
p.add_argument('--confirm-public-all-rendered',action='store_true',required=True)
p.add_argument('--source-commit',required=True)
p.add_argument('--input',required=True)
p.add_argument('--output',required=True)
args=p.parse_args()
root=Path(__file__).resolve().parent.parent
parent=(root/'.local/core-preview').resolve(strict=True)
src=Path(args.input).resolve(strict=True)
out=Path(args.output).resolve()
assert src.parent==parent and out.parent==parent and src!=out, 'Use two distinct isolated preview directories'
assert not out.exists(), 'Output must be a new directory'
assert args.source_commit=='4fab8666b508890bf90e8065b8de85611a88470f', 'This release approval applies to the exact reviewed vault snapshot'
asset_root=src/'assets'
assert asset_root.is_dir() and not asset_root.is_symlink()
root_pages={f.name:f for f in src.glob('*.html') if f.is_file() and not f.is_symlink()}
special={'index.html','search.html','sessions.html','saved.html'}
routes={x for x in root_pages if re.fullmatch(r'n-[a-f0-9]{24}\.html',x)}
assert len(routes)==328 and set(root_pages)==routes|special
js_css={'site.css','carousel.js','infobox.js','navigation-index.js','navigation.js','search-index.js','web-navigation.js'}
assets={f'assets/{f.name}':f for f in asset_root.iterdir() if f.is_file() and not f.is_symlink() and re.fullmatch(r'[a-f0-9]{64}\.png',f.name)}
assert len(assets)==196 and len(list(asset_root.iterdir()))==196
sources={**root_pages,**{n:src/n for n in js_css},**assets}
assert len(sources)==535
assert all(f.is_file() and not f.is_symlink() and src in f.resolve().parents for f in sources.values())
# The directory/index themselves must describe precisely the approved routes.
nav=json.loads((src/'navigation-index.js').read_text(encoding='utf8').split('=',1)[1].strip().removesuffix(';'))
search=json.loads((src/'search-index.js').read_text(encoding='utf8').split('=',1)[1].strip().removesuffix(';'))
assert {r['slug']+'.html' for r in nav['routes']}==routes and len(nav['routes'])==328
assert {r['slug']+'.html' for r in search}==routes and len(search)==328
assert sum(1 for r in nav['routes'] if r['kind']=='dmsummary')==17
class Scan(HTMLParser):
    def __init__(self): super().__init__(); self.ids=[]; self.refs=[]
    def handle_starttag(self,t,attrs):
        d=dict(attrs)
        if 'id' in d:self.ids.append(d['id'])
        for k in ('href','src'):
            if k in d:self.refs.append(d[k])
scans={}
transformed={}
# Avoid accidental publication of secret-looking credential strings, without printing matches.
credentials=re.compile(r'github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{25,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----')
for name in sorted(root_pages):
    h=sources[name].read_text(encoding='utf8')
    assert not credentials.search(h), f'Credential-like string requires review in {name}'
    assert h.count('<span class="reader-preview-badge">Private DM preview</span>')==1,name
    updated=h.replace('<span class="reader-preview-badge">Private DM preview</span>','<span class="reader-preview-badge">Public wiki · Vault 4fab866</span>',1)
    updated=updated.replace('<span class="reader-state reader-state-rendered">Compatibility preview</span>','<span class="reader-state reader-state-rendered">Read-only wiki</span>',1)
    updated=updated.replace('<p>Explore the campaign records in a private compatibility preview.</p>','<p>Explore the campaign records in a read-only wiki.</p>',1)
    updated=updated.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="robots" content="noindex"><meta name="vault-commit" content="'+args.source_commit+'">',1)
    s=Scan();s.feed(updated);assert len(s.ids)==len(set(s.ids)),name
    scans[name]=s;transformed[name]=updated.encode('utf8')
refs=0
for name,s in scans.items():
    for ref in s.refs:
        u=urlsplit(ref);assert not u.scheme and not u.netloc and not u.path.startswith('/'),(name,'nonlocal reference')
        dest=unquote(u.path) or name
        assert dest in sources,(name,dest)
        if u.fragment: assert dest in scans and unquote(u.fragment) in scans[dest].ids,(name,dest,'fragment')
        refs+=1
for name in js_css:
    assert not credentials.search(sources[name].read_text(encoding='utf8')),f'Credential-like string requires review in {name}'
nav['scope']='public-rendered-'+nav['scope'].removeprefix('private-preview-')
transformed['navigation-index.js']=('globalThis.__WIKI_NAV='+json.dumps(nav,ensure_ascii=True,separators=(',',':')).replace('<','\\u003c')+';\n').encode()
assert sum(f.stat().st_size for f in sources.values())<1_000_000_000,'GitHub Pages size limit'
out.mkdir();(out/'assets').mkdir()
for name,f in sources.items():
    target=out/name
    if name in transformed:target.write_bytes(transformed[name])
    else:shutil.copyfile(f,target)
(out/'.nojekyll').touch()
version={'vaultCommit':args.source_commit,'notes':328,'dmSummaries':17,'htmlPages':332,'audience':'public-rendered-vault','builtAt':datetime.now(timezone.utc).isoformat()}
(out/'version.json').write_text(json.dumps(version,indent=2)+'\n',encoding='utf8')
manifest={**version,'validReferences':refs,'files':[]}
for f in sorted(out.rglob('*')):
    if f.is_file():
        manifest['files'].append({'name':f.relative_to(out).as_posix(),'bytes':f.stat().st_size,'sha256':hashlib.sha256(f.read_bytes()).hexdigest()})
assert len(manifest['files'])==537
(out.parent/(out.name+'-manifest.json')).write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
print(json.dumps({**version,'files':len(manifest['files']),'bytes':sum(f['bytes'] for f in manifest['files']),'references':refs},indent=2))
