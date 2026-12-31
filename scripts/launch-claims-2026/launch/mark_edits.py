# Flag the passages found to have been added to a post after launch day, so claims.py and prepare_full.py skip them.
# Found by hand (dated update notes, archived copies). Run after the four split scripts.
import json,os
L=os.path.dirname(os.path.abspath(__file__))+'/'
EDITS={'anthropic':{('Claude Opus 4.6',99),('Claude Sonnet 5',41)},'google':{('Gemini Helium',n) for n in(3,52,53,54,67)}}
for lab,marks in EDITS.items():
    B=[json.loads(l) for l in open(L+f'{lab}_blocks.jsonl')]; hit=0
    for b in B:
        if (b['model'],b['order']) not in marks: continue
        hit+=1
        if lab=='google': b['added_after_launch']=True
        else: b['component']='post_launch_edit'
    assert hit==len(marks),(lab,hit)
    open(L+f'{lab}_blocks.jsonl','w').write(''.join(json.dumps(b,ensure_ascii=False)+'\n' for b in B))
