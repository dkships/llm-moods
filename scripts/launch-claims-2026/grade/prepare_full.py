# 1. Collect the customer quotes. 2. Split everything not yet graded by the OpenAI model into folders for runfull.sh.
import json,random,os,shutil
from ana import rd,S
random.seed(9); q=[]
for lab in('anthropic','openai','google','xai'):
    for l in open(S+f'../launch/{lab}_blocks.jsonl'):
        b=json.loads(l)
        if b['kind']!='quote' or b.get('added_after_launch') or str(b.get('component','')).startswith('post_launch') or 'Deep Think' in str(b['model']) or not b['text'].strip(): continue
        q.append({"lab":lab,"model":b['model'],"order":b['order'],"k":'quote',"t":b['text'][:900]})
random.shuffle(q)
for i,o in enumerate(q): o['i']=5000+i
json.dump(q,open(S+'quotes_key.json','w')); L=[json.dumps({"i":o['i'],"k":o['k'],"t":o['t']},ensure_ascii=False) for o in q]
for f in range(0,len(L),110): open(S+f'in/q{f//110:02d}.jsonl','w').write('\n'.join(L[f:f+110])+'\n')
drop=set(json.load(open(S+'astra_window.json'))['drop']); done={**rd('codex/x*.out.jsonl'),**rd('codex3/z*.out.jsonl')}
R=[o for f in('reactions_key.json','reactions_key2.json','reactions_key3.json') for o in json.load(open(S+f)) if o['i'] not in drop and o['i'] not in done]; random.shuffle(R)
dc=rd('codex2/y*.out.jsonl'); Cx=[o for o in json.load(open(S+'claims_key.json'))+q if o['i'] not in dc]; random.shuffle(Cx)
def split(items,n,pre,rub,fmt):
    k=-(-len(items)//n)
    for d in range(n):
        D=S+f'full_{pre}{d}/'; shutil.rmtree(D,ignore_errors=True); os.makedirs(D); shutil.copy(S+'TOPICS.md',D); shutil.copy(S+rub,D); part=items[d*k:(d+1)*k]
        for f in range(0,len(part),100): open(D+f'g{f//100}.jsonl','w').write('\n'.join(json.dumps(fmt(o),ensure_ascii=False) for o in part[f:f+100])+'\n')
split(R,8,'r','RUBRIC_REACTIONS.md',lambda o:{"i":o['i'],"m":o['m'],"t":o['t']}); split(Cx,4,'c','RUBRIC_CLAIMS.md',lambda o:{"i":o['i'],"k":o['k'],"t":o['t']})
print('quotes',len(q),'reactions',len(R),'passages',len(Cx))
