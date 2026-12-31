from two import *
import re
WIDE=r"honest|decept|deceiv|mislead|hallucinat|fabricat|made.up|reliab|dependab|trustworth|follow\w* (?:\w+ ){0,3}(?:instruction|direction|guidance|intent|rule)|instruction.following|follow.through|unsupported|unverified|accura|factual|verif\w+ its|check\w* its (?:own )?work|consisten|stay\w* on track|finish\w* (?:the|what|tasks)|sycophan|cut\w* corners|lazi|disclos"   # the "about 25 words or phrases" behind the 13% and 31% figures
SUB={int(k):s for k,s in json.load(open(S+'trust_sub.json')).items()}
ca={i for i in comp(A) if tp(A,i)=='trust'}; cb={i for i in comp(B) if tp(B,i)=='trust'}
rx=re.compile(WIDE,re.I)
if __name__=="__main__":
    for nm,D in(('C',CA),('O',CB)):
        for q in(False,True):
            I=[i for i in D if D[i]['claim']=='Y' and (CK[i]['k']=='quote')==q]; n=sum(D[i]['topic']=='trust' or bool(rx.search(CK[i]['t'])) for i in I); print(nm,'quotes' if q else 'own',n,len(I),n/len(I))
J=[i for i in CA if CK[i]['k']!='quote' and CA[i]['claim']==CB[i]['claim']=='Y']; print('own words topic agree',sum(CA[i]['topic']==CB[i]['topic'] for i in J)/len(J),len(J),'claim agree',sum(CA[i]['claim']==CB[i]['claim'] for i in CA)/len(CA))
t=[i for i in J if CA[i]['topic']=='trust'==CB[i]['topic']]; print('trust claims both',len(t))
print('wk split users', [(len(comp(D,True,w,PR))/len(comp(D,False,w,PR))) for D in(A,B) for w in 'AB'])
print('distinct people',len({(o['by']) for o in K.values()}))
