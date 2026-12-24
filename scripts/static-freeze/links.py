import os,re,sys,collections
OUT=sys.argv[1]; miss=collections.Counter(); ex={}
def exists(path):
    path=path.split('#')[0].split('?')[0]
    if not path or path=='/': return True
    p=os.path.join(OUT,path.lstrip('/'))
    return os.path.isfile(p) or os.path.isfile(os.path.join(p,'index.html')) or os.path.isfile(p+'.html')
for d,_,ns in os.walk(OUT):
    for n in ns:
        if not n.endswith('.html'): continue
        s=open(os.path.join(d,n),encoding='utf-8').read()
        for m in re.finditer(r'(?:href|src)="((?:https://(?:www\.)?petrolprice\.xyz)?/[^"]*)"',s):
            u=re.sub(r'^https://(www\.)?petrolprice\.xyz','',m.group(1))
            if u.startswith('//'): continue
            if not exists(u): miss[u.split('?')[0]]+=1; ex.setdefault(u.split('?')[0],os.path.relpath(os.path.join(d,n),OUT))
for u,c in miss.most_common(40): print(c,u,'e.g.',ex[u])
print('distinct missing:',len(miss))
