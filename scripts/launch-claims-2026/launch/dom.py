from html.parser import HTMLParser
VOID={'br','img','meta','link','input','hr','source','area','base','col','embed','wbr','track','param'}
class N:
    def __init__(s,tag,attrs,parent): s.tag=tag;s.attrs=dict(attrs);s.kids=[];s.parent=parent
    @property
    def cls(s): return s.attrs.get('class') or ''
    def text(s):
        if s.tag in('script','style'): return ''
        out=[]
        for k in s.kids:
            if isinstance(k,str): out.append(k)
            else:
                if k.tag=='br': out.append('\n')
                elif k.tag in ('p','li','div','tr','h1','h2','h3','h4','td','th','figcaption'): out.append(' '+k.text()+' ')
                else: out.append(k.text())
        return ''.join(out)
    def iter(s):
        for k in s.kids:
            if isinstance(k,N):
                yield k; yield from k.iter()
class B(HTMLParser):
    def __init__(s): super().__init__(convert_charrefs=True); s.root=N('root',[],None); s.cur=s.root
    def handle_starttag(s,t,a):
        n=N(t,a,s.cur); s.cur.kids.append(n)
        if t not in VOID: s.cur=n
    def handle_startendtag(s,t,a): s.cur.kids.append(N(t,a,s.cur))
    def handle_endtag(s,t):
        n=s.cur
        while n is not s.root and n.tag!=t: n=n.parent
        if n is not s.root: s.cur=n.parent
    def handle_data(s,d): s.cur.kids.append(d)
def parse(p):
    b=B(); b.feed(open(p,encoding='utf-8').read()); return b.root
