import re,json
def flight(path):
    h=open(path,encoding='utf-8').read()
    s=''.join(json.loads('"'+m+'"') for m in re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)',h))
    return s
def rows(s):
    # RSC rows: id:payload\n ; T rows are length-prefixed (utf-8 bytes)
    b=s.encode(); i=0; out={}
    while i<len(b):
        j=b.index(b':',i); rid=b[i:j].decode(); i=j+1
        if b[i:i+1]==b'T':
            c=b.index(b',',i); n=int(b[i+1:c],16); out[rid]=b[c+1:c+1+n].decode(); i=c+1+n
        else:
            e=b.find(b'\n',i); e=len(b) if e<0 else e
            p=b[i:e].decode()
            try: out[rid]=json.loads(p)
            except Exception: out[rid]=p
            i=e+1
    return out
def walk(o,path=''):
    yield path,o
    if isinstance(o,dict):
        for k,v in o.items(): yield from walk(v,path+'/'+k)
    elif isinstance(o,list):
        for i,v in enumerate(o): yield from walk(v,f'{path}/{i}')
