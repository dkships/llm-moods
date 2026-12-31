import json,re,html,datetime as dt,collections,os,sys
from zoneinfo import ZoneInfo
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H); from models import M
Z=ZoneInfo('America/Los_Angeles')
P=json.load(open(H+'/year.json'))
def clean(p):
    t=p['text'] or ''; t=re.sub(r'<a [^>]*href="([^"]*)"[^>]*>.*?</a>',r' ',t); t=re.sub(r'<p>','\n',t); t=html.unescape(re.sub(r'<[^>]+>','',t))
    t='\n'.join(l for l in t.split('\n') if not l.strip().startswith('>'))   # drop quoted lines
    return ((p['title']+'\n') if p['title'] else '')+t
if __name__=='__main__':
    D=[(dt.datetime.fromtimestamp(p['at'],Z).date(),clean(p)) for p in P]
    print('launch d1 | pre7 d1-3 d4-7 d8-14 d15-28')
    for k,(lab,d1,rx,tier) in M.items():
        d1=dt.date.fromisoformat(d1); r=re.compile(rx,re.I); c=collections.Counter()
        for d,t in D:
            o=(d-d1).days
            if -7<=o<=27 and r.search(t): c['pre' if o<0 else 'a' if o<3 else 'b' if o<7 else 'c' if o<14 else 'd']+=1
        print(f"{k:22}{d1} {c['pre']:5}{c['a']:6}{c['b']:6}{c['c']:6}{c['d']:6}")
