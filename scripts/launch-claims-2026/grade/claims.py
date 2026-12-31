import json,random,collections,os
S=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
random.seed(7); out=[]
for lab in ['anthropic','openai','google','xai']:
    for l in open(S+f'launch/{lab}_blocks.jsonl'):
        b=json.loads(l)
        if b['kind'] not in('headline','paragraph','bullet','chart','table'): continue
        if b.get('added_after_launch') or str(b.get('component','')).startswith(('model_comparison','post_launch','testimonial')): continue
        if 'Deep Think' in str(b['model']): continue
        if not b['text'].strip(): continue
        out.append({"lab":lab,"model":b['model'],"order":b['order'],"k":b['kind'],"t":b['text'][:900]})
random.shuffle(out)
for i,o in enumerate(out): o['i']=i
json.dump(out,open(S+'grade/claims_key.json','w'))
L=[json.dumps({"i":o['i'],"k":o['k'],"t":o['t']},ensure_ascii=False) for o in out]
for f in range(0,len(L),120): open(S+f'grade/in/c{f//120:02d}.jsonl','w').write('\n'.join(L[f:f+120])+'\n')
print(len(L),'claim blocks',(len(L)+119)//120,'files',collections.Counter(o['lab'] for o in out))
