import json,urllib.request,urllib.parse,time,datetime as dt,concurrent.futures as cf,sys
U="https://hn.algolia.com/api/v1/search_by_date?"
def get(term,a,b):
    q=urllib.parse.urlencode({"query":term,"tags":"(comment,story)","numericFilters":f"created_at_i>={a},created_at_i<{b}","hitsPerPage":1000,"typoTolerance":"false","advancedSyntax":"true"})
    for k in range(7):
        try: return json.load(urllib.request.urlopen(U+q,timeout=60))
        except Exception as e: err=e; time.sleep(3*(k+1))
    raise err
def pull(term,a,b):
    d=get(term,a,b)
    if d["nbHits"]>950 and b-a>1800:
        m=(a+b)//2; return pull(term,a,m)+pull(term,m,b)
    return d["hits"]
ts=lambda y,m,d,h:int(dt.datetime(y,m,d,h,tzinfo=dt.timezone.utc).timestamp())
S=ts(2026,1,1,8); E=ts(2026,12,31,8)
T=sys.argv[2:]
jobs=[(t,x,min(x+86400*4,E)) for t in T for x in range(S,E,86400*4)]
out={};fail=0
with cf.ThreadPoolExecutor(5) as ex:
    fs={ex.submit(pull,*j):j for j in jobs}
    for n,f in enumerate(cf.as_completed(fs)):
        try:
            for h in f.result():
                o=out.setdefault(h["objectID"],{"id":h["objectID"],"at":h["created_at_i"],"by":h["author"],"title":h.get("title"),"text":h.get("comment_text") or h.get("story_text"),"story":h.get("story_title"),"sid":h.get("story_id"),"url":h.get("url"),"pts":h.get("points"),"nc":h.get("num_comments"),"terms":[]})
                o["terms"].append(fs[f][0])
        except Exception as e: fail+=1; print("FAIL",fs[f],e,flush=True)
        if n%60==0: print(n,len(jobs),len(out),flush=True)
json.dump(list(out.values()),open(sys.argv[1],"w")); print(len(out),"items; failures",fail)
