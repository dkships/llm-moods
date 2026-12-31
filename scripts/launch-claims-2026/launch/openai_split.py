import sys,re,json,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from openai_tree import *

def flight(h):
    chunks=re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)',h)
    b=''.join(json.loads(c) for c in chunks).encode('utf-8','surrogatepass')
    rows={};i=0
    while i<len(b):
        c=b.find(b':',i)
        if c<0: break
        key=b[i:c].decode(errors='replace'); i=c+1
        if b[i:i+1]==b'T':
            comma=b.find(b',',i); n=int(b[i+1:comma],16)
            rows[key]=b[comma+1:comma+1+n].decode(errors='replace'); i=comma+1+n
        else:
            e=b.find(b'\n',i); e=len(b) if e<0 else e
            s=b[i:e].decode(errors='replace'); i=e+1
            if s[:1] in '[{"':
                try: rows[key]=json.loads(s)
                except Exception: pass
    return rows

def resolve(v,rows,seen=()):
    if isinstance(v,str):
        m=re.fullmatch(r'\$(?:L|@)?([0-9a-f]+)((?::[^:]+)*)',v)
        if m and m[1] in rows and v not in seen:
            t=rows[m[1]]
            for part in filter(None,m[2].split(':')):
                try:
                    if isinstance(t,list) and part=='props': t=t[3]
                    elif isinstance(t,list): t=t[int(part)]
                    else: t=t[part]
                except Exception: return v
                t=resolve(t,rows,seen+(v,)) if isinstance(t,str) and t.startswith('$') else t
            return resolve(t,rows,seen+(v,))
        return v
    if isinstance(v,list): return [resolve(x,rows,seen) for x in v]
    if isinstance(v,dict): return {k:resolve(x,rows,seen) for k,x in v.items()}
    return v

def walk(o):
    yield o
    if isinstance(o,dict):
        for x in o.values(): yield from walk(x)
    elif isinstance(o,list):
        for x in o: yield from walk(x)

def clean(s):
    s=s.replace('\u2060','')
    s=re.sub(r'\(opens in a new window\)','',s)
    return re.sub(r'[ \t\r\n\xa0]+',' ',s).strip()

def vtext(n):
    """visible text; <br> and block children become spaces"""
    if isinstance(n,str): return n
    if n.tag in('script','style','svg','button','template'): return ''
    if 'sr-only' in n.a.get('class','').split(): return ''
    if n.tag=='br': return ' '
    s=''.join(vtext(k) for k in n.kids)
    return ' '+s+' ' if n.tag in('div','p','li','h3','h4','td','th','dt','dd') else s

def flat(e):
    """text of a resolved React node"""
    if isinstance(e,str): return '' if e.startswith('$') else e
    if isinstance(e,(int,float)): return str(e)
    if isinstance(e,list):
        if len(e)==4 and e[0]=='$': return flat(e[3].get('children')) if isinstance(e[3],dict) else ''
        return ''.join(flat(x) for x in e)
    return ''

def chart_text(spec):
    title=spec.get('title')
    if isinstance(title,dict):
        t=title.get('text'); title=' / '.join(t) if isinstance(t,list) else t
        sub=spec['title'].get('subtitle')
        if sub: title+=' / '+(' / '.join(sub) if isinstance(sub,list) else sub)
    elif isinstance(title,list): title=' / '.join(title)
    vals=[];sets=[]
    for d in walk(spec):
        if isinstance(d,dict) and isinstance(d.get('values'),list): sets.append(d['values'])
        if isinstance(d,dict) and isinstance(d.get('datasets'),dict): sets+=d['datasets'].values()
    for rowset in sets:
        if rowset and isinstance(rowset[0],dict):
            for row in rowset:
                r=', '.join(f'{k}={v}' for k,v in row.items() if not k.startswith('__') and k not in('order',) and not isinstance(v,(dict,list)))
                if r not in vals: vals.append(r)
    return clean((title or '(untitled chart)'))+' :: '+' ; '.join(clean(v) for v in vals), bool(vals)

def split(path):
    h=open(path).read()
    rows=flight(h)
    R={k:v for k,v in rows.items()}
    charts={};tabs={};alias={}
    for v in rows.values():
        for o in walk(v):
            if isinstance(o,dict):
                if 'id' in o and isinstance(o.get('data'),(dict,str)):
                    d=resolve(o['data'],R)
                    if isinstance(d,dict) and 'vegaLiteSpec' in d:
                        charts[o['id']]=resolve(d['vegaLiteSpec'],R)
                        l=(d.get('dotcomConfig') or {}).get('linkId')
                        if l: alias[l]=o['id']
                if 'id' in o and 'content' in o and 'label' in o and isinstance(o['id'],str):
                    tabs[o['id']]=o
    root=parse(h)
    art=next(find(root,'article'))
    S={n.a['id']:n for n in find(root,'div') if n.a.get('id','').startswith('S:')}
    out=[];warn=[];used=set()
    def emit(kind,t):
        t=t if kind=='table' else clean(t)
        if t and not (out and out[-1]==(kind,t)): out.append((kind,t))
    def chart(cid):
        if cid in used: return
        used.add(cid)
        t,ok=chart_text(charts[cid])
        if not ok: warn.append('chart without values '+cid)
        emit('chart',t)
    def react(e,depth=0):
        """walk resolved React node from a non-default tab"""
        if isinstance(e,list):
            if len(e)==4 and e[0]=='$' and isinstance(e[1],str):
                tag,p=e[1],e[3] if isinstance(e[3],dict) else {}
                if p.get('id') in charts: chart(p['id']); return
                if tag in('p','li','h2','h3','h4','figcaption'):
                    emit({'p':'paragraph','li':'bullet','figcaption':'footnote'}.get(tag,'subhead'),flat(e)); return
                if tag=='blockquote': emit('quote',flat(e)); return
                if isinstance(p.get('children'),str) and not p['children'].startswith('$'): emit('paragraph',p['children']); return
                for v in p.values(): react(v,depth+1)
                return
            for x in e: react(x,depth+1)
        elif isinstance(e,dict):
            if e.get('id') in charts: chart(e['id']); return
            for x in e.values(): react(x,depth+1)
    def table(n):
        lines=[]
        for tr in find(n,'tr'):
            cells=[clean(vtext(c)) for c in tr.kids if not isinstance(c,str) and c.tag in('td','th')]
            lines.append(' | '.join(cells))
        return '\n'.join(lines)
    def buttons(n):
        return [b.a.get('id') for b in find(n,'button') if b.a.get('id') in tabs]
    def rec(n,ctx):
        if isinstance(n,str):
            if clean(n): emit(ctx,n)
            return
        t,a=n.tag,n.a
        cls=a.get('class','')
        if a.get('role')=='tablist':
            for x in find(n,'button'):
                if x.a.get('aria-selected')=='false' and x.a.get('id') in tabs: pending.append(x.a['id'])
            return
        if t in('script','style','svg','nav','aside','img','video','button') or 'sr-only' in cls.split(): return
        if a.get('id')=='citations':
            # footnotes only
            on=False
            for x in iter_nodes(n):
                if x.a.get('id','').startswith('citation-bottom') or (x.tag=='li' and x.p.tag=='ol'): emit('footnote',vtext(x)); on=False
                elif x.tag=='h2': on=clean(vtext(x))=='Footnotes'
                elif on and x.tag=='p': emit('footnote',vtext(x))
                elif x.tag=='p' and clean(vtext(x)).startswith('All evaluations in the blog'): emit('footnote',vtext(x))
            return
        if t=='template':
            sid='S:'+a.get('id','x:').split(':')[1]
            if sid in S:
                for k in S[sid].kids: rec(k,ctx)
            return
        i=a.get('id','')
        cid=i if i in charts else alias[i] if i in alias else i[6:] if i.startswith('chart-') and i[6:] in charts else None
        if cid: chart(cid); return
        if t=='button':
            if i in tabs: pass
            return
        if t=='h1': emit('headline',vtext(n)); return
        if t in('h2','h3','h4'): emit('subhead',vtext(n)); return
        if t=='p': emit('footnote' if ctx=='footnote' else 'paragraph',vtext(n)); return
        if t=='table': emit('table',table(n)); return
        if t=='blockquote': emit('quote',vtext(n)); return
        if t=='li':
            if any(True for x in find(n,'button')) and not clean(vtext(n)): return
            if any(True for x in find(n,'ul')) : 
                for k in n.kids: rec(k,ctx)
                return
            emit('bullet',vtext(n)); return
        if t=='figcaption': ctx='footnote'
        for k in n.kids:
            rec(k,ctx)
    def iter_nodes(n):
        for k in n.kids:
            if not isinstance(k,str):
                yield k; yield from iter_nodes(k)
    pending=[]
    orig=rec
    def flush():
        mine=pending[:];pending.clear()
        for bid in mine: react(resolve(tabs[bid]['content'],R))
    def rec2(n,ctx):
        nonlocal stop
        if stop: return
        orig(n,ctx)
        if not isinstance(n,str) and n.a.get('role')=='tabpanel': flush()
    rec=rec2;stop=False
    for k in art.kids: rec(k,'paragraph')
    flush()
    # header cleanup, cut the related-links rail, join attributions to quotes
    for i,(k,t) in enumerate(out):
        if k=='subhead' and t=='Keep reading': out[:]=out[:i]; break
    h1=next((i for i,(k,t) in enumerate(out) if k=='headline'),None)
    if h1 is not None:
        out[:h1]=[]
        if len(out)>1 and out[1][0]=='paragraph' and len(out[1][1])<90: out[1]=('subhead',out[1][1])
    out[:]=[(k,t) for k,t in out if not (k=='paragraph' and t in('GPT','Astra','GPT-6.2')) and not (k=='subhead' and t=='AstraSol')]
    out[:]=[(k,re.sub(r'^(GPT-6\.\d)(?=[A-Z])',r'\1 ',t) if k=='headline' else t) for k,t in out if not (k=='headline' and not t)]
    if not any(k=='headline' for k,t in out):
        title=clean(text(next(find(root,'title')))).split(' | ')[0]
        out.insert(0,('headline',title))
    junk=('Update on ','This post introduced',"Learn about OpenAI’s latest model",'Try on ChatGPT','Try in ChatGPT','Try GPT','Read the launch post','View all','Listen to article','Share','Read the latest model announcement','Compare models')
    dropped=[t for k,t in out if t.startswith(junk[:3])]
    out[:]=[(k,t) for k,t in out if not (len(t)<300 and t.startswith(junk))]
    out[:]=[(k,t) for k,t in out if not re.fullmatch(r'Loading\.\.\.|\d+ of \d+|\d\d?:\d\d( / \d\d?:\d\d)?',t)]
    merged=[]
    for k,t in out:
        if merged and merged[-1][0]=='quote' and k=='paragraph' and t.startswith(('—','–')): merged[-1]=('quote',merged[-1][1]+' '+t)
        else: merged.append((k,t))
    out=merged
    unused=[c for c in charts if c not in used]
    return out,warn+['dropped: '+d for d in dropped],unused,len(charts),len(tabs)

if __name__=='__main__':
    out,w,u,nc,nt=split(sys.argv[1])
    for k,t in out: print(f'[{k}] {t[:110]!r}')
    print('charts',nc,'tabs',nt,'unused',u,w)
