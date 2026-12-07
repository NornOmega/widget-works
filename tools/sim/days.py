"""Check 14-day runs (days.js) against T14-T20 in TARGETS.md and draw their charts.
Usage: python3 days.py days_fast.json days_avg.json days_lazy.json [--png out.png]"""
import json, sys
args = [a for a in sys.argv[1:] if not a.startswith('--')]; png = sys.argv[sys.argv.index('--png') + 1] if '--png' in sys.argv else None
if png in args: args.remove(png)
NEW = {'unlock', 'machine', 'chapter', 'faction', 'research'}
DECIDE_USE = {'res', 'syn', 'trade', 'zing', 'fac', 'idea'}
HIGH = {'level', 'claim', 'gain'} | NEW
COL = {'fast': '#257de0', 'avg': '#f47230', 'lazy': '#00b894'}
def mmss(s): return f"{int(s) // 60}:{int(s) % 60:02d}"
runs = [json.load(open(f)) for f in args]
for R in runs:  # runs made before 'rebuy' existed: every rise in machine types was logged as 'machine'
    if not any(e['k'] == 'rebuy' for e in R['ev']):
        best = 0
        for e in list(R['ev']):
            if e['k'] == 'machine':
                e['k'] = 'rebuy'
                if e['v'] > best: best = e['v']; R['ev'].append({**e, 'k': 'machine'})
        R['ev'].sort(key=lambda e: e['g'])
out_all = {}
for R in runs:
    k = R['kind']; ses = R['ses']; ev = R['ev']; out = []
    by = {s['si']: [e for e in ev if e['si'] == s['si']] for s in ses}
    def first(si, kinds): return min((e['ss'] for e in by[si] if e['k'] in kinds), default=None)
    # T14: a gain or a new machine within 30 s of coming back after 4 h or more
    rets = [s for s in ses if s['gapH'] >= 4]; bad = [s for s in rets if (first(s['si'], {'gain', 'machine', 'rebuy'}) or 999) > 30]
    out.append(('T14 gain within 30 s of a return after 4 h+', f"{len(rets) - len(bad)} of {len(rets)} returns" + (f"; slowest: day {bad[0]['d'] + 1} session {bad[0]['k'] + 1} ({first(bad[0]['si'], {'gain', 'machine', 'rebuy'})} s)" if bad else ''), True, not bad))
    # T15: the longest wait for a gain is at most half the session
    worst = []; R['_wait'] = []
    for s in ses:
        pts = [0] + sorted({e['ss'] for e in by[s['si']] if e['k'] in ('gain', 'machine', 'rebuy')}) + [s['len']]
        w = max(b - a for a, b in zip(pts, pts[1:])); R['_wait'].append((s, w))
        if w > s['len'] / 2: worst.append((s, w))
    out.append(('T15 wait for a gain at most half the session', f"{len(ses) - len(worst)} of {len(ses)} sessions" + (f"; first miss: day {worst[0][0]['d'] + 1} session {worst[0][0]['k'] + 1}, {worst[0][1]} s of {worst[0][0]['len']} s" if worst else ''), k in ('avg', 'lazy'), not worst))
    # T16: a decision and something new in every session to day 7
    wk = [s for s in ses if s['d'] < 7]
    def dec(si): return any(e['k'] == 'decision' or (e['k'] == 'use' and e['v'] in DECIDE_USE) for e in by[si])
    def new(si): return any(e['k'] in NEW for e in by[si])
    miss = [s for s in wk if not (dec(s['si']) and new(s['si']))]
    out.append(('T16 a decision and something new, every session to day 7', f"{len(wk) - len(miss)} of {len(wk)}" + (f"; missing in day {miss[0]['d'] + 1} session {miss[0]['k'] + 1} ({'no decision' if not dec(miss[0]['si']) else 'nothing new'})" if miss else ''), k == 'avg', not miss))
    # T17: the last 2 minutes hold a high
    hi = [s for s in ses if any(e['k'] in HIGH and e['ss'] >= s['len'] - 120 for e in by[s['si']])]
    out.append(('T17 sessions ending on a high (last 2 min)', f"{len(hi)} of {len(ses)} ({100 * len(hi) / max(1, len(ses)):.0f}%)", k == 'avg', len(hi) >= .8 * len(ses)))
    # T18: first retool on day 1, and back to 10 machine types in under half the first time
    # (10, because the first five survive a retool, so 5 would prove nothing)
    rt = next((e for e in ev if e['k'] == 'retool'), None)
    m10 = next((x['g'] for x in R['samp'] if x['kinds'] >= 10), None)
    if rt:
        back = next((x['g'] for x in R['samp'] if x['g'] > rt['g'] and x['ret'] >= 1 and x['kinds'] >= 10), None)
        txt = f"day {rt['d'] + 1} after {mmss(rt['g'])} of play; 10 machine types took {mmss(m10) if m10 else '?'} the first time, {mmss(back - rt['g']) if back else 'not reached'} after"
        ok = rt['d'] == 0 and back is not None and m10 and back - rt['g'] < m10 / 2
    else: txt, ok = 'no retool in 14 days', False
    out.append(('T18 first retool on day 1, and a speed-up after it', txt, k == 'avg', ok))
    # T19: something new on the last day; content runway
    last = max(s['d'] for s in ses); nl = sum(1 for s in ses if s['d'] == last for e in by[s['si']] if e['k'] in NEW)
    S = R['samp']; fin = S[-1]; wk2 = [x for x in S if x['d'] >= last - 6]
    # machine types by the most ever owned (a retool drops the count, not the progress)
    mx = lambda key, xs: max((x[key] for x in xs), default=0)
    rate = lambda key: (mx(key, wk2) - mx(key, [x for x in S if x['g'] < wk2[0]['g']])) / max(1, wk2[-1]['d'] - wk2[0]['d'] + 1)
    run = []
    for key, tot, nm in (('kinds', 50, 'machine types'), ('ch', 14, 'chapters')):
        r = rate(key); fin = {key: mx(key, S)}; left = tot - fin[key]
        run.append(f"{nm} {fin[key]}/{tot}, " + ('all done' if left <= 0 else (f"{left / r:.0f} more days at {r:.2f}/day" if r > 0 else 'none in the last week')))
    R['_runway'] = run
    out.append(('T19 something new on the last day', f"{nl} new things on day {last + 1}. Runway: " + '; '.join(run), k == 'avg', nl > 0))
    # T20: nothing goes down while away
    loss = []
    for s in ses:
        b, a = s.get('before'), s.get('start')
        if not b or not a: continue
        for key in ('c', 'own', 'kinds', 'dn', 'lvl', 'ret'):
            if a.get(key, 0) < b.get(key, 0) * (1 - 1e-9): loss.append(f"{key} {b[key]:.4g}→{a[key]:.4g} (day {s['d'] + 1} session {s['k'] + 1}, {s['gapH']} h away)")
    out.append(('T20 nothing lost while away', f"{len(loss)} losses" + (f": {loss[0]}" if loss else '') + (f"; days skipped {', '.join(str(d + 1) for d in R['SCH']['skip'])}" if R['SCH']['skip'] else ''), True, not loss))
    # a window counts as stuck when it stays 10 s or more while the player keeps pressing (as in analyze.py)
    runs_ = []
    for e in sorted((e for e in ev if e['k'] == 'stuck'), key=lambda e: e['g']):
        if runs_ and e['g'] - runs_[-1][1] <= 1: runs_[-1][1] = e['g']
        else: runs_.append([e['g'], e['g'], e['v'], e['d']])
    st = [r for r in runs_ if r[1] - r[0] >= 10]
    out.append(('T6 stuck windows (10s+) / script errors over 14 days', f"{len(st)} / {len(R['errs'])}" + (f": '{st[0][2]}' on day {st[0][3] + 1}" if st else '') + (f": {R['errs'][0][:80]}" if R['errs'] else ''), True, not st and not R['errs']))
    print(f"\n== {k}: {len(ses)} sessions, {sum(s['len'] for s in ses) / 60:.0f} min played over {R['DAYS']} days ==")
    for name, val, applies, ok in out: print(f"  {'PASS' if ok else ('FAIL' if applies else 'info')}  {name}: {val}")
    out_all[k] = out
if png:
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    plt.rcParams.update({'font.size': 9, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#999', 'axes.labelcolor': '#333', 'xtick.color': '#555', 'ytick.color': '#555'})
    fig, ax = plt.subplots(2, 2, figsize=(14, 8.4))
    for R in runs:
        k = R['kind']; c = COL[k]; S = R['samp']; day = lambda x: x['d'] + (x['si'] - min(s['si'] for s in R['ses'] if s['d'] == x['d'])) / 4 + x['ss'] / 86400 * 20
        xs = [day(x) + 1 for x in S]
        ax[0][0].plot(xs, [max(x['st'], 1e-3) for x in S], c=c, lw=2, label=k)
        ax[0][1].plot(xs, [x['kinds'] for x in S], c=c, lw=2, label=k)
        ws = R['_wait']; ax[1][0].scatter([s['d'] + 1 + s['k'] / 5 for s, w in ws], [w / s['len'] for s, w in ws], c=c, s=22, label=k, edgecolors='white', linewidths=.8, zorder=3)
        D = max(s['d'] for s in R['ses']) + 1; per = [sum(1 for e in R['ev'] if e['d'] == d and e['k'] in NEW) for d in range(D)]
        off = {'fast': -.27, 'avg': 0, 'lazy': .27}[k]; ax[1][1].bar([d + 1 + off for d in range(D)], per, width=.25, color=c, label=k)
    ax[0][0].set_yscale('log'); ax[0][0].set_title('Steady output (widgets a second), by day', loc='left', fontweight='bold')
    ax[0][1].set_title('Machine types owned (of 50)', loc='left', fontweight='bold')
    ax[1][0].axhline(.5, ls='--', c='#888', lw=1); ax[1][0].text(14.9, .51, 'T15 limit: half the session', ha='right', va='bottom', fontsize=8, color='#555')
    ax[1][0].set_title('Longest wait for a gain, as a share of the session', loc='left', fontweight='bold'); ax[1][0].set_ylim(0, 1.02)
    ax[1][1].set_title('New things a day (unlocks, machine types, chapters, factions)', loc='left', fontweight='bold')
    for a in ax.flat: a.set_xlabel('day'); a.grid(alpha=.25, lw=.6); a.legend(frameon=False, fontsize=8); a.set_xlim(.6, 15.2)
    fig.tight_layout(); fig.savefig(png, dpi=130); print('wrote', png)
