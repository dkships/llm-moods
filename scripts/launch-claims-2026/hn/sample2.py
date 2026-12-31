import json,re,datetime as dt,random,collections,os
from vol import P,clean,Z,M
S=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
random.seed(20261231); CAP=150; MIN=25
C=[]
for p in P:
    if p['title']: continue                      # comments only
    t=clean(p)
    C.append((dt.datetime.fromtimestamp(p['at'],Z).date(),t,p))
# These draws were made before GPT-6 Astra's day one was corrected to Sep 3; sample3.py re-windows it. Keep Sep 4 here or the random draw changes.
M['GPT-6 Astra']=(M['GPT-6 Astra'][0],'2026-09-04',*M['GPT-6 Astra'][2:])
rows=[];out=[]
for k,(lab,d1,rx,tier) in M.items():
    d1=dt.date.fromisoformat(d1); r=re.compile(rx,re.I); W={'A':[], 'B':[]}; vol=collections.Counter()
    for d,t,p in C:
        o=(d-d1).days
        if not 0<=o<=13: continue
        m=r.search(t)
        if not m: continue
        vol[o]+=1
        w='A' if o<3 else 'B' if o>=7 else None
        if w: W[w].append((p,t,m.start()))
    for w in W:                                   # one comment per author per window
        random.shuffle(W[w]); seen=set(); u=[]
        for x in W[w]:
            if x[0]['by'] in seen: continue
            seen.add(x[0]['by']); u.append(x)
        W[w]=u
    fullB=(d1+dt.timedelta(days=13))<=dt.date(2026,12,30)
    rows.append((k,lab,str(d1),tier,len(W['A']),len(W['B']),fullB,[vol[i] for i in range(14)]))
    if len(W['A'])<MIN: continue
    for w in W:
        if w=='B' and (not fullB or len(W['B'])<MIN): continue
        for p,t,s in W[w][:CAP]:
            a=max(0,s-450); x=('…' if a else '')+t[a:s+550]+('…' if len(t)>s+550 else '')
            out.append({"k":k,"w":w,"hn":p['id'],"by":p['by'],"at":p['at'],"m":k,"t":f"[thread: {p['story']}] {x}"})
for r in rows: print(f"{r[0]:22}{r[1]:10}{r[2]} {r[3]:9} authorsA {r[4]:4} B {r[5]:4} full {r[6]}",r[7])
random.shuffle(out)
old={(o['k'],o['w'],o['hn']) for o in json.load(open(S+'grade/reactions_key.json'))}
old_auth={(o['k'],o['w'],o['by']) for o in json.load(open(S+'grade/reactions_key.json'))}
n0=len(old); out=[o for o in out if (o['k'],o['w'],o['hn']) not in old and (o['k'],o['w'],o['by']) not in old_auth]
for i,o in enumerate(out): o['i']=10000+i
json.dump(out,open(S+'grade/reactions_key2.json','w'))
print(len(out),'items',sum(len(o['t']) for o in out)//4,'tokens')
os.makedirs(S+'grade/in',exist_ok=True); os.makedirs(S+'grade/out',exist_ok=True)
L=[json.dumps({"i":o['i'],"m":o['m'],"t":o['t']},ensure_ascii=False) for o in out]
for f in range(0,len(L),90): open(S+f'grade/in/r5{f//90:02d}.jsonl','w').write('\n'.join(L[f:f+90])+'\n')
print((len(L)+89)//90,'files')
