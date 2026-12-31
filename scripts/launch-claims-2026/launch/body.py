import re,json
from flight import *
STEMS={'claude-opus-4-6':'news_claude-opus-4-6','claude-sonnet-4-6':'news_claude-sonnet-4-6','claude-opus-4-7':'news_claude-opus-4-7','claude-opus-4-8':'news_claude-opus-4-8','fable-5':'news_claude-fable-5-mythos-5','sonnet-5':'news_claude-sonnet-5','opus-5':'news_claude-opus-5','fable-5-1':'claude-fable-and-mythos-5-1','opus-5-5':'claude-opus-5-5','sonnet-5-5':'claude-sonnet-5-5','haiku-5-5':'claude-haiku-5-5','fable-5-2':'claude-fable-and-mythos-5-2','opus-5-6':'claude-opus-5-6-and-sonnet-5-6'}
def load(stem):
    R=rows(flight(f'anthropic_raw/{stem}.html'))
    best=None
    for rid,v in R.items():
        for p,o in walk(v):
            if p.endswith('/body') and isinstance(o,list) and any(isinstance(x,dict) and x.get('_type')=='block' for x in o) and (best is None or len(o)>len(best[0])):
                parent=None
                best=(o,rid,p)
    return R,best
