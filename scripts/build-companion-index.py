#!/usr/bin/env python3
"""Create a read-only Companion index from an explicitly approved, rendered public release.

No vault access, no network, no AI, no evaluation of JavaScript. The caller supplies the
exact release vault commit. The published version file/hash binds the generated index.
"""
import argparse, hashlib, json, re, datetime
from pathlib import Path
from html.parser import HTMLParser
from collections import Counter

KINDS={'npc','player','quest','event','location','item','faction','chapter','sessionsummary','longsummary','playersummary'}
SLUG=re.compile(r'n-[a-f0-9]{24}\Z')
ANCHOR=re.compile(r'read-section-\d+\Z')
MEDIA=re.compile(r'assets/[a-f0-9]{64}\.(?:png|webp)\Z')
RELATED=re.compile(r'(n-[a-f0-9]{24})\.html\Z')
SHA=re.compile(r'[a-f0-9]{40}\Z')
VOID=set('area base br col embed hr img input link meta param source track wbr'.split())
BLOCK=set('p br li h1 h2 h3 h4 h5 h6 div section article aside tr td th summary dt dd details header figure figcaption blockquote'.split())
IGNORE=set('script style textarea option button select nav input svg canvas img'.split())
SKIP_CLASSES={'wiki-carousel','native-info-art','native-info-tabs','wiki-relationship-graph','reader-outline','reader-mobile-outline','reader-breadcrumb','reader-title','rel-web-toolbar','rel-web-canvas','rel-web-controls','rel-web-summary','rel-web-inspector','rel-web-legend','pc-tab-list','pc-tab-buttons','dm-only','wiki-hidden','private-content'}
PRIVATE_HEADING=re.compile(r'\b(?:DM[- ]only|Dungeon Master[- ]only|private notes|unrevealed secrets|GM[- ]only)\b',re.I)
PRIVATE_FIELD=re.compile(r'^(?:player|player name|dm notes|private notes|source path|transcript(?: file| path)?)$',re.I)
DATE_ISO=re.compile(r'\b(\d{4}-\d{2}-\d{2})\b')
DATE_LONG=re.compile(r'\b([A-Z][a-z]+ \d{1,2}, \d{4})\b')
def check(cond,msg):
    if not cond: raise ValueError(msg)
def clean(s): return re.sub(r'\s+',' ',s).strip()
def digest(b): return hashlib.sha256(b).hexdigest()
def jbytes(x): return (json.dumps(x,ensure_ascii=False,separators=(',',':'))+'\n').encode()
def date_of(s):
    m=DATE_ISO.search(s)
    if m:
        try:return datetime.date.fromisoformat(m[1]).isoformat()
        except ValueError:pass
    m=DATE_LONG.search(s)
    if m:
        try:return datetime.datetime.strptime(m[1],'%B %d, %Y').date().isoformat()
        except ValueError:pass
    return None
class Node:
    def __init__(self,tag='',attrs=None): self.tag=tag;self.attrs=dict(attrs or []);self.children=[]
    def classes(self):return set(self.attrs.get('class','').split())
    def skip(self):
        return self.tag in IGNORE or bool(self.classes()&SKIP_CLASSES) or self.attrs.get('data-visibility') in ('dm','hidden','private') or self.attrs.get('data-audience') in ('dm','hidden','private')
    def text(self):
        if self.skip(): return ''
        parts=[]
        for c in self.children:
            if isinstance(c,str):parts.append(c)
            else:
                t=c.text()
                if t:parts.append((' '+t+' ') if c.tag in BLOCK else t)
        return ''.join(parts)
    def all(self,pred):
        if self.skip(): return
        if pred(self):yield self
        for c in self.children:
            if not isinstance(c,str):yield from c.all(pred)
class Tree(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.root=Node();self.stack=[self.root]
    def handle_starttag(self,t,a):
        n=Node(t,a);self.stack[-1].children.append(n)
        if t not in VOID:self.stack.append(n)
    def handle_startendtag(self,t,a):self.handle_starttag(t,a);self.handle_endtag(t)
    def handle_endtag(self,t):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==t:self.stack=self.stack[:i];break
    def handle_data(self,d):self.stack[-1].children.append(d)
def js_data(path,assignment):
    raw=path.read_text(encoding='utf-8-sig').strip()
    check(raw.startswith(assignment+'=') and raw.endswith(';'),'Unexpected index wrapper: '+path.name)
    return json.loads(raw[len(assignment)+1:-1])
def chunks(text,limit=1500):
    words=text.split()
    cur=[];size=0
    for word in words:
        if len(word)>limit:word=word[:limit]
        if cur and size+len(word)+1>limit:
            yield ' '.join(cur);cur=[];size=0
        cur.append(word);size+=len(word)+1
    if cur:yield ' '.join(cur)
def media_nodes(node):
    # Unlike Node.all, this intentionally enters the approved rendered artwork
    # container, but never enters explicit DM/hidden/private content or UI controls.
    if node.tag in ('script','style','button','nav','svg','canvas') or node.classes()&{'dm-only','wiki-hidden','private-content','carousel-thumbnails','carousel-controls'} or node.attrs.get('data-visibility') in ('dm','hidden','private') or node.attrs.get('data-audience') in ('dm','hidden','private'):return
    yield node
    for child in node.children:
        if isinstance(child,Node):yield from media_nodes(child)
def rendered_images(body,root):
    out=[];seen=set()
    boxes=[x for x in body.children if isinstance(x,Node) and 'wiki-infobox' in x.classes()]
    for n in (node for box in boxes for node in media_nodes(box)):
        if 'native-info-art' not in n.classes():continue
        slides=[x for x in media_nodes(n) if 'carousel-slide' in x.classes()]
        for block in slides or [n]:
            caption=next((clean(x.text()) for x in media_nodes(block) if x.tag=='figcaption'),'')
            for image in media_nodes(block):
                if image.tag!='img':continue
                src=image.attrs.get('src','')
                if not MEDIA.fullmatch(src) or src in seen:continue
                asset=root/src
                check(asset.is_file() and not asset.is_symlink(),'Missing approved image asset '+src)
                check(digest(asset.read_bytes())==Path(src).stem,'Approved image hash mismatch '+src)
                seen.add(src);out.append({'asset':src,'caption':caption[:180] or 'Campaign illustration'})
    return out
def rendered_records(node,allowed_ids):
    out=[]
    for entry in node.all(lambda n:'session-entry' in n.classes() and n.tag=='details'):
        title=next((clean(x.text()) for x in entry.all(lambda n:'session-entry-title' in n.classes())),'')
        if not title:continue
        fields=[];links=[]
        inner=next(entry.all(lambda n:'session-entry-inner' in n.classes()),None)
        if inner:
            for row in inner.children:
                if not isinstance(row,Node) or row.skip():continue
                label=next((clean(x.text()).rstrip(':') for x in row.children if isinstance(x,Node) and x.tag=='strong'),'')
                if not label or PRIVATE_FIELD.search(label) or re.search(r'(?:transcript|source path|beat_id|record id|evidence line)',label,re.I):continue
                value=clean(row.text());value=value[len(label):].lstrip(' :').strip() if value.startswith(label) else value
                if not value or label.lower()=='title':continue
                fields.append({'label':label[:80],'value':value[:2200]})
                for a in row.all(lambda n:n.tag=='a'):
                    m=RELATED.fullmatch(a.attrs.get('href',''))
                    if m and m[1] in allowed_ids:
                        link={'id':m[1],'label':clean(a.text())[:100]}
                        if link not in links:links.append(link)
        out.append({'title':title[:200],'fields':fields,'links':links[:24]})
    return out
def pc_timeline_records(node,allowed_ids):
    # Only the actual canonical PC renderer's visible session groups and scene
    # rows. Never synthesize participation from a general session summary.
    out=[]
    for group in node.all(lambda n:n.tag=='details' and 'pc-session-group' in n.classes()):
        heading=next((clean(c.text()) for c in group.children if isinstance(c,Node) and c.tag=='summary'),'')
        date=date_of(heading)
        if not date:continue
        for entry in group.all(lambda n:n.tag=='details' and 'pc-timeline-scene' in n.classes()):
            title=next((clean(x.text()) for x in entry.all(lambda n:'session-entry-title' in n.classes())),'')
            category=next((clean(x.text()) for x in entry.all(lambda n:'pc-relationship-status' in n.classes())),'')
            if not title:continue
            fields=[{'label':'Session','value':date}]
            if category:fields.append({'label':'Category','value':category[:80]})
            inner=next(entry.all(lambda n:'session-entry-inner' in n.classes()),None)
            if inner:
                paragraphs=[clean(x.text()) for x in inner.children if isinstance(x,Node) and x.tag=='p' and not x.skip()]
                if paragraphs:fields.append({'label':'Summary','value':' '.join(paragraphs)[:2200]})
                details=next(inner.all(lambda n:'pc-scene-details' in n.classes()),None)
                if details:
                    for row in details.children:
                        if not isinstance(row,Node) or row.skip():continue
                        label=next((clean(x.text()).rstrip(':') for x in row.children if isinstance(x,Node) and x.tag=='strong'),'')
                        if label not in ('Location','Other characters','Related events'):continue
                        value=clean(row.text());value=value[len(label):].lstrip(' :').strip()
                        if value:fields.append({'label':label,'value':value[:1200]})
            links=[]
            for a in entry.all(lambda n:n.tag=='a'):
                m=RELATED.fullmatch(a.attrs.get('href',''))
                if m and m[1] in allowed_ids:
                    link={'id':m[1],'label':clean(a.text())[:100]}
                    if link not in links:links.append(link)
            out.append({'title':title[:200],'fields':fields,'links':links[:24]})
    return out
def page_record(route,html,root=None,allowed_ids=frozenset()):
    t=Tree();t.feed(html)
    bodies=list(t.root.all(lambda n:'reader-content' in n.classes()))
    check(len(bodies)==1,'Missing or ambiguous reader body '+route['slug'])
    b=bodies[0];title=route['title'];fields={};aliases=[];status='';summary=''
    for n in b.all(lambda n:'native-info-status' in n.classes()):
        status=clean(n.text());break
    for n in b.all(lambda n:'native-info-description' in n.classes()):
        summary=clean(n.text());break
    for n in b.all(lambda n:'native-info-row' in n.classes()):
        kids=[v for v in n.children if isinstance(v,Node)]
        if len(kids)<2:continue
        label=clean(kids[0].text());value=clean(' '.join(x.text() for x in kids[1:]))
        if not label or not value or PRIVATE_FIELD.search(label) or label in ('Quests','NPCs','Party members','Locations','Items','Factions','Events','Sessions'):continue
        fields.setdefault(label,value[:2000])
        if re.fullmatch(r'aliases?|other names|titles|known as',label,re.I):
            values=[clean(x.text()) for x in kids[1].all(lambda q:q.tag=='li')] or re.split(r'[,;]',value)
            aliases.extend(x.strip() for x in values if 2<=len(x.strip())<=90)
    # First names are candidates only for people, never for general objects.
    if route['kind'] in ('npc','player') and 1<len(title.split())<=4:aliases.append(title.split()[0])
    sections=[];renderers=[];headings=[];buf=[];aid=None;private=False
    def flush():
        if not private:
            txt=clean(' '.join(buf))
            if txt:
                name=' / '.join(h[1] for h in headings) or 'Overview'
                when=next((d for _,h in reversed(headings) if (d:=date_of(h))),None) or date_of(title)
                for i,piece in enumerate(chunks(txt)):
                    sections.append({'heading':name,'anchor':aid,'date':when,'text':piece})
        buf.clear()
    def walk(n):
        nonlocal aid,private
        if n.skip() or 'wiki-infobox' in n.classes():return
        if re.fullmatch(r'h[1-6]',n.tag):
            flush();level=int(n.tag[1]);heading=clean(n.text())
            headings[:]=[h for h in headings if h[0]<level];headings.append((level,heading))
            anchor=n.attrs.get('id','');aid=anchor if ANCHOR.fullmatch(anchor) else None
            private=any(PRIVATE_HEADING.search(h) for _,h in headings)
            return
        if not private and route['kind']=='sessionsummary' and 'session-entry-list' in n.classes():
            name=' / '.join(h[1] for h in headings)
            if re.search(r'Chronological Session Timeline|Key Events|Session Highlights|Quest Updates|Items and Loot|NPCs and Other Entities|Locations|Faction Changes|Unresolved Threads|Clues, Mysteries|Decisions & Consequences',name,re.I):
                records=rendered_records(n,allowed_ids)
                if records:renderers.append({'heading':name,'anchor':aid,'records':records})
        if not private and route['kind']=='player' and 'session-entry-list' in n.classes() and any(isinstance(c,Node) and 'pc-session-group' in c.classes() for c in n.children):
            name=' / '.join(h[1] for h in headings)
            if name=='Timeline Summary':
                records=pc_timeline_records(n,allowed_ids)
                if records:renderers.append({'heading':name,'anchor':aid,'records':records})
        # Text inside a list/table remains readable with explicit block boundaries.
        if n.tag in BLOCK:buf.append(' ')
        for c in n.children:
            if isinstance(c,str):buf.append(c)
            else:walk(c)
        if n.tag in BLOCK:buf.append(' ')
    walk(b);flush()
    if status or summary or fields:
        text=clean(' '.join([('Recorded status: '+status+'.') if status else '',summary,*[k+': '+v+'.' for k,v in fields.items()]]))
        for piece in reversed(list(chunks(text))):sections.insert(0,{'heading':'Infobox','anchor':None,'date':None,'text':piece})
    check(bool(sections),'No rendered text '+route['slug'])
    return {'id':route['slug'],'title':title,'campaign':route['campaign'],'kind':route['kind'],'date':date_of(title),'aliases':sorted(set(aliases),key=str.casefold),'status':status,'summary':summary[:1800],'fields':fields,'sections':sections,'images':rendered_images(b,root) if root is not None else [],'renderers':renderers}
def build(root,expected):
    root=Path(root).resolve();vr=(root/'version.json').read_bytes();v=json.loads(vr)
    check(v.get('audience')=='public-rendered-vault','Only an approved public-rendered release is accepted')
    check(SHA.fullmatch(expected) and v.get('vaultCommit')==expected,'Unexpected vault revision')
    nav=js_data(root/'navigation-index.js','globalThis.__WIKI_NAV');search=js_data(root/'search-index.js','globalThis.__WIKI_SEARCH')
    check(str(nav.get('scope','')).startswith('public-rendered-'),'Not a public navigation index')
    routes=nav['routes'];ids=[r['slug'] for r in routes]
    check(len(set(ids))==len(ids)==v['notes'] and all(SLUG.fullmatch(i) for i in ids),'Route count mismatch')
    check(set(ids)=={r['slug'] for r in search} and len(search)==len(ids),'Search/navigation mismatch')
    check(set(ids)=={p.stem for p in root.glob('n-*.html')},'Rendered route files mismatch')
    check(sum(r['kind']=='dmsummary' for r in routes)==v['dmSummaries'],'DM summary count mismatch')
    docs=[];excluded=Counter();allowed_ids={r['slug'] for r in routes if r['kind'] in KINDS}
    for r in routes:
        if r['kind'] not in KINDS:excluded[r['kind']]+=1;continue
        p=root/(r['slug']+'.html')
        check(not p.is_symlink(),'Symlink in rendered release');h=p.read_text(encoding='utf-8-sig')
        check(f'name="vault-commit" content="{expected}"' in h and 'Read-only wiki' in h,'Not reviewed public rendered page '+r['slug'])
        check('Page needs refinement' not in h and 'Renderer not implemented yet' not in h,'Unrendered page '+r['slug'])
        docs.append(page_record(r,h,root,allowed_ids))
    docs.sort(key=lambda x:(x['campaign'],x['kind'],x['title'].casefold(),x['id']))
    allowed={d['id']:d for d in docs};relationships=[]
    graphfile=root/'relationship-data.js'
    if graphfile.exists():
        for c,g in js_data(graphfile,'window.CampaignRelationshipData').items():
            for i in g['views']['current']:
                e=g['edges'][i];a=e.get('source');b=e.get('target');source=e.get('sourceRoute','').removesuffix('.html')
                if e.get('type') in ('reference','party_peer') or not all(z in allowed and allowed[z]['campaign']==c for z in (a,b,source)):continue
                relationships.append({'campaign':c,'from':a,'to':b,'source':source,'type':e['type'],'status':e.get('status',''),'description':e.get('description','')[:900],'date':date_of(e.get('date',''))})
    # Graph status is directional. Do not add reverse edges or imply an interaction changed status.
    rels={json.dumps(e,sort_keys=True):e for e in relationships}
    return {'schema':1,'release':{'vaultCommit':expected,'versionSha256':digest(vr),'builtAt':v.get('builtAt'),'rendererCommit':v.get('rendererCommit')},'campaigns':sorted(set(d['campaign'] for d in docs)),'documents':docs,'relationships':list(rels.values()),'excluded':dict(excluded)}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--release',type=Path,required=True);p.add_argument('--expected-vault-commit',required=True);p.add_argument('--output',type=Path,required=True)
    a=p.parse_args();doc=build(a.release,a.expected_vault_commit)
    # Only write the two named artifacts. No files are written into a vault or published site.
    a.output.mkdir(parents=True,exist_ok=True)
    raw=jbytes(doc)
    manifest={'schema':1,'release':doc['release'],'file':'companion-index.json','sha256':digest(raw),'bytes':len(raw),'documents':len(doc['documents']),'sections':sum(len(d['sections']) for d in doc['documents']),'relationships':len(doc['relationships']),'excluded':doc['excluded']}
    (a.output/'companion-index.json').write_bytes(raw);(a.output/'companion-manifest.json').write_bytes(jbytes(manifest))
    print(json.dumps(manifest,indent=2))
if __name__=='__main__':main()
