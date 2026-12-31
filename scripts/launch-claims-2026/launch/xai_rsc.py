import re,json,sys
def payload(f):
    s=open(f).read()
    return ''.join(json.loads('"'+m+'"') for m in re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)',s))
