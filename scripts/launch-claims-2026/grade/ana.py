import json,glob,os,collections as C,math
S=os.path.dirname(os.path.abspath(__file__))+'/'
rd=lambda pat:{(o:=json.loads(l))['i']:o for f in glob.glob(S+pat) for l in open(f) if l.strip()}
A=rd('out/r*.jsonl'); X=rd('codex/x*.out.jsonl'); K={o['i']:o for o in json.load(open(S+'reactions_key.json'))}
def kap(a,b):
    n=len(a); po=sum(x==y for x,y in zip(a,b))/n; ca,cb=C.Counter(a),C.Counter(b); pe=sum(ca[k]*cb[k] for k in ca)/n/n; return f"{po:.0%} k={(po-pe)/(1-pe):.2f} n={n}"
def wil(p,n,z=1.96):
    if not n: return (0,0)
    q=p/n; d=1+z*z/n; c=(q+z*z/2/n)/d; h=z*math.sqrt(q*(1-q)/n+z*z/4/n/n)/d; return (c-h,c+h)
if __name__=='__main__':
    I=list(X); print(len(A),len(X)); print('rel',kap([A[i]['rel'] for i in I],[X[i]['rel'] for i in I]),'| stance',kap([A[i]['s'] for i in I],[X[i]['s'] for i in I]))
    J=[i for i in I if A[i]['s'] in('pos','neg') and X[i]['s'] in('pos','neg')]; print('both sided',kap([A[i]['s'] for i in J],[X[i]['s'] for i in J]))
    J2=[i for i in I if A[i]['rel']==X[i]['rel']=='Y' and A[i]['why'] and X[i]['why']]; print('first topic',kap([A[i]['why'][0] for i in J2],[X[i]['why'][0] for i in J2]),'any overlap',sum(bool(set(A[i]['why'])&set(X[i]['why'])) for i in J2)/len(J2))
    for lab in('anthropic','openai','google','xai'):
        f=lambda D:C.Counter(D[i]['s'] for i in I if K[i]['k'] in LM[lab]) 
        LM=C.defaultdict(set)
        import sys; sys.path.insert(0,S+'../hn'); from models import M
        for m,v in M.items(): LM[v[0]].add(m)
        a,b=f(A),f(X); print(lab,'sonnet pos share',round(a['pos']/(a['pos']+a['neg']),2),'astra',round(b['pos']/max(1,b['pos']+b['neg']),2),dict(a),dict(b))
    for g in range(7):
        J=[i for i in I if (i//90)%7==g]; print('grader',g,kap([A[i]['s'] for i in J],[X[i]['s'] for i in J]))
    print()
    R=C.defaultdict(C.Counter)
    for i,o in A.items(): R[(K[i]['k'],K[i]['w'])][o['s'] if o['rel']=='Y' else 'irrel']+=1
    for m,v in M.items():
        a,b=R.get((m,'A')),R.get((m,'B'))
        if not a: continue
        f=lambda c:(lambda n:f"{c['pos']:3}+ {c['neg']:3}- mix {c['mixed']:2} neu {c['neutral']:2} irr {c['irrel']:2} = {c['pos']/n:.0%} [{wil(c['pos'],n)[0]:.0%}-{wil(c['pos'],n)[1]:.0%}]")(c['pos']+c['neg'])
        print(f"{m:22}{v[1]} {f(a)}  ||  {f(b) if b else '-'}")
    P=C.defaultdict(C.Counter)
    for (m,w),c in R.items(): P[w].update(c)
    print({w:(dict(c),round(c['pos']/(c['pos']+c['neg']),3)) for w,c in P.items()})
