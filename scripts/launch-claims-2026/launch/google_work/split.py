import sys,re,os,json,hashlib
W=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,W)
from outline import *
L=os.path.dirname(W); RAW=L+'/google_raw'
BASE='https://blog.google/innovation-and-ai/models-and-research/gemini-models/'
POSTS={
 'gemini-3-deep-think':'Gemini 3 Deep Think (Feb 2026 upgrade)',
 'gemini-3-1-pro':'Gemini 3.1 Pro',
 'gemini-3-1-flash-lite':'Gemini 3.1 Flash-Lite',
 'gemini-3-5':'Gemini 3.5 Flash',
 'gemini-3-6-flash-3-5-flash-lite-3-5-flash-cyber':'Gemini 3.6 Flash, Gemini 3.5 Flash-Lite',
 'introducing-gemini-3-7-flash':'Gemini 3.7 Flash',
 '3-8-flash-and-3-8-flash-cyber':'Gemini 3.8 Flash',
 'introducing-gemini-4-argon':'Gemini 4 Argon',
 'gemini-4-carbon-now-available':'Gemini 4 Carbon',
 'introducing-gemini-4-hydrogen':'Gemini 4 Hydrogen',
 'introducing-gemini-4-neon':'Gemini 4 Neon',
 'introducing-gemini-helium':'Gemini Helium',
}
RESTRICTED={'gemini-4-argon':'Gemini 4 Argon','introducing-gemini-4-carbon':'Gemini 4 Carbon'}
SKIPCLS=('uni-article-jumplinks','article-sidebar','uni-blog-article-tags','article-tags','uni-related','uni-newsletter','uni-share','uni-social','uni-carousel-controls','uni-ai-summary','audio-player')
SKIPTAG={'script','style','svg','nav','button','noscript','iframe','form','audio'}
BLOCK={'p','h2','h3','h4','h5','h6','li','table','blockquote','figcaption'}
INLINE={'a','span','strong','em','b','i','sup','sub','br','u','code','mark','small'}
def norm(s): return re.sub(r'\s+',' ',s.replace('\xa0',' ')).strip()
def cls(n): return n.a.get('class','')
def skip(n): return n.t in SKIPTAG or any(k in cls(n) for k in SKIPCLS) or n.t.startswith('uni-related')
def imgkind(n):
    src=n.a.get('src') or n.a.get('data-src') or ''; alt=n.a.get('alt',''); f=src.rsplit('/',1)[-1].lower()
    if re.search(r'testimonial|quote',f) or re.search(r'quote|text card',alt,re.I): return 'quote'
    if re.search(r'eval|table|chart|bench|graph|comparison-graph|analysis|misalignment',f) or re.search(r'chart|table|benchmark|evaluation',alt,re.I): return 'chart'
    return None
def emit(n,out,foot):
    if isinstance(n,str):
        if norm(n): out.append(('footnote' if foot else 'paragraph',norm(n),None))
        return
    if skip(n): return
    foot=foot or n.t=='uni-footnotes' or 'footnote' in cls(n)
    if n.t.startswith('uni-quote') and n.a.get('quote'):
        who=', '.join(x for x in (n.a.get('author-name'),n.a.get('author-title')) if x)
        out.append(('quote',norm(n.a['quote'])+(' / '+norm(who) if who else ''),None)); return
    if n.t=='img':
        k=imgkind(n)
        if k: out.append((k,n.a.get('alt',''),n.a.get('src') or n.a.get('data-src')))
        return
    if n.t=='table':
        rows=[' | '.join(norm(text(c)) for c in r.c if isinstance(c,N) and c.t in('td','th')) for r in walk(n) if r.t=='tr']
        out.append(('table','\n'.join(rows),None)); return
    if n.t in ('ul','ol'):
        for c in n.c:
            if isinstance(c,N): out.append(('footnote' if foot else 'bullet',norm(text(c)),None))
        return
    if n.t=='blockquote': out.append(('quote',norm(text(n)),None)); return
    if n.t in BLOCK:
        t=norm(text(n))
        if t: out.append(('footnote' if foot else 'subhead' if n.t[0]=='h' else 'paragraph',t,None))
        for c in walk(n):
            if c.t=='img': emit(c,out,foot)
        return
    # container: keep runs of inline content together
    run=[]
    def flush():
        t=norm(''.join(text(x) for x in run)); run.clear()
        if t: out.append(('footnote' if foot else 'paragraph',t,None))
    for c in n.c:
        if isinstance(c,str) or c.t in INLINE: run.append(c)
        else: flush(); emit(c,out,foot)
    flush()
def blocks(slug):
    r=tree(f'{RAW}/{slug}.html')
    out=[]
    h1=[n for n in walk(r) if n.t=='h1'][0]; out.append(('headline',norm(text(h1)),None))
    for n in walk(r):
        if 'uni-article-hero__abstract' in cls(n): out.append(('subhead',norm(text(n)),None))
    body=[n for n in walk(r) if 'uni-blog-article-container' in cls(n)][0]
    emit(body,out,False)
    return [b for b in out if b[1]]
def imgfile(u): return hashlib.md5(u.encode()).hexdigest()[:8]+'_'+u.rsplit('/',1)[-1]
if sys.argv[1]=='urls':
    for s in list(POSTS)+list(RESTRICTED):
        for k,t,u in blocks(s):
            if u: print(u,imgfile(u))
else:
    ocr=json.load(open(W+'/ocr.json'))
    for name,posts in (('google_blocks.jsonl',POSTS),('google_blocks_restricted_previews.jsonl',RESTRICTED)):
        with open(f'{L}/{name}','w') as fh:
            for s,m in posts.items():
                for i,(k,t,u) in enumerate(blocks(s),1):
                    d={"model":m,"url":BASE+s+'/',"order":i,"kind":k,"text":t}
                    if u:
                        lines=ocr.get(imgfile(u),[])
                        d["text"]=t+'\n[OCR of image]\n'+'\n'.join(lines)
                        d["image_url"]=u; d["text_source"]="alt+ocr"
                    fh.write(json.dumps(d,ensure_ascii=False)+'\n')
