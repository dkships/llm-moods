import json,re,csv,io,os,subprocess
from body import *
from dom import parse,N
MODEL={'claude-opus-4-6':'Claude Opus 4.6','claude-sonnet-4-6':'Claude Sonnet 4.6','claude-opus-4-7':'Claude Opus 4.7','claude-opus-4-8':'Claude Opus 4.8','fable-5':'Claude Fable 5','sonnet-5':'Claude Sonnet 5','opus-5':'Claude Opus 5','fable-5-1':'Claude Fable 5.1','opus-5-5':'Claude Opus 5.5','sonnet-5-5':'Claude Sonnet 5.5','haiku-5-5':'Claude Haiku 5.5','fable-5-2':'Claude Fable 5.2','opus-5-6':'Claude Opus 5.6; Claude Sonnet 5.6'}
def url(stem):
    s=stem.replace('news_','news/'); return 'https://www.anthropic.com/'+s
def resolve(o,R):
    if isinstance(o,str):
        if o.startswith('$$'): return o[1:]
        if o=='$undefined': return None
        m=re.fullmatch(r'\$([0-9a-f]+)',o)
        if m and m[1] in R: return R[m[1]]
        return o
    if isinstance(o,list): return [resolve(x,R) for x in o]
    if isinstance(o,dict): return {k:resolve(v,R) for k,v in o.items()}
    return o
def spans(b): return ''.join(c.get('text','') for c in b.get('children') or [])
def ptext(bl): return '\n'.join(spans(b) for b in bl or [] if b.get('_type')=='block')
def clean(s): return (s or '').replace('**','')
def join(*p): return '\n'.join(x for x in p if x)

class Out:
    def __init__(s,model,u): s.m=model;s.u=u;s.rows=[]
    def add(s,kind,text,comp,image=None):
        text=(text or '').strip()
        if not text and not image: return
        r={"model":s.m,"url":s.u,"order":len(s.rows)+1,"kind":kind,"text":text,"component":comp}
        if image:
            f=image.rsplit('/',1)[-1].split('?')[0]; r["image_file"]='images/'+f; r["image_url"]=image; IMAGES[f]=image
        s.rows.append(r)
IMAGES={}

def block(o,b,comp='body'):
    st=b.get('style'); t=spans(b)
    kind='bullet' if b.get('listItem') else {'h2':'subhead','h3':'subhead','h4':'subhead','footnote':'footnote'}.get(st,'paragraph')
    o.add(kind,t,'article_summary' if st=='articleSummary' else comp)

def image(o,im,title=None,comp='image'):
    cap=ptext(im.get('caption'))
    o.add('chart',join(title,im.get('description') or im.get('alt')),comp,im.get('url'))
    o.add('footnote',cap,'caption')

def chart(o,c,label=None):
    ax=[]
    for k in('xAxis','yAxis'):
        a=c.get(k) or {}
        t=a.get('title') or a.get('label')
        if t: ax.append(f'{k}: {t}')
    ser=', '.join(f"{x.get('id')} = {clean(x.get('name'))}" for x in c.get('series') or [])
    refs=(c.get('referenceLines') or [])+([c['referenceLine']] if c.get('referenceLine') else [])
    o.add('chart',join(label,c.get('title'),c.get('subtitle'),*ax,'series: '+ser if ser else None,
        *[f"reference line: {r.get('label')} = {r.get('value')}" for r in refs],clean(c.get('data'))),'chart')
    o.add('footnote',ptext(c.get('footnote')),'caption')

def cell(c): return ptext(c.get('content')).replace('\n',' / ')

def walkbody(o,items,R,label=None):
    for b in items:
        t=b.get('_type')
        if t=='block': block(o,b)
        elif t in('manateeNavMarker','latestUpdates'): continue
        elif t=='image': image(o,b)
        elif t=='video': o.add('footnote',join(b.get('caption') if isinstance(b.get('caption'),str) else ptext(b.get('caption')),(b.get('thumbnail') or {}).get('description')),'video')
        elif t=='chart': chart(o,b,label)
        elif t=='benchmarkGrid':
            o.add('chart',b.get('data'),'benchmark_table'); o.add('footnote',ptext(b.get('caption')),'caption')
        elif t=='table':
            o.add('table',join(b.get('title'),*[' | '.join(cell(c) for c in r['cells']) for r in b['rows']]),'table')
        elif t=='viewSwitcher':
            for v in b['views']: walkbody(o,v.get('body') or [],R,v.get('label'))
        elif t=='mediaCarousel':
            for i in b['items']:
                m=i['media']
                if m.get('mediaType')=='image' and m.get('image'): image(o,m['image'],i.get('tabTitle'),'carousel_image')
                else:
                    v=m.get('video') or {}; th=v.get('thumbnail') or {}
                    cap=v.get('caption'); cap=cap if isinstance(cap,str) else ptext(cap)
                    o.add('footnote',join(i.get('tabTitle'),cap,th.get('description')),'carousel_video')
        elif t=='mediaGallery':
            for i in b['items']:
                m=i['media']
                if m.get('image'): o.add('footnote',ptext(m['image'].get('caption')) or m['image'].get('description'),'gallery_caption',m['image'].get('url'))
        elif t=='manateeVideoSwitcher':
            for v in b['videos']: o.add('footnote',v.get('caption'),'video_caption')
        elif t=='quoteCarousel':
            for q in b['quotes']:
                o.add('quote',join(ptext(q.get('quote')),', '.join(x for x in(q.get('speakerName'),q.get('speakerTitle'),q.get('companyName')) if x)),'testimonial')
        elif t=='testimonialTabs':
            for q in b['quotes']:
                o.add('quote',join(ptext(q.get('quote')),', '.join(x for x in(q.get('authorName'),q.get('authorRole'),q.get('company')) if x)),'testimonial')
        elif t=='modelComparison':
            o.add('subhead',b.get('title'),'model_comparison')
            for e in b['examples']:
                o.add('subhead',e.get('label'),'model_comparison')
                o.add('paragraph',e.get('prompt') if isinstance(e.get('prompt'),str) else ptext(e.get('prompt')),'model_comparison_prompt')
                for side,mk in(('previous','previousModel'),('latest','newModel')):
                    a=(e.get(side) or {}).get('artifact') or {}
                    o.add('paragraph',join(a.get('name'),a.get('prompt') if a.get('prompt')!=e.get('prompt') else None,a.get('description'),
                        *[x.get('code') if x.get('_type')=='responseCode' else spans(x) for x in a.get('response') or []]),'model_comparison_response')
        else: raise SystemExit('unhandled '+t)

allrows=[]
for key,stem in STEMS.items():
    R,(body,rid,p)=load(stem)
    body=resolve(body,R)
    art=None
    for r,v in R.items():
        for pp,x in walk(v):
            if isinstance(x,dict) and 'footnotesBody' in x: art=resolve(x,R)
    dom=parse(f'anthropic_raw/{stem}.html')
    o=Out(MODEL[key],url(stem))
    h1=next(n for n in dom.iter() if n.tag=='h1')
    o.add('headline',h1.attrs.get('aria-label') or re.sub(r'\s+',' ',h1.text()),'h1')
    walkbody(o,body,R)
    for b in (art or {}).get('footnotesBody') or []:
        if b.get('_type')=='block': o.add('footnote',spans(b),'footnotes')
    for sec in dom.iter():
        if sec.tag=='section' and 'footnotes' in sec.cls.lower():
            for li in sec.iter():
                if li.tag=='li': o.add('footnote',re.sub(r'[ \t]+',' ',li.text()).strip(),'footnotes')
    allrows+=o.rows
    # coverage check: rendered article text missing from blocks
    norm=lambda s:re.sub(r'[^a-z0-9]','',s.lower())
    have=norm(''.join(r['text'] for r in o.rows))
    art_el=next(n for n in dom.iter() if n.tag=='article')
    miss=[re.sub(r'\s+',' ',n.text()).strip() for n in art_el.iter() if n.tag in('p','li','h2','h3','h4','blockquote') and norm(n.text()) and norm(n.text()) not in have]
    print(key,len(o.rows),{k:sum(r['kind']==k for r in o.rows) for k in sorted({r['kind'] for r in o.rows})},'miss',len(miss))
    for m in miss[:25]: print('     -',m[:110])
with open('anthropic_blocks.jsonl','w') as f:
    for r in allrows: f.write(json.dumps(r,ensure_ascii=False)+'\n')
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
for f,u in IMAGES.items():
    p='anthropic_raw/images/'+f
    if not os.path.exists(p): subprocess.run(['curl','-sfL','-A',UA,'-o',p,u])
print(len(allrows),'rows',len(IMAGES),'images',sum(os.path.exists('anthropic_raw/images/'+f) for f in IMAGES))
