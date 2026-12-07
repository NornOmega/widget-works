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
    # a machine type is new only the first time it's owned (re-buying after a retool doesn't count)
    hi=0;ev=[e for e in ev if e['k']!='machine' or (e['v']>hi and not (hi:=e['v'])==None)];d['ev']=ev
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
    # the unlock ladder: Zing by 10 minutes, every core mechanic by 20, never two new mechanics inside 90 seconds
    LATE={'ops','buy'};RIDERS={'daily','col','idea','chal'};PAS=set(d.get('PASSIVE',[]))
    un={e['v']:e['t'] for e in ev if e['k']=='unlock' and e['v'] not in ('start',)}
    if 'use' in {e['k'] for e in ev} or un:
        z=un.get('zing');out.append(('T9 Zing opens',mmss(z) if z is not None else 'not within run',k in('avg','lazy'),z is not None and z<=600))
        core=[u for u in un if u not in LATE|RIDERS]
        out.append(('T10 core mechanics open by 20:00',f"{sum(1 for u in core if un[u]<=1200)} of {len(core)} by 20:00, last {max(core,key=lambda u:un[u]) if core else '-'} at {mmss(max(un[u] for u in core)) if core else '-'}",k in('avg','lazy'),bool(core) and all(un[u]<=1200 for u in core)))
        pt={e['v']:e.get('p',e['t']) for e in ev if e['k']=='unlock'};tl=sorted(pt[u] for u in un if u not in RIDERS and u in pt and pt[u] is not None);mg=min((y-x for x,y in zip(tl,tl[1:])),default=999)
        out.append(('T11 closest two unlocks (game clock)',f"{round(mg)}s apart",True,round(mg)>=90))
        uses={}
        for e in ev:
            if e['k']=='use': uses.setdefault(e['v'],[]).append(e['t'])
        rows=[];fu_ok=0;fu_n=0;ag_ok=0;ag_n=0;ONCE={'fac'}
        for u in sorted(un,key=lambda u:un[u]):
            us=[t for t in uses.get(u,[]) if t>=un[u]];first=us[0]-un[u] if us else None
            again=any(t-us[0]>=120 for t in us) if us else False
            if u not in PAS|RIDERS|LATE:
                fu_n+=1;fu_ok+=first is not None and first<=60
                if u not in ONCE and end-un[u]>=300: ag_n+=1;ag_ok+=again
            rows.append(f"      {u:6} opens {mmss(un[u])}  first use {('+'+str(first)+'s') if first is not None else 'never':>7}  used again {'yes' if again else 'no '}{'  (passive: counts when it delivers)' if u in PAS else ''}")
        d['_rows']=rows
        out.append(('T12 used within 60 s of opening / used again later',f"{fu_ok} of {fu_n} / {ag_ok} of {ag_n} (mechanics open at least 5 min)",k=='avg',fu_ok==fu_n and ag_ok==ag_n))
    print(f"\n== {f}  ({k}, {d['MIN']} min) ==")
    for name,val,applies,ok in out: print(f"  {'PASS' if ok else ('FAIL' if applies else 'info')}  {name}: {val}")
    for r in d.get('_rows',[]): print(r)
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
