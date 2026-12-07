"""Check simulated runs against TARGETS.md and draw their curves. Usage: python3 analyze.py run1.json [run2.json ...] [--png out.png]"""
import json,sys
args=[a for a in sys.argv[1:] if not a.startswith('--')];png=sys.argv[sys.argv.index('--png')+1] if '--png' in sys.argv else None
if png in args: args.remove(png)
NEW={'unlock','machine','chapter','faction'}
def mmss(s): return f"{int(s)//60}:{int(s)%60:02d}"
def gaps(ev,a,b):
    ts=[a]+[e['t'] for e in ev if e['k'] in NEW and a<=e['t']<=b]+[b]
    best=(0,a)
    for x,y in zip(ts,ts[1:]):
        if y-x>best[0]: best=(y-x,x)
    return best
res={}
for f in args:
    d=json.load(open(f));ev=d['ev'];k=d['kind'];end=d['MIN']*60;last=d['samp'][-1]
    out=[]
    fac=next((e['t'] for e in ev if e['k']=='unlock' and e['v']=='fac'),None)
    out.append(('T1 faction choice opens',mmss(fac) if fac is not None else 'never',k in('avg','lazy'),fac is not None and fac<=180))
    g=gaps(ev,0,min(600,end));out.append(('T2 longest empty stretch 0-10 min',f"{g[0]}s from {mmss(g[1])}",k=='avg',g[0]<=90))
    if end>600:
        g=gaps(ev,600,min(1800,end));out.append(('T3 longest empty stretch 10-30 min',f"{g[0]}s from {mmss(g[1])}",k=='avg',g[0]<=180))
    sh=(last['rwM']+last['rwO'])/max(last['life'],1);out.append(('T4 widgets from missions, orders, ideas, crates',f"{sh*100:.0f}%",True,sh<=.25))
    zl=[e for e in ev if e['k']=='zing-leak'];out.append(('T5 Zing shown too early',f"{len(zl)} times"+(f": {zl[0]['v']!r} at {mmss(zl[0]['t'])}" if zl else ''),True,not zl))
    # a window counts as stuck when it stays on screen 10 seconds or more despite the player pressing things
    ts=sorted(e['t'] for e in ev if e['k']=='stuck');runs=[];
    for t in ts:
        if runs and t-runs[-1][1]<=1: runs[-1][1]=t
        else: runs.append([t,t])
    st=[r for r in runs if r[1]-r[0]>=10]
    out.append(('T6 stuck windows (10s+) / script errors',f"{len(st)} / {len(d['errs'])}",True,not st and not d['errs']))
    print(f"\n== {f}  ({k}, {d['MIN']} min) ==")
    for name,val,applies,ok in out: print(f"  {'PASS' if ok else ('FAIL' if applies else 'info')}  {name}: {val}")
    res[f]=d
# T7: --retool first_run.json after_retool.json : how long the climb back to the first run's final output takes
if '--retool' in sys.argv:
    a,b=sys.argv[sys.argv.index('--retool')+1:sys.argv.index('--retool')+3]
    A=json.load(open(a));B=json.load(open(b))
    rate=lambda s:[(y['t'],(y['made']-x['made'])/10) for x,y in zip(s,s[1:])]
    ra=rate(A['samp']);goal=sum(v for _,v in ra[-6:])/6;tA=A['MIN']*60
    hit=next((t for t,v in rate(B['samp']) if v>=goal),None)
    rb=rate(B['samp']);tB=B['MIN']*60
    # a run that ends before recovery still passes if it lasted past the minimum
    ok=(hit if hit is not None else tB)>=.35*tA
    milestones=' · '.join(f"{int(f*100)}% at {mmss(next((t for t,v in rb if v>=f*goal),None)) if any(v>=f*goal for _,v in rb) else 'not yet'}" for f in (.01,.1,.5))
    print(f"\n== T7 retool recovery ==\n  {'PASS' if ok else 'FAIL'}  back to {goal:.3g}/s after {mmss(hit) if hit is not None else 'more than '+mmss(tB)} (first run took {mmss(tA)}; target at least {mmss(.35*tA)})\n        climb back: {milestones}; best reached {max(v for _,v in rb)/goal:.1%} of the old rate")
if png:
    import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
    fig,ax=plt.subplots(1,3,figsize=(16,4.4),gridspec_kw={'width_ratios':[1,1,1.3]})
    names=[]
    for n,(f,d) in enumerate(res.items()):
        nm=f.split('/')[-1].replace('.json','').replace('_',' ');names.append(nm)
        s=d['samp'];t=[x['t']/60 for x in s]
        cps=[max((s[min(len(s)-1,k+3)]['made']-s[max(0,k-3)]['made'])/((min(len(s)-1,k+3)-max(0,k-3))*10),1e-9) for k in range(1,len(s))]
        ax[0].plot(t[1:],cps,label=nm)
        ax[1].plot(t,[100*(x['rwM']+x['rwO'])/max(x['life'],1) for x in s],label=nm)
        for k,mk,col in (('unlock','o','#d9534f'),('machine','s','#2c7fb8'),('chapter','*','#e0a020'),('faction','D','#2ca25f')):
            xs=[e['t']/60 for e in d['ev'] if e['k']==k];ax[2].scatter(xs,[n]*len(xs),marker=mk,c=col,s=46,label=k if n==0 else None,zorder=3)
        ts=sorted([0]+[e['t'] for e in d['ev'] if e['k'] in NEW]+[d['MIN']*60]);g=max(zip([b-a for a,b in zip(ts,ts[1:])],ts),default=(0,0))
        ax[2].plot([g[1]/60,(g[1]+g[0])/60],[n-.28,n-.28],c='#555',lw=3);ax[2].text((g[1]+g[0]/2)/60,n-.45,f"longest gap {g[0]}s",ha='center',va='top',fontsize=7.5,color='#555')
    ax[0].set_yscale('log');ax[0].set_title('Machine output (widgets/s)');ax[0].set_xlabel('minutes played')
    ax[1].set_title('% of widgets from missions, orders, ideas, crates');ax[1].axhline(25,ls='--',c='grey');ax[1].set_xlabel('minutes played')
    ax[2].set_yticks(range(len(names)));ax[2].set_yticklabels(names);ax[2].set_ylim(-.8,len(names)-.4);ax[2].set_title('Something new: unlocks, new machines, chapters, faction');ax[2].set_xlabel('minutes played');ax[2].legend(fontsize=7.5,loc='upper right',ncol=4)
    for a in ax[:2]: a.legend(fontsize=8);a.grid(alpha=.3)
    ax[2].grid(alpha=.3,axis='x')
    fig.tight_layout();fig.savefig(png,dpi=110)
