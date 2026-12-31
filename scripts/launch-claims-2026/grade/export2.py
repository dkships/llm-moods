from two import *
import csv,re,os,html,urllib.request,datetime as dt
from zoneinfo import ZoneInfo
D=os.path.abspath(S+'../../../public/research/ai-launch-claims-vs-complaints-2026')+'/'
NM={'coding':'Coding','smarts':'Intelligence','agents':'Agents and long tasks','cost':'Price and limits','speed':'Speed','manner':'Writing and personality','trust':'Trust','blocks':'Safeguards and refusals','media':'Images, audio and video','access':'Availability and features','company':'The company','other':'Other'}
def w(n,h,rows):
    with open(D+n,'w',newline='') as fo: c=csv.writer(fo,lineterminator='\n'); c.writerow(h.split(',')); c.writerows(rows); print(n,len(rows))
led=[json.loads(l) for lab in('anthropic','openai','google','xai') for l in open(S+f'../launch/{lab}_ledger.jsonl')]
def url(m):
    for x in led:
        if x['model']==m or x['model'] in re.split(r'[;,] ?',m): return x['official_url'],x['launch_date']
    raise SystemExit(m)
rows=[]
for t in T:
    r=[NM[t]]
    for q in(False,True): r+=[sum(X[i]['claim']=='Y' and X[i]['topic']==t and (CK[i]['k']=='quote')==q for i in X) for X in(CA,CB)]
    r+=[sum(tp(X,i)==t for i in comp(X,s='pos')) for X in(A,B)]
    for u,ww,ks in((False,None,None),(True,None,None),(False,'A',PR),(False,'B',PR),(True,'A',PR),(True,'B',PR)): r+=[sum(tp(X,i)==t for i in comp(X,u,ww,ks)) for X in(A,B)]
    rows.append(r)
rows.sort(key=lambda r:-(r[1]+r[2])); rows.append(['Total']+[sum(r[j] for r in rows) for j in range(1,len(rows[0]))])
cols=['launch_claims','customer_quote_claims','praise','complaints','complaints_from_users','complaints_days_1_3_19_launches','complaints_days_8_14_19_launches','user_complaints_days_1_3_19_launches','user_complaints_days_8_14_19_launches']
w('topics.csv','topic,'+','.join(f'{c}_{g}' for c in cols for g in('claude','openai')),rows); print(rows[-1])
v={r[0]:r for r in json.load(open(S+'../hn/volume.json'))}; v['GPT-6 Astra'][7]=aw['vol']
LAB={'anthropic':'Anthropic','openai':'OpenAI','google':'Google','xai':'xAI'}; out=[]; js=[]
for k in M:
    if not any(o['k']==k for o in K.values()): continue
    r=[k,LAB[M[k][0]],M[k][1]]; c=[]
    for ww in 'AB':
        for X in(A,B): x=(len(comp(X,w=ww,ks=[k],s='pos')),len(comp(X,w=ww,ks=[k]))); r+=list(x) if sum(x) else ['','']; c.append(x)
    tops=[]
    for X in(A,B): t=top(X,comp(X,ks=[k]),2); n=len(comp(X,ks=[k])); tops.append(None if n<15 else (t[0][0] if len(t)<2 or t[0][1]>t[1][1] else 'tie'))
    cl='Too few to say' if None in tops else NM[tops[0]] if tops[0]==tops[1]!='tie' else 'No clear one'
    r+=[cl,round((sum(v[k][7][7:14])/7)/(sum(v[k][7][:3])/3),2) if k in PR else '']; out.append(r)
    if k in PR: s=lambda x:x[0]/sum(x); js.append((k,M[k][1],round(50*(s(c[0])+s(c[1]))),round((sum(c[0])+sum(c[1]))/2),round(50*(s(c[2])+s(c[3]))),round((sum(c[2])+sum(c[3]))/2),cl))
w('data.csv','launch,company,launch_date,positive_days_1_3_claude,negative_days_1_3_claude,positive_days_1_3_openai,negative_days_1_3_openai,positive_days_8_14_claude,negative_days_8_14_claude,positive_days_8_14_openai,negative_days_8_14_openai,top_complaint_both_graders,daily_mentions_week_two_vs_first_three_days',out)
for j in js: print(j)
g=lambda X,i:[X[i]['rel'],X[i]['s'],X[i]['used'],NM[tp(X,i)] if X[i]['why'] else '']
w('reactions.csv','url,launch,window,'+','.join(f'{c}_{x}' for x in('claude','openai') for c in('about_the_model','stance','describes_own_use','main_topic')),[[f"https://news.ycombinator.com/item?id={K[i]['hn']}",K[i]['k'],'days 1-3' if K[i]['w']=='A' else 'days 8-14']+g(A,i)+g(B,i) for i in sorted(K,key=lambda i:(K[i]['k'],K[i]['w'],i))])
h=lambda X,i:[X[i]['claim'],NM[X[i]['topic']] if X[i]['claim']=='Y' else '']
w('claims.csv','launch_post,launch_date,url,position_in_post,kind,first_words,is_claim_claude,main_topic_claude,is_claim_openai,main_topic_openai',[[str(CK[i]['model']),url(str(CK[i]['model']))[1],url(str(CK[i]['model']))[0],CK[i]['order'],CK[i]['k'],' '.join(CK[i]['t'].split()[:8])]+h(CA,i)+h(CB,i) for i in sorted(CK,key=lambda i:(url(str(CK[i]['model']))[1],str(CK[i]['model']),CK[i]['order']))])
SUB={int(k):s for k,s in json.load(open(S+'trust_sub.json')).items()}; SUB.update({20009:'D',20125:'L',20129:'O',20151:'I',20202:'D'})
SN={'L':'Made something up or misreported its work','I':'Ignored instructions or did something unasked','Z':'Cut corners or did not finish','D':'Said to have got worse since launch','O':'General or other'}
both=sorted({i for i in comp(A) if tp(A,i)=='trust'}&{i for i in comp(B) if tp(B,i)=='trust'}); print('both trust',len(both),C.Counter(SUB[i] for i in both))
w('trust-complaints.csv','url,launch,window,what_it_was_about',[(f"https://news.ycombinator.com/item?id={K[i]['hn']}",K[i]['k'],'days 1-3' if K[i]['w']=='A' else 'days 8-14',SN[SUB[i]]) for i in both])
for i in(20125,2397,11483,10578):
    d=json.load(urllib.request.urlopen(f"https://hacker-news.firebaseio.com/v0/item/{K[i]['hn']}.json")); print(i,i in both,K[i]['k'],K[i]['hn'],d.get('by'),dt.datetime.fromtimestamp(d['time'],ZoneInfo('America/Los_Angeles')),html.unescape(re.sub('<[^>]+>',' ',d['text']))[:420])
