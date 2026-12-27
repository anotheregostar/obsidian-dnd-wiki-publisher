#!/usr/bin/env python3
"""Create a read-only Companion index from an explicitly approved, rendered public release.

No vault access, no network, no AI, no evaluation of JavaScript. The caller supplies the
exact release vault commit. The published version file/hash binds the generated index.
"""
import argparse, hashlib, json, re, datetime
from pathlib import Path
from html.parser import HTMLParser
from collections import Counter

KINDS={'npc','player','quest','event','location','item','faction','chapter','sessionsummary','longsummary','playersummary','campaignhub','partydashboard'}
SLUG=re.compile(r'n-[a-f0-9]{24}\Z')
ANCHOR=re.compile(r'read-section-\d+\Z')
MEDIA=re.compile(r'assets/[a-f0-9]{64}\.(?:png|webp)\Z')
RELATED=re.compile(r'(n-[a-f0-9]{24})\.html\Z')
SHA=re.compile(r'[a-f0-9]{40}\Z')
VOID=set('area base br col embed hr img input link meta param source track wbr'.split())
BLOCK=set('p br li h1 h2 h3 h4 h5 h6 div section article aside tr td th summary dt dd details header figure figcaption blockquote'.split())
IGNORE=set('script style textarea option button select nav input svg canvas img'.split())
SKIP_CLASSES={'wiki-carousel','native-info-art','native-info-tabs','wiki-relationship-graph','reader-outline','reader-mobile-outline','reader-breadcrumb','reader-title','rel-web-toolbar','rel-web-canvas','rel-web-controls','rel-web-summary','rel-web-inspector','rel-web-legend','pc-tab-list','pc-tab-buttons','dm-only','wiki-hidden','private-content'}
PRIVATE_HEADING=re.compile(r'\b(?:DM[- ]only|Dungeon Master[- ]only|private notes|unrevealed secrets|GM[- ]only|Player Metadata|Session Transcript)\b',re.I)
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
    boxes=list(body.all(lambda x:'wiki-infobox' in x.classes()))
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
                value=safe_display(row);value=value[len(label):].lstrip(' :\n').strip() if value.startswith(label) else value
                if not value or label.lower()=='title':continue
                fields.append({'label':label[:80],'value':value[:2200]})
                for a in row.all(lambda n:n.tag=='a'):
                    m=RELATED.fullmatch(a.attrs.get('href',''))
                    if m and m[1] in allowed_ids:
                        link={'id':m[1],'label':clean(a.text())[:100]}
                        if link not in links:links.append(link)
        out.append({'title':title[:200],'fields':fields,'links':links[:24]})
    return out
def native_session_records(node,allowed_ids):
    # Adapt the published Dec 27 native widgets: one card per visible native
    # row, preserving labeled values and only links to approved route IDs.
    # Source/evidence UI fields are not supplied to the Companion.
    out=[]
    for entry in node.all(lambda n:n.tag=='details' and 'session-native-row' in n.classes()):
        head=next(entry.all(lambda n:'session-native-head' in n.classes()),None)
        if not head:continue
        scene=next(head.all(lambda n:'session-native-scene-title' in n.classes()),None)
        badge=next((clean(n.text()) for n in head.all(lambda n:'session-native-badge' in n.classes() or n.tag=='small')),'')
        if scene:
            title=clean(' '.join(x for x in scene.children if isinstance(x,str)))
        else:
            strong=next(head.all(lambda n:n.tag=='strong'),None)
            direct=clean(' '.join(x for x in head.children if isinstance(x,str)))
            title=clean(strong.text()) if strong else direct or clean(' '.join(n.text() for n in head.children if isinstance(n,Node) and 'session-native-badge' not in n.classes() and n.tag!='small'))
        title=title or 'Recorded entry'
        body=next(entry.all(lambda n:'session-native-body' in n.classes()),None)
        fields=[];links=[]
        def field(label,value):
            label=clean(label).rstrip(':');value=display_clean(value)
            if not label or not value or re.search(r'\b(?:source|reference|transcript|evidence|beat[_ ]id|record[_ ]id)\b',label,re.I):return
            row={'label':label[:100],'value':value[:2200]}
            if row not in fields:fields.append(row)
        if badge:field('Status' if badge.lower() in ('open','pending','unresolved','active','resolved','closed','completed') else 'Category',badge)
        def dive(n):
            if n.skip():return
            if n.classes()&{'session-native-fact','session-native-prose-fact'}:
                ch=[c for c in n.children if isinstance(c,Node)]
                if len(ch)>=2:
                    label=clean(ch[0].text())
                    if re.search(r'\b(?:source|reference|transcript|evidence|beat[_ ]id|record[_ ]id)\b',label,re.I):return
                    field(label,'\n\n'.join(safe_display(x) for x in ch[1:]))
                    for a in n.all(lambda x:x.tag=='a'):
                        m=RELATED.fullmatch(a.attrs.get('href',''))
                        if m and m[1] in allowed_ids:
                            link={'id':m[1],'label':clean(a.text())[:100]}
                            if link not in links:links.append(link)
                return
            if n.tag=='p':
                field('Summary',safe_display(n))
                for a in n.all(lambda x:x.tag=='a'):
                    m=RELATED.fullmatch(a.attrs.get('href',''))
                    if m and m[1] in allowed_ids:
                        link={'id':m[1],'label':clean(a.text())[:100]}
                        if link not in links:links.append(link)
                return
            for c in n.children:
                if isinstance(c,Node):dive(c)
        if body:dive(body)
        if not fields:field('Recorded content',head.text())
        if fields:out.append({'title':title[:200],'fields':fields,'links':links[:24]})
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
                paragraphs=[safe_display(x) for x in inner.children if isinstance(x,Node) and x.tag=='p' and not x.skip()]
                if paragraphs:fields.append({'label':'Summary','value':'\n\n'.join(paragraphs)[:2200]})
                details=next(inner.all(lambda n:'pc-scene-details' in n.classes()),None)
                if details:
                    for row in details.children:
                        if not isinstance(row,Node) or row.skip():continue
                        label=next((clean(x.text()).rstrip(':') for x in row.children if isinstance(x,Node) and x.tag=='strong'),'')
                        if label not in ('Location','Other characters','Related events'):continue
                        value=safe_display(row);value=value[len(label):].lstrip(' :\n').strip()
                        if value:fields.append({'label':label,'value':value[:1200]})
            links=[]
            for a in entry.all(lambda n:n.tag=='a'):
                m=RELATED.fullmatch(a.attrs.get('href',''))
                if m and m[1] in allowed_ids:
                    link={'id':m[1],'label':clean(a.text())[:100]}
                    if link not in links:links.append(link)
            out.append({'title':title[:200],'fields':fields,'links':links[:24]})
    return out
# Shared renderer catalogue: one exact source-bound view per visible section and
# additional subgroup for the party dashboard's recent-activity accordions.
# The same published HTML is the authority. No vault, transcript or executable JS.
CATALOGUE_SKIP={'dash-roster','dash-muted','dash-portrait','dash-banner-art','journal-more-show','journal-more-hide','pc-tab-list','pc-tab-buttons','npc-source-path','evidence-reference'}
CATALOGUE_SENSITIVE=re.compile(r'^(?:player(?: name| metadata)?|real name|session transcript|transcript(?: file| path| reference)?|source path|beat[_ ]id|record[_ ]id|evidence line)$',re.I)
def catalogue_skip(n):
    return n.skip() or bool(n.classes()&CATALOGUE_SKIP)
def safe_text(n):
    if catalogue_skip(n):return ''
    # A roster table exposes real-world player names on the website. Keep
    # character/class/race/level, never the Player column or portrait subtitle.
    if n.tag=='table':
        return ' '.join(' '.join(f['label']+': '+f['value'] for f in r['fields']) for r in catalogue_table(n,frozenset()))
    children=[safe_text(c) if isinstance(c,Node) else c for c in n.children]
    return clean(' '.join(x for x in children if x))
def display_clean(value):
    lines=[re.sub(r'[ \t]+',' ',line).strip() for line in str(value).replace('\r\n','\n').replace('\r','\n').split('\n')]
    out='\n'.join(lines).strip()
    out=re.sub(r'\n{3,}','\n\n',out)
    # Lists commonly wrap a <p> inside each <li>; keep the visible bullet
    # with its content, and do not duplicate an existing checklist glyph.
    out=re.sub(r'(?m)^•[ \t]*\n+(?=\S)','• ',out)
    out=re.sub(r'(?m)^• (?=[☐☑☒✓✔])','',out)
    out=re.sub(r'\n\n(?=• |[☐☑☒✓✔] )','\n',out)
    # HTML inline links must not introduce spaces before punctuation or possessives.
    out=re.sub(r' +([,.;:!?])',r'\1',out)
    return re.sub(r" +('s|’s)\b",r'\1',out)
def safe_display(n):
    # Do not flatten list items, paragraphs, line breaks, or labeled rows.
    # It uses the same explicit visibility/metadata exclusion as safe_text.
    def walk(x,depth=0):
        if catalogue_skip(x):return ''
        if x.tag=='br':return '\n'
        if x.tag=='table':
            return '\n\n'.join('\n'.join(f['label']+': '+f['value'] for f in r['fields']) for r in catalogue_table(x,frozenset()))
        if x.tag=='li':
            body=''.join(walk(c,depth+1) if isinstance(c,Node) else re.sub(r'\s+',' ',c) for c in x.children)
            return '\n• '+body.strip()+'\n'
        parts=''.join(walk(c,depth) if isinstance(c,Node) else re.sub(r'\s+',' ',c) for c in x.children)
        if x.tag in ('p','blockquote','div','section','article','aside','details','figure','header'):return '\n\n'+parts+'\n\n'
        if x.tag in ('summary','dt','dd','tr','ul','ol','dl','figcaption'):return '\n'+parts+'\n'
        return parts
    return display_clean(walk(n))
def dual_chunks(raw,limit=1500):
    # Chunk exactly like chunks() by flattened word count, retaining paragraph
    # boundaries from the original markup as a separate display string.
    tokens=list(re.finditer(r'\S+',raw));cur=[];formatted=[];size=0;prev_end=None
    for m in tokens:
        word=m.group(0)[:limit]
        if cur and size+len(word)+1>limit:
            yield ' '.join(cur),display_clean(''.join(formatted));cur=[];formatted=[];size=0;prev_end=None
        if prev_end is not None:
            gap=raw[prev_end:m.start()]
            formatted.append('\n\n' if gap.count('\n')>1 else '\n' if '\n' in gap else ' ')
        cur.append(word);formatted.append(word);size+=len(word)+1;prev_end=m.end()
    if cur:yield ' '.join(cur),display_clean(''.join(formatted))
def safe_nodes(n,pred):
    if catalogue_skip(n):return
    if pred(n):yield n
    for c in n.children:
        if isinstance(c,Node):yield from safe_nodes(c,pred)
def labelled(n,label):
    return next((safe_text(x) for x in safe_nodes(n,lambda x:label in x.classes())), '')
def safe_links(n,allowed_ids):
    links=[]
    for a in safe_nodes(n,lambda x:x.tag=='a'):
        m=RELATED.fullmatch(a.attrs.get('href',''))
        if m and m[1] in allowed_ids:
            row={'id':m[1],'label':safe_text(a)[:100]}
            if row not in links:links.append(row)
    return links[:40]
def cat_record(title,fields,links=()):
    # No arbitrary clipping of whole records; large values will be paged in
    # Discord into bounded field slices. Bound malformed/unexpected markup.
    values=[{'label':clean(str(k))[:100],'value':display_clean(str(v))} for k,v in fields if v and not CATALOGUE_SENSITIVE.fullmatch(clean(str(k)))]
    return {'title':clean(str(title))[:200] or 'Recorded entry','fields':values,'links':list(links)} if values else None
def catalogue_table(n,allowed_ids):
    rows=list(safe_nodes(n,lambda x:x.tag=='tr'))
    headers=[]
    for row in rows:
        hs=[safe_text(x) for x in row.children if isinstance(x,Node) and x.tag=='th']
        if hs and not headers:headers=hs;continue
        cells=[x for x in row.children if isinstance(x,Node) and x.tag in ('td','th') and not catalogue_skip(x)]
        if not cells:continue
        fields=[];links=[]
        for i,cell in enumerate(cells):
            label=headers[i] if i<len(headers) else f'Column {i+1}'
            if not label or CATALOGUE_SENSITIVE.fullmatch(label):continue
            value=safe_display(cell)
            if value:
                fields.append((label,value))
                for x in safe_links(cell,allowed_ids):
                    if x not in links:links.append(x)
        if fields:
            rec=cat_record(fields[0][1][:130],fields,links)
            if rec:yield rec
def catalogue_entry(n,allowed_ids):
    title=next((safe_text(x) for x in safe_nodes(n,lambda x:'session-entry-title' in x.classes())), '')
    if not title:
        title=next((safe_text(c) for c in n.children if isinstance(c,Node) and c.tag=='summary'), '')
    inner=next(safe_nodes(n,lambda x:'session-entry-inner' in x.classes()),None)
    fields=[]
    step=labelled(n,'session-entry-step') or labelled(n,'pc-relationship-status')
    if step:fields.append(('Recorded category / date',step))
    if inner:
        for child in inner.children:
            if not isinstance(child,Node) or catalogue_skip(child):continue
            label=next((safe_text(x).rstrip(':') for x in child.children if isinstance(x,Node) and x.tag=='strong'),'')
            if label and CATALOGUE_SENSITIVE.fullmatch(label):continue
            if 'entity-detail-grid' in child.classes():
                for ent in safe_nodes(child,lambda x:'entity-field' in x.classes()):
                    parts=[x for x in ent.children if isinstance(x,Node) and not catalogue_skip(x)]
                    if len(parts)>=2:fields.append((safe_text(parts[0]),'\n'.join(safe_display(x) for x in parts[1:])))
                continue
            value=safe_display(child)
            if label and value.startswith(label):value=value[len(label):].lstrip(' :')
            if value:fields.append((label or ('Summary' if child.tag=='p' else 'Details'),value))
    if not fields:
        value=safe_display(n);fields.append(('Recorded content',value))
    return cat_record(title,fields,safe_links(n,allowed_ids))
def dashboard_card(n,allowed_ids):
    cls=n.classes();fields=[];title=''
    if 'dash-session' in cls or 'dash-chapter' in cls:
        title=next((safe_text(x) for x in safe_nodes(n,lambda x:x.tag in ('h2','h3','h4'))),'')
        when=labelled(n,'dash-session-date')
        if when:fields.append(('Session date',when))
        for item in safe_nodes(n,lambda x:bool(x.classes()&{'dash-attendance','dash-extra','dash-chips','dash-journals'})):
            value=safe_display(item)
            if not value:continue
            label=next((safe_text(x) for x in item.children if isinstance(x,Node) and x.tag=='span'),'') or ('Linked notes' if 'dash-chips' in item.classes() else 'Related records')
            if CATALOGUE_SENSITIVE.fullmatch(label) or label.lower().startswith('players '):continue
            if value.startswith(label):value=value[len(label):].lstrip(' :')
            fields.append((label,value))
    elif 'dash-recent' in cls:
        head=next(safe_nodes(n,lambda x:'dash-recent-head' in x.classes()),None)
        if head:
            title=next((safe_text(a) for a in safe_nodes(head,lambda a:a.tag=='a')),'')
            small=next((safe_text(a) for a in safe_nodes(head,lambda a:a.tag=='small')),'')
            if small:fields.append(('Recorded date',small))
        desc=labelled(n,'dash-description')
        if desc:fields.append(('Description',desc))
        for item in safe_nodes(n,lambda x:'dash-extra' in x.classes()):
            label=next((safe_text(x) for x in item.children if isinstance(x,Node) and x.tag=='span'),'') or 'Details'
            value=safe_display(item)
            if value.startswith(label):value=value[len(label):].lstrip(' :')
            fields.append((label,value))
    return cat_record(title,fields,safe_links(n,allowed_ids))
def renderer_catalogue(body,route,allowed_ids,infobox,exact):
    views=[];stack=[];current=None;private=False;order=0
    def ensure(heading,anchor,fmt='text',key=None):
        nonlocal order
        key=key or anchor or 'overview'
        view=next((v for v in views if v['id']==key),None)
        if view:return view
        order+=1;view={'id':key,'heading':heading,'anchor':anchor,'format':fmt,'records':[],'order':order}
        views.append(view);return view
    def active():
        return current or ensure('Overview',None)
    def put(rec,fmt=None,view=None):
        if not rec:return
        v=view or active()
        if fmt and (v['format']=='text' or v['format']==fmt):v['format']=fmt
        elif fmt and v['format']!=fmt:v['format']='mixed'
        v['records'].append(rec)
    if infobox:
        v=ensure('Infobox',None,'attributes','infobox')
        for label,value in infobox.items():put(cat_record(label,[(label,value)]),'attributes',v)
    seen_exact=set()
    def walk(n):
        nonlocal current,private
        if catalogue_skip(n) or 'wiki-infobox' in n.classes():return
        if re.fullmatch(r'h[1-6]',n.tag):
            level=int(n.tag[1]);heading=safe_text(n)
            stack[:]=[x for x in stack if x[0]<level];stack.append((level,heading))
            private=any(PRIVATE_HEADING.search(x[1]) or CATALOGUE_SENSITIVE.fullmatch(x[1]) for x in stack)
            anchor=n.attrs.get('id','');anchor=anchor if ANCHOR.fullmatch(anchor) else None
            current=None if private else ensure(' / '.join(x[1] for x in stack),anchor,key=anchor or 'heading-'+str(len(views)+1))
            return
        if private:return
        cls=n.classes()
        if 'session-native-widget' in cls:
            records=native_session_records(n,allowed_ids)
            if records:
                for record in records:put(record,'cards')
                return
        # Use exact canonical PC scenes (not all scenes from the party).
        if route['kind']=='player' and 'session-entry-list' in cls and any(isinstance(c,Node) and 'pc-session-group' in c.classes() for c in n.children):
            for item in pc_timeline_records(n,allowed_ids):put(item,'cards')
            return
        if 'session-entry' in cls and n.tag=='details':
            # Existing session summary projections carry stable labeled fields.
            # Use them exactly when the current view matches. Otherwise generic
            # entry extraction handles all NPC, item, event, chapter, faction,
            # long-summary and player-summary row structures.
            v=active()
            r=next((x for x in exact if x['anchor']==v['anchor'] and x['heading']==v['heading']),None)
            if r:
                if v['id'] not in seen_exact:
                    for row in r['records']:put(row,'cards',v)
                    seen_exact.add(v['id'])
            else:put(catalogue_entry(n,allowed_ids),'cards')
            return
        if 'item-state-line' in cls:
            labelnode=next((x for x in n.children if isinstance(x,Node) and x.tag=='strong'),None)
            label=safe_text(labelnode).rstrip(':') if labelnode else ''
            if label:
                value=safe_display(n);value=value[len(safe_text(labelnode)):].lstrip(' :\n') if value.startswith(safe_text(labelnode)) else value
                put(cat_record(label,[(label,value)],safe_links(n,allowed_ids)),'attributes')
                return
        if n.tag=='table':
            for row in catalogue_table(n,allowed_ids):put(row,'table')
            return
        if 'dash-recent-group' in cls:
            parent=active();title=next((safe_text(c) for c in n.children if isinstance(c,Node) and c.tag=='summary'),'Recent records')
            title=re.sub(r'\s+\d+$','',title);v=ensure(parent['heading']+' / '+title,parent['anchor'],'cards',parent['id']+'-group-'+str(len(views)+1))
            for item in safe_nodes(n,lambda x:'dash-recent' in x.classes()):
                rec=dashboard_card(item,allowed_ids);put(rec,'cards',v);put(rec,'cards',parent)
            return
        if cls&{'dash-session','dash-chapter','dash-recent'}:
            put(dashboard_card(n,allowed_ids),'cards');return
        if 'session-card' in cls:
            title=labelled(n,'session-card-label');value=next((safe_display(x) for x in safe_nodes(n,lambda x:'session-card-value' in x.classes())),'')
            put(cat_record(title,[(title,value)],safe_links(n,allowed_ids)),'cards');return
        if cls&{'npc-relationship-card','pc-relationship-card','journal-moment','journal-quote','journal-next','entity-field'}:
            title=labelled(n,'npc-rel-head') or labelled(n,'pc-rel-head') or ('Recorded quote' if 'journal-quote' in cls else 'Recorded moment' if 'journal-moment' in cls else 'Recorded entry')
            put(cat_record(title,[('Recorded content',safe_display(n))],safe_links(n,allowed_ids)),'cards');return
        if n.tag in ('ol','ul'):
            for i,c in enumerate(n.children):
                if not isinstance(c,Node) or c.tag!='li' or catalogue_skip(c):continue
                status='Complete' if 'quest-objective-complete' in c.classes() else 'Open' if 'quest-objective-open' in c.classes() else ''
                value=safe_display(c);fields=[('Objective' if status else 'Recorded entry',value)]
                if status:fields.insert(0,('Status',status))
                put(cat_record(('Objective ' if status else 'Entry ')+str(len(active()['records'])+1),fields,safe_links(c,allowed_ids)),'checklist' if status else 'list')
            return
        if n.tag=='p' or n.tag=='blockquote':
            value=safe_display(n)
            if value:put(cat_record('Recorded text '+str(len(active()['records'])+1),[('Text',value)],safe_links(n,allowed_ids)),'text')
            return
        # Generic containers are traversed exactly once. Visible leaf text
        # (including callout/summary labels not wrapped in p) is retained.
        raw=clean(' '.join(c for c in n.children if isinstance(c,str)))
        if raw and n.tag not in ('summary',):put(cat_record('Recorded text '+str(len(active()['records'])+1),[('Text',raw)]),'text')
        for child in n.children:
            if isinstance(child,Node):walk(child)
    walk(body)
    # Parent headings with only subsections still offer the exact list of
    # child views, not a false claim of missing content.
    for v in views:
        if not v['records']:
            children=[x for x in views if x is not v and x['heading'].startswith(v['heading']+' / ') and x['records']]
            if children:
                v['format']='directory';v['records']=[cat_record(x['heading'].split(' / ')[-1],[('Renderer',x['heading']),('Recorded entries',str(len(x['records'])))]) for x in children]
    return [v for v in views if v['records']]

def page_record(route,html,root=None,allowed_ids=frozenset()):
    t=Tree();t.feed(html)
    bodies=list(t.root.all(lambda n:'reader-content' in n.classes()))
    check(len(bodies)==1,'Missing or ambiguous reader body '+route['slug'])
    b=bodies[0];title=route['title'];fields={};display_fields={};aliases=[];status='';summary=''
    for n in b.all(lambda n:'native-info-status' in n.classes()):
        status=clean(n.text());break
    for n in b.all(lambda n:'native-info-description' in n.classes()):
        summary=safe_display(n);break
    for n in b.all(lambda n:'native-info-row' in n.classes()):
        kids=[v for v in n.children if isinstance(v,Node)]
        if len(kids)<2:continue
        label=clean(kids[0].text());value=clean(' '.join(x.text() for x in kids[1:]))
        if not label or not value or PRIVATE_FIELD.search(label) or label in ('Quests','NPCs','Party members','Locations','Items','Factions','Events','Sessions'):continue
        fields.setdefault(label,value[:2000]);display_fields.setdefault(label,display_clean('\n'.join(safe_display(x) for x in kids[1:]))[:2000])
        if re.fullmatch(r'aliases?|other names|titles|known as',label,re.I):
            values=[clean(x.text()) for x in kids[1].all(lambda q:q.tag=='li')] or re.split(r'[,;]',value)
            aliases.extend(x.strip() for x in values if 2<=len(x.strip())<=90)
    if route['kind']=='item':
        for box in b.all(lambda x:'item-custody' in x.classes()):
            for row in [x for x in box.children if isinstance(x,Node) and 'item-state-line' in x.classes()]:
                labelnode=next((x for x in row.children if isinstance(x,Node) and x.tag=='strong'),None)
                if not labelnode:continue
                label=safe_text(labelnode).rstrip(':')
                if label not in ('Current Holder','Last Known Location','Attunement Status'):continue
                value=safe_display(row);value=value[len(safe_text(labelnode)):].lstrip(' :\n') if value.startswith(safe_text(labelnode)) else value
                if value:fields.setdefault(label,clean(value)[:2000]);display_fields.setdefault(label,value[:2000])
    # First names are candidates only for people, never for general objects.
    if route['kind'] in ('npc','player') and 1<len(title.split())<=4:aliases.append(title.split()[0])
    sections=[];renderers=[];headings=[];buf=[];display_buf=[];aid=None;private=False
    def flush():
        if not private:
            pretty_text=display_clean(''.join(display_buf))
            if pretty_text:
                name=' / '.join(h[1] for h in headings) or 'Overview'
                when=next((d for _,h in reversed(headings) if (d:=date_of(h))),None) or date_of(title)
                for piece,pretty in dual_chunks(pretty_text):
                    sections.append({'heading':name,'anchor':aid,'date':when,'text':piece,'display':pretty})
        buf.clear();display_buf.clear()
    def walk(n):
        nonlocal aid,private
        if catalogue_skip(n) or 'wiki-infobox' in n.classes():return
        if re.fullmatch(r'h[1-6]',n.tag):
            flush();level=int(n.tag[1]);heading=clean(n.text())
            headings[:]=[h for h in headings if h[0]<level];headings.append((level,heading))
            anchor=n.attrs.get('id','');aid=anchor if ANCHOR.fullmatch(anchor) else None
            private=any(PRIVATE_HEADING.search(h) for _,h in headings)
            return
        if not private and 'session-native-widget' in n.classes():
            records=native_session_records(n,allowed_ids)
            if records:
                name=' / '.join(h[1] for h in headings)
                renderers.append({'heading':name,'anchor':aid,'records':records})
                buf.append(' '.join(r['title']+' '+' '.join(f['label']+': '+f['value'] for f in r['fields']) for r in records))
                display_buf.append('\n\n'+'\n\n'.join(r['title']+'\n'+'\n'.join(f['label']+': '+f['value'] for f in r['fields']) for r in records)+'\n\n')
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
        if n.tag=='table':
            display_buf.append('\n\n'+safe_display(n)+'\n\n');return
        if n.tag in BLOCK:
            display_buf.append('\n\n' if n.tag in ('p','section','article','details','blockquote') else '\n' if n.tag in ('li','br','tr','dt','dd','summary','div') else ' ')
            if n.tag=='li':display_buf.append('• ')
        for c in n.children:
            if isinstance(c,str):display_buf.append(re.sub(r'\s+',' ',c))
            else:walk(c)
        if n.tag in BLOCK:
            display_buf.append('\n\n' if n.tag in ('p','section','article','details','blockquote') else '\n' if n.tag in ('li','br','tr','dt','dd','summary','div') else ' ')
    walk(b);flush()
    if status or summary or fields:
        text='\n'.join([('Recorded status: '+status+'.') if status else '',summary,*[k+': '+display_fields.get(k,v)+'.' for k,v in fields.items()]])
        for piece,pretty in reversed(list(dual_chunks(text))):sections.insert(0,{'heading':'Infobox','anchor':None,'date':None,'text':piece,'display':pretty})
    views=renderer_catalogue(b,route,allowed_ids,{**({'Status':status} if status else {}),**({'Overview':summary} if summary else {}),**display_fields},renderers)
    if route['kind'] in ('campaignhub','partydashboard'):
        # Dashboard portrait subtitles and Player column contain personal
        # identities. Index only privacy-projected catalogue rows, never
        # flattened dashboard text, including ordinary search.
        sections=[]
        for v in views:
            body='\n\n'.join(row['title']+'\n'+'\n'.join(x['label']+': '+x['value'] for x in row['fields']) for row in v['records'])
            for piece,pretty in dual_chunks(body):sections.append({'heading':v['heading'],'anchor':v['anchor'],'date':None,'text':piece,'display':pretty})
    check(bool(sections),'No rendered text '+route['slug'])
    return {'id':route['slug'],'title':title,'campaign':route['campaign'],'kind':route['kind'],'date':date_of(title),'aliases':sorted(set(aliases),key=str.casefold),'status':status,'summary':summary[:1800],'fields':fields,'displayFields':display_fields,'sections':sections,'images':rendered_images(b,root) if root is not None else [],'renderers':renderers,'views':views}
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
    docs=[];excluded=Counter();allowed_by_campaign={c:{r['slug'] for r in routes if r['kind'] in KINDS and r['campaign']==c} for c in {r['campaign'] for r in routes}}
    for r in routes:
        if r['kind'] not in KINDS:excluded[r['kind']]+=1;continue
        p=root/(r['slug']+'.html')
        check(not p.is_symlink(),'Symlink in rendered release');h=p.read_text(encoding='utf-8-sig')
        check(f'name="vault-commit" content="{expected}"' in h and ('Read-only wiki' in h or '<span class="reader-preview-badge">Public wiki · November 21, 2026</span>' in h),'Not reviewed public rendered page '+r['slug'])
        check('Page needs refinement' not in h and 'Renderer not implemented yet' not in h,'Unrendered page '+r['slug'])
        docs.append(page_record(r,h,root,allowed_by_campaign[r['campaign']]))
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
    manifest={'schema':1,'catalogueVersion':1,'views':sum(len(d['views']) for d in doc['documents']),'release':doc['release'],'file':'companion-index.json','sha256':digest(raw),'bytes':len(raw),'documents':len(doc['documents']),'sections':sum(len(d['sections']) for d in doc['documents']),'relationships':len(doc['relationships']),'excluded':doc['excluded']}
    (a.output/'companion-index.json').write_bytes(raw);(a.output/'companion-manifest.json').write_bytes(jbytes(manifest))
    print(json.dumps(manifest,indent=2))
if __name__=='__main__':main()
