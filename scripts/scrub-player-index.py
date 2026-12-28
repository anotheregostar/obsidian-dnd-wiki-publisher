"""Privacy-project the approved rendered public index only; no network or raw transcript access."""
import collections,hashlib,json,re,sys,pathlib
p=pathlib.Path(sys.argv[1]);f=p/'companion-index.json';j=json.loads(f.read_bytes());counts=collections.Counter()
path=re.compile(r'1-Campaigns/(?:Waterdeep|Candlekeep)/\d+ - Session Summaries/\d{4}-\d\d-\d\d/Transcript/(?:Waterdeep|Candlekeep) \d{4}-\d\d-\d\d Final Transcript\.md(?::L\d+(?:-L?\d+)?)?',re.I)
refs=re.compile(r'(?:Recorded )?transcript reference:\s*L\d+(?:\s*[-–]\s*L?\d+)?(?:\s*[,;]\s*L\d+(?:\s*[-–]\s*L?\d+)?)*',re.I)
def clean(o):
 if isinstance(o,dict):return {k:clean(v) for k,v in o.items()}
 if isinstance(o,list):
  return [v for v in map(clean,o) if not(isinstance(v,dict) and set(v)=={'label','value'} and not v['value'].strip())]
 if isinstance(o,str):
  for k,pat,rep in [('metadata_label',re.compile(r'\bDM [A-Z][a-z]+\b'),'Game master'),('private_source_path',path,''),('transcript_line_metadata',refs,'')]:
   o,n=pat.subn(rep,o);counts[k]+=n
 return o
j=clean(j)
raw=(json.dumps(j,ensure_ascii=False,separators=(',',':'))+'\n').encode();f.write_bytes(raw)
m=p/'companion-manifest.json';man=json.loads(m.read_bytes());man.update(sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw));m.write_text(json.dumps(man,separators=(',',':'))+'\n')
# Fail closed instead of silently retaining unfamiliar evidence paths/identity labels.
if re.search(rb'\bDM [A-Z][a-z]+\b',raw):raise SystemExit('Unredacted game master name')
if re.search(rb'1-Campaigns/|transcript_reference|transcript reference|beat_id|Final Transcript\.md|file://|obsidian://|[A-Za-z]:\\\\|github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{25,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',raw,re.I):raise SystemExit('Potential private source path, raw evidence or credential remains')
print(dict(counts))
