import json,os,re
from html.parser import HTMLParser
B=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
exec(open(B+'launch/xai_rsc.py').read())
VOID={'br','img','meta','link','input','hr','source','wbr','area','base','col','embed','track'}
class N:
    def __init__(s,t,a,p): s.tag=t; s.a=a; s.kids=[]; s.p=p
    @property
    def cls(s): return s.a.get('class') or ''
    def text(s):
        out=[]
        def w(n):
            if isinstance(n,str): out.append(n); return
            if n.tag in('style','script','svg') : return
            if n.tag=='br': out.append(' ')
            for k in n.kids: w(k)
            if n.tag in('p','div','li','h1','h2','h3','h4','figcaption'): out.append(' ')
        w(s); return re.sub(r'\s+',' ',''.join(out)).strip()
    def all(s,f):
        for k in s.kids:
            if isinstance(k,N):
                if f(k): yield k
                yield from k.all(f)
    def els(s): return [k for k in s.kids if isinstance(k,N)]
class P(HTMLParser):
    def __init__(s): super().__init__(); s.root=s.cur=N('root',{},None)
    def handle_starttag(s,t,a):
        n=N(t,dict(a),s.cur); s.cur.kids.append(n)
        if t not in VOID: s.cur=n
    def handle_startendtag(s,t,a): s.cur.kids.append(N(t,dict(a),s.cur))
    def handle_endtag(s,t):
        c=s.cur
        while c.p and c.tag!=t: c=c.p
        if c.p: s.cur=c.p
    def handle_data(s,d): s.cur.kids.append(d)
def svgtext(fig):
    return [re.sub(r'\s+',' ',''.join(x for x in _strings(t))).strip() for t in fig.all(lambda n:n.tag=='text')]
def _strings(n):
    for k in n.kids:
        if isinstance(k,str): yield k
        else: yield from _strings(k)
def figure(f,rsc):
    cap=next(f.all(lambda n:n.tag=='figcaption'),None); cap=cap.text() if cap else ''
    tables=list(f.all(lambda n:n.tag=='table'))
    grids=[d for d in f.all(lambda n:n.tag=='div' and 'grid-cols-[minmax(0,1.5fr)' in n.cls)]
    if tables:
        rows=[' | '.join(c.text() for c in tr.els()) for tr in tables[0].all(lambda n:n.tag=='tr')]
        extra=[p.text() for p in f.all(lambda n:n.tag=='p')]
        return 'table',' ; '.join(rows+extra+([cap] if cap else []))
    if grids:
        rows=[' | '.join((c.text() or 'Benchmark') for c in g.els()) for g in grids]
        note=[d.text() for d in f.all(lambda n:n.tag=='div' and 'text-secondary flex text-xs' in n.cls)]
        return 'table',' ; '.join(rows+note+([cap] if cap else []))
    if '"tabs":' in rsc and 'GDPval' in cap:
        i=rsc.index('"tabs":')+7; tabs,_=json.JSONDecoder().raw_decode(rsc[i:])
        parts=[f"{t['label']} ({t['heading']}; {t['yAxisTitle']}): "+', '.join(f"{b['label']} ({b['effort']}) {b['score']}" for b in t['bars']) for t in tabs]
        return 'chart',cap+' '+' ; '.join(parts)
    if 'Token efficiency' in cap: return 'chart','Token efficiency avg. output tokens per SWE Bench Pro task. '+cap
    s=f.text(); sv=[x for x in svgtext(f) if x]
    return 'chart',' '.join(x for x in [s,('Chart labels and values: '+' / '.join(sv)) if sv else ''] if x)
def split(path,url,model):
    html=open(path).read(); p=P(); p.feed(html); rsc=payload(path)
    h1=next(p.root.all(lambda n:n.tag=='h1'))
    blocks=[('headline',h1.text())]; skipped=[]
    prose=next(p.root.all(lambda n:n.tag=='div' and 'prose' in n.cls.split()))
    sub=next((x for x in p.root.all(lambda n:n.tag=='p' and 'text-lg' in n.cls and 'mt-6' in n.cls)),None)
    if sub: blocks.append(('subhead',sub.text()))
    def walk(n):
        for k in n.els():
            t=k.tag
            if t in('h2','h3','h4'): blocks.append(('subhead',k.text()))
            elif t=='p':
                if k.text(): blocks.append(('footnote' if k.text().startswith(('Note:','*')) else 'paragraph',k.text()))
            elif t in('ul','ol'): blocks.extend(('bullet',li.text()) for li in k.els())
            elif t=='blockquote': blocks.append(('quote',k.text()))
            elif t=='figure': blocks.append(figure(k,rsc))
            elif t=='table': blocks.append(('table',' ; '.join(' | '.join(c.text() for c in tr.els()) for tr in k.all(lambda n:n.tag=='tr'))))
            elif t in('pre','style','script','button','svg','video'): skipped.append(k.text()[:100])
            elif next(k.all(lambda n:n.tag in('p','h2','h3','h4','ul','figure','table')),None): walk(k)
            elif k.text(): skipped.append(k.text()[:200])
    walk(prose)
    UI={'Try it now','Create API key','Console','Create an API key','docs.x.ai','Read the docs','Outline a 5-slide quarterly business review','Q3 Business Review','Revenue, margins, pipeline — and where we invest next','Draft the deck'}
    blocks=[b for i,b in enumerate(blocks) if not (b[0]=='paragraph' and b[1] in UI) and not (i and b==blocks[i-1])]
    return [{"model":model,"url":url,"order":i+1,"kind":a,"text":b} for i,(a,b) in enumerate(blocks) if b],skipped
out=[]
for slug,model in [('grok-build-0-1','Grok Build 0.1'),('grok-4-5','Grok 4.5'),('grok-4-6','Grok 4.6'),('grok-4-7','Grok 4.7')]:
    b,sk=split(B+f'launch/xai_raw/news_{slug}.html',f'https://x.ai/news/{slug}',model)
    out+=b
    print('=====',model,len(b))
    for x in b: print(x['order'],x['kind'],x['text'])
    print('--- SKIPPED',sk)
open(B+'launch/xai_blocks.jsonl','w').write(''.join(json.dumps(x,ensure_ascii=False)+'\n' for x in out))
