#!/usr/bin/env python3
"""Create a version-bound validated Companion pack from a reviewed rendered wiki.

Private-only output by default; --include-in-public-site explicitly opts into
co-staging 399+ public derivative JSON assets with the existing public HTML.
No network, git writes, credentials, AI, private vault, or publication.
"""
import argparse, hashlib, json, pathlib, shutil, subprocess, sys, tempfile
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--release',required=True,type=pathlib.Path)
p.add_argument('--expected-vault-commit',required=True)
p.add_argument('--output',required=True,type=pathlib.Path)
p.add_argument('--include-in-public-site',action='store_true')
a=p.parse_args()
root=pathlib.Path(__file__).resolve().parent.parent
src=a.release.resolve(strict=True);dst=a.output.resolve()
if dst.exists() or dst==src or src in dst.parents:raise SystemExit('Output must be new and outside the input release')
def run(*args):subprocess.run(args,check=True,cwd=root)
validator=root/'scripts/validate-rendered-wiki.py'
if any(src.glob('companion*')):raise SystemExit('Input must be the clean rendered release before Companion packaging')
run(sys.executable,str(validator),str(src),'--expected-vault-commit',a.expected_vault_commit)
# Keep temporary validation output on the destination filesystem. Only rename a
# completely validated candidate into place; failures never leave a ready path.
dst.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='.obelisk-companion-',dir=dst.parent) as d:
    tmp=pathlib.Path(d);qa=tmp/'qa';stage=tmp/'site';private=tmp/'private'
    run(sys.executable,str(root/'scripts/build-demo-index.py'),'--release',str(src),'--expected-vault-commit',a.expected_vault_commit,'--output',str(qa))
    run(sys.executable,str(root/'scripts/scrub-player-index.py'),str(qa))
    run('node',str(root/'companion/package-release.mjs'),str(qa))
    manifest=json.loads((qa/'companion-manifest.json').read_bytes())
    public={k:manifest[k] for k in ('schema','catalogueVersion','views','release','documents','sections','relationships','excluded')}
    public['campaigns']={c:{'documents':entry['documents'],'catalog':entry['catalog']} for c,entry in manifest['campaigns'].items()}
    shutil.copytree(src,stage)
    (stage/'companion-manifest.json').write_text(json.dumps(public,separators=(',',':'))+'\n',encoding='utf8')
    shutil.copytree(qa/'companion',stage/'companion')
    run(sys.executable,str(validator),str(stage),'--expected-vault-commit',a.expected_vault_commit)
    if hashlib.sha256((stage/'version.json').read_bytes()).hexdigest()!=public['release']['versionSha256']:raise SystemExit('Staging revision mismatch')
    if a.include_in_public_site:
        stage.rename(dst)
    else:
        private.mkdir()
        shutil.copy2(stage/'companion-manifest.json',private/'companion-manifest.json')
        shutil.copytree(stage/'companion',private/'companion')
        private.rename(dst)
print('Validated '+('public co-stage (not published)' if a.include_in_public_site else 'private-only pack')+':',dst)
