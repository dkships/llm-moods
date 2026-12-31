import sys,re
from html.parser import HTMLParser
VOID={'br','img','input','meta','link','hr','source','wbr','track','area','col','embed','path','circle','rect'}
class Node:
    def __init__(s,t,a,p): s.tag=t;s.a=dict(a);s.kids=[];s.p=p
class P(HTMLParser):
    def __init__(s): super().__init__(); s.root=Node('root',[],None); s.cur=s.root
    def handle_starttag(s,t,a):
        n=Node(t,a,s.cur); s.cur.kids.append(n)
        if t not in VOID: s.cur=n
    def handle_startendtag(s,t,a): s.cur.kids.append(Node(t,a,s.cur))
    def handle_endtag(s,t):
        n=s.cur
        while n and n.tag!=t: n=n.p
        if n: s.cur=n.p
    def handle_data(s,d): s.cur.kids.append(d)
def parse(h):
    p=P();p.feed(h);return p.root
def find(n,tag):
    if not isinstance(n,str):
        if n.tag==tag: yield n
        for k in n.kids: yield from find(k,tag)
def text(n):
    if isinstance(n,str): return n
    if n.tag in('script','style','svg'): return ''
    return ''.join(text(k) for k in n.kids)
