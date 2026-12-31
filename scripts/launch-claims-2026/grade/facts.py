from two import *
if __name__=='__main__':
    CLn=lambda D,k:{t:sum(D[i]['topic']==t for i in D if CK[i]['k']!='quote' and D[i]['claim']=='Y') for t in [k]}[k]
    na,nb=1444,1421; ua,ub=comp(A,True),comp(B,True); pa,pb=comp(A,s='pos'),comp(B,s='pos'); ca,cb=comp(A),comp(B)
    print('chart1: topic claims(A,B,avg) users(A,B,avg) praise all')
    for t in sorted(T,key=lambda t:-(CLn(CA,t)/na+CLn(CB,t)/nb)): print(f"{t:8} {CLn(CA,t)} {CLn(CB,t)} {(CLn(CA,t)/na+CLn(CB,t)/nb)*50:.1f} | {sum(tp(A,i)==t for i in ua)} {sum(tp(B,i)==t for i in ub)} {(sh(A,ua,t)+sh(B,ub,t))*50:.1f} | praise {sh(A,pa,t):.1%} {sh(B,pb,t):.1%} | all {sh(A,ca,t):.1%} {sh(B,cb,t):.1%}")
    R=[]
    q=lambda x:x[0]/sum(x)
    for k in M:
        if not any(o['k']==k for o in K.values()): continue
        r=[k,M[k][1]]
        for w in 'AB':
            x=[(len(comp(D,w=w,ks=[k],s='pos')),len(comp(D,w=w,ks=[k]))) for D in(A,B)]
            if sum(x[0])==0: r+=[None]*4; continue
            r+=[x[0],x[1],round(50*(q(x[0])+q(x[1]))),None]
        t=[top(D,comp(D,ks=[k]),3) for D in(A,B)]; R.append(r); print(r,[(y[0],y[1]) for y in t[0]],[(y[0],y[1]) for y in t[1]],len(comp(A,ks=[k])),len(comp(B,ks=[k])))
    json.dump(R,open(S+'rows2.json','w'),default=str)
    d=[r[8]-r[4] for r in R if r[7]]; print('avg-of-two up/down/same',sum(x>0 for x in d),sum(x<0 for x in d),sum(x==0 for x in d))
    for k in('Opus 5','GPT-6.2 Astra + Sol','Opus 4.8','GPT-6 Sol + Luna'):
        for w in(None,'A','B'): print(k,w,[(top(D,comp(D,w=w,ks=[k]),4),len(comp(D,w=w,ks=[k]))) for D in(A,B)])
    print('6SL A praise',[top(D,comp(D,w='A',ks=['GPT-6 Sol + Luna'],s='pos'),3) for D in(A,B)])
    for D in(A,B): print('lab users trust',{l:(top(D,[i for i in comp(D,True) if M[K[i]['k']][0]==l],3)) for l in('anthropic','openai','google')})
    f5=[k for k in PR if k!='Fable 5']; print('w/o Fable5',[ (f"{sh(D,comp(D,w='A',ks=f5)):.0%}",f"{sh(D,comp(D,w='B',ks=f5)):.0%}") for D in(A,B)])
    lo=[[top(D,[i for i in comp(D,True) if K[i]['k']!=k],1)[0][0] for k in M] for D in(A,B)]; print('LOO users top',[C.Counter(x) for x in lo])
    v={r[0]:r for r in json.load(open(S+'../hn/volume.json'))}; v['GPT-6 Astra'][7]=aw['vol']; x=[(sum(v[k][7][7:14])/7)/(sum(v[k][7][:3])/3) for k in PR]; print('retention19',st.median(x),sum(y>1 for y in x))
    both={i for i in ca if tp(A,i)=='trust'}&{i for i in cb if tp(B,i)=='trust'}; SUB={int(k):s for k,s in json.load(open(S+'trust_sub.json')).items()}
    need=sorted(i for i in both if i not in SUB); print('both trust',len(both),C.Counter(SUB[i] for i in both if i in SUB),'need',len(need))
    for i in need: print(i,K[i]['k'],K[i]['t'].split('] ',1)[-1][:420].replace('\n',' '))
    print('sub O among both:'); [print(i,K[i]['k'],K[i]['t'].split('] ',1)[-1][:230].replace('\n',' ')) for i in sorted(both) if SUB.get(i)=='O']
    print({i:(i in both) for i in(11483,10578,170,2539)})
    # claims: posts without trust, per grader; lab split; first five
    for D in(CA,CB):
        by=C.defaultdict(list); [by[str(CK[i]['model'])].append((D[i]['topic'],CK[i]['lab'],i)) for i in sorted((i for i in D if D[i]['claim']=='Y' and CK[i]['k']!='quote'),key=lambda i:CK[i]['order'])]
        print(len(by),'none',sum(all(x[0]!='trust' for x in v) for v in by.values()),'lab',C.Counter(x[1] for v in by.values() for x in v if x[0]=='trust'),'first5',[m for m,v in by.items() if 'trust' in [x[0] for x in v[:5]]],'first10',sum('trust' in [x[0] for x in v[:10]] for v in by.values()))
