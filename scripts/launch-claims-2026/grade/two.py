# Two full graders (Claude Sonnet, GPT-6.3 Astra) on the corrected sample.
import json,sys,random,statistics as st,collections as C
from ana import rd,S,kap
sys.path.insert(0,S+'../hn'); from models import M
T=['coding','smarts','agents','cost','speed','manner','trust','blocks','media','access','company','other']
aw=json.load(open(S+'astra_window.json')); drop=set(aw['drop'])
K={o['i']:o for f in('reactions_key.json','reactions_key2.json','reactions_key3.json') for o in json.load(open(S+f)) if o['i'] not in drop}
A={**rd('out/r*.jsonl'),**rd('out/s*.jsonl')}; A.update(rd('regrade/r*.jsonl')); A={i:v for i,v in A.items() if i in K}
B={**rd('codex/x*.out.jsonl'),**rd('codex3/z*.out.jsonl'),**rd('full_r*/g*.out.jsonl')}; B={i:v for i,v in B.items() if i in K}
CK={o['i']:o for f in('claims_key.json','quotes_key.json') for o in json.load(open(S+f))}
CA={**rd('out/c*.jsonl'),**rd('out/q*.jsonl')}; CB={**rd('codex2/y*.out.jsonl'),**rd('full_c*/g*.out.jsonl')}
tp=lambda D,i:D[i]['why'][0] if D[i]['why'] else 'other'
def comp(D,users=False,w=None,ks=None,s='neg'): return [i for i in D if D[i]['rel']=='Y' and D[i]['s']==s and D[i]['why'] and (not users or D[i]['used']=='Y') and (w is None or K[i]['w']==w) and (ks is None or K[i]['k'] in ks)]
PR=[m for m in M if any(o['k']==m and o['w']=='B' for o in K.values())]
sh=lambda D,I,t='trust':sum(tp(D,i)==t for i in I)/max(1,len(I))
def top(D,I,n=6): c=C.Counter(tp(D,i) for i in I); return [(t,v,f'{v/len(I):.1%}') for t,v in c.most_common(n)]
def mh(D,users):   # stratified (Mantel-Haenszel) z for trust share, week two vs first three days
    num=var=0;up=dn=0
    for k in PR:
        a,b=comp(D,users,'A',[k]),comp(D,users,'B',[k])
        if not a or not b: continue
        x=sum(tp(D,i)=='trust' for i in b); m=x+sum(tp(D,i)=='trust' for i in a); n=len(a)+len(b); e=m*len(b)/n; num+=x-e; var+=len(a)*len(b)*m*(n-m)/(n*n*max(1,n-1)); d=sh(D,b)-sh(D,a); up+=d>0; dn+=d<0
    return num/var**.5,up,dn
def boot(D,users,w=None,ks=None,n=4000):
    random.seed(5); by=C.defaultdict(list); [by[K[i]['k']].append(tp(D,i)) for i in comp(D,users,w,ks)]; f=0; kk=list(by)
    for _ in range(n): c=C.Counter(); [c.update(by[k]) for k in random.choices(kk,k=len(kk))]; f+=c.most_common(1)[0][0]=='trust'
    return f/n
if __name__=='__main__':
    print('sample',len(K),'distinct comments',len({o['hn'] for o in K.values()}),'A',len(A),'B',len(B),'claims',len(CK),len(CA),len(CB))
    I=[i for i in A if i in B]; print('rel',kap([A[i]['rel'] for i in I],[B[i]['rel'] for i in I]),'stance',kap([A[i]['s'] for i in I],[B[i]['s'] for i in I]))
    J=[i for i in I if A[i]['s'] in('pos','neg') and B[i]['s'] in('pos','neg')]; print('polar',kap([A[i]['s'] for i in J],[B[i]['s'] for i in J])); J=[i for i in I if A[i]['why'] and B[i]['why']]; print('topic',kap([tp(A,i) for i in J],[tp(B,i) for i in J]))
    for nm,D in(('CLAUDE',A),('ASTRA',B)):
        print('\n==',nm,'relevant',sum(D[i]['rel']=='Y' for i in D),'pos',len(comp(D,s='pos')),'neg',len(comp(D)),'users neg',len(comp(D,True)))
        for u in(False,True):
            a,b=comp(D,u,'A',PR),comp(D,u,'B',PR); x=[k for k in PR if k!='Opus 4.7']; a2,b2=comp(D,u,'A',x),comp(D,u,'B',x)
            print(' users' if u else ' all','overall',top(D,comp(D,u)),'boot#1',boot(D,u)); print('   wk1',len(a),top(D,a,4),'\n   wk2',len(b),top(D,b,5),'boot#1',boot(D,u,'B',PR),'\n   strat z,up,down',mh(D,u),'w/o 4.7',f'{sh(D,a2):.1%} {sh(D,b2):.1%}')
        print('  praise',top(D,comp(D,s='pos')))
        f=lambda k,w:(len(comp(D,w=w,ks=[k],s='pos')),len(comp(D,w=w,ks=[k]))); r=[(f(k,'A'),f(k,'B')) for k in PR]; q=lambda x:x[0]/sum(x); d=[q(b)-q(a) for a,b in r]; random.seed(1); bs=sorted(st.mean(random.choices(d,k=len(d))) for _ in range(10000)); print('  mood',st.mean(q(a) for a,b in r),st.mean(q(b) for a,b in r),'up',sum(x>0 for x in d),'CI',bs[250],bs[9750])
    both=[i for i in comp(A) if i in set(comp(B))]; bt=[i for i in both if tp(A,i)=='trust'==tp(B,i)]; print('\nboth complaint',len(both),'both trust',len(bt),'either',len({i for i in comp(A) if tp(A,i)=='trust'}|{i for i in comp(B) if tp(B,i)=='trust'}))
    agree=[i for i in both if tp(A,i)==tp(B,i)]; print('agree on complaint+topic',len(agree),top(A,agree)); uu=[i for i in agree if A[i]['used']==B[i]['used']=='Y']; print('  users',len(uu),top(A,uu))
    for w in 'AB': q=[i for i in agree if K[i]['w']==w and K[i]['k'] in PR]; print('  ',w,len(q),top(A,q,5)); q=[i for i in uu if K[i]['w']==w and K[i]['k'] in PR]; print('   users',w,len(q),top(A,q,5))
    for nm,D in(('CLAUDE',CA),('ASTRA',CB)):
        for kd,I in(('own words',[i for i in D if CK[i]['k']!='quote' and D[i]['claim']=='Y']),('quotes',[i for i in D if CK[i]['k']=='quote' and D[i]['claim']=='Y'])):
            c=C.Counter(D[i]['topic'] for i in I); print(nm,kd,len(I),[(t,v,f'{v/len(I):.1%}') for t,v in c.most_common()])
    J=[i for i in CA if i in CB and CA[i]['claim']==CB[i]['claim']=='Y']; print('claim topic agreement',kap([CA[i]['topic'] for i in J],[CB[i]['topic'] for i in J]))
