#!/bin/bash
# What the booted simulator uses: processes, memory, processor time.
top -l 1 -stats pid,mem > /tmp/t.top; ps -axo pid=,ppid=,time=,comm= > /tmp/t.ps
python3 - "$1" <<'P'
import re,sys
def mb(v):
  v=v.rstrip('+-');return float(re.match(r'[\d.]+',v)[0])*{'K':1/1024,'M':1,'G':1024,'B':1/1048576}[v[-1]]
def sec(t):
  s=0
  for x in t.replace('-',':').split(':'): s=s*60+float(x)
  return s
ps={}
for l in open('/tmp/t.ps'):
  a=l.split(None,3);ps[a[0]]=(a[1],a[2],a[3].strip())
r={p for p,v in ps.items() if 'launchd_sim' in v[2]}
def u(p):
  while p in ps:
    if p in r:return True
    p=ps[p][0]
n=m=c=0;q=False
for l in open('/tmp/t.top'):
  if l.startswith('PID'):q=True;continue
  a=l.split()
  if q and len(a)>1 and u(a[0]):n+=1;m+=mb(a[1]);c+=sec(ps[a[0]][1])
print('MEASURED',sys.argv[1],'processes',n,'memory MB',round(m),'cpu s',round(c))
P
