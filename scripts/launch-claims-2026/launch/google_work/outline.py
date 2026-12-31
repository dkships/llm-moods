import sys,re
from html.parser import HTMLParser
VOID={'img','br','meta','input','link','source','hr','path','circle','rect','use','wbr','area','col'}
class N:
    def __init__(s,t,a,p): s.t=t;s.a=dict(a);s.p=p;s.c=[]
class B(HTMLParser):
    def __init__(s): super().__init__(); s.root=N('root',[],None); s.cur=s.root
    def handle_starttag(s,t,a):
        n=N(t,a,s.cur); s.cur.c.append(n)
        if t not in VOID: s.cur=n
    def handle_startendtag(s,t,a): s.cur.c.append(N(t,a,s.cur))
    def handle_endtag(s,t):
        n=s.cur
        while n and n.t!=t: n=n.p
        if n and n.p: s.cur=n.p
    def handle_data(s,d): s.cur.c.append(d)
def tree(f):
    b=B(); b.feed(open(f).read()); return b.root
def walk(n):
    yield n
    for c in n.c:
        if isinstance(c,N): yield from walk(c)
def text(n):
    if isinstance(n,str): return n
    if n.t in('script','style','svg'): return ''
    if n.t=='br': return ' '
    return ''.join(text(c) for c in n.c)
