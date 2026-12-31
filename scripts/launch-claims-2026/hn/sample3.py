# Re-window GPT-6 Astra to its Sep 3 release; keep comments already graded, add the rest.
import json,re,datetime as dt,random,collections,os
from vol import P,clean,Z,M
S=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
random.seed(20261231); CAP=150; k='GPT-6 Astra'
lab,d1,rx,tier=M[k]; d1=dt.date.fromisoformat(d1); r=re.compile(rx,re.I); W={'A':[],'B':[]}; vol=collections.Counter()
for p in P:
    if p['title']: continue
    d=dt.datetime.fromtimestamp(p['at'],Z).date(); o=(d-d1).days
    if not 0<=o<=13: continue
    t=clean(p); m=r.search(t)
    if not m: continue
    vol[o]+=1; w='A' if o<3 else 'B' if o>=7 else None
    if w: W[w].append((p,t,m.start()))
old={(o['w'],o['hn']):o['i'] for f in('reactions_key.json','reactions_key2.json') for o in json.load(open(S+'grade/'+f)) if o['k']==k}
keep=[];new=[]
for w in W:
    random.shuffle(W[w]); seen=set(); u=[]
    for x in W[w]:
        if x[0]['by'] in seen: continue
        seen.add(x[0]['by']); u.append(x)
    print(w,len(u),'authors')
    for p,t,s in u[:CAP]:
        if (w,p['id']) in old: keep.append(old[(w,p['id'])]); continue
        a=max(0,s-450); x=('…' if a else '')+t[a:s+550]+('…' if len(t)>s+550 else '')
        new.append({"k":k,"w":w,"hn":p['id'],"by":p['by'],"at":p['at'],"m":k,"t":f"[thread: {p['story']}] {x}"})
random.shuffle(new)
for i,o in enumerate(new): o['i']=20000+i
json.dump(new,open(S+'grade/reactions_key3.json','w')); json.dump({'keep':keep,'drop':[i for i in old.values() if i not in set(keep)],'vol':[vol[i] for i in range(14)]},open(S+'grade/astra_window.json','w'))
print('keep',len(keep),'new',len(new),'dropped',len(old)-len(keep),[vol[i] for i in range(14)])
L=[json.dumps({"i":o['i'],"m":o['m'],"t":o['t']},ensure_ascii=False) for o in new]
for f in range(0,len(L),90): open(S+f'grade/in/s{f//90:02d}.jsonl','w').write('\n'.join(L[f:f+90])+'\n')
print((len(L)+89)//90,'files')
