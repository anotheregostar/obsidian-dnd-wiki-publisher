#!/usr/bin/env python3
"""Prepare a NEW validated render-only staging directory with Companion assets.
No git operation, network, AI, account access, or deployment. Existing release untouched.
"""
import argparse, json, pathlib, shutil, subprocess, sys, tempfile
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--release',required=True,type=pathlib.Path)
p.add_argument('--expected-vault-commit',required=True)
p.add_argument('--output',required=True,type=pathlib.Path)
a=p.parse_args()
root=pathlib.Path(__file__).resolve().parent.parent
src=a.release.resolve(strict=True);dst=a.output.resolve()
if dst.exists() or dst==src or src in dst.parents:raise SystemExit('Output must be a new directory outside the input release')
def run(*args):subprocess.run(args,check=True,cwd=root)
validator=root/'scripts/validate-rendered-wiki.py'
run(sys.executable,str(validator),str(src),'--expected-vault-commit',a.expected_vault_commit)
if any(src.glob('companion*')):raise SystemExit('Input must be the clean rendered release before Companion packaging')
with tempfile.TemporaryDirectory(prefix='obelisk-companion-') as d:
    run(sys.executable,str(root/'scripts/build-companion-index.py'),'--release',str(src),'--expected-vault-commit',a.expected_vault_commit,'--output',d)
    run('node',str(root/'companion/package-release.mjs'),d)
    # Copy the existing validated generated files byte-for-byte.
    shutil.copytree(src,dst)
    qa=json.loads((pathlib.Path(d)/'companion-manifest.json').read_bytes())
    public={k:qa[k] for k in ('schema','catalogueVersion','views','release','documents','sections','relationships','excluded')}
    public['campaigns']={c:{'documents':entry['documents'],'catalog':entry['catalog']} for c,entry in qa['campaigns'].items()}
    (dst/'companion-manifest.json').write_text(json.dumps(public,separators=(',',':'))+'\n',encoding='utf8')
    shutil.copytree(pathlib.Path(d)/'companion',dst/'companion')
    run(sys.executable,str(validator),str(dst),'--expected-vault-commit',a.expected_vault_commit)
print('Validated new staging directory:',dst)
