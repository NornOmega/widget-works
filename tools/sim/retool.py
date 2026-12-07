"""Retool pacing from the simulator's samples: when each retool happens, how many patents it gave,
and how long the new run takes to get back to the old run's best output (catch-up).
Usage: python3 retool.py days_run.json[:label] ...
A retool that takes under 10% of the previous run to catch up is marked SKIP: it barely changed anything."""
import json, sys
def runs(path):
    d = json.load(open(path)); return d, runs_from(d)
def runs_from(d):
    S = d['samp']; out = []; best = 0; k0 = None; last = None
    for s in S:
        if last and s['ret'] > last['ret']:
            out.append({'ret': s['ret'], 'g': s['g'], 'day': s['d'], 'pat': s.get('pat'), 'best': best, 'start': k0, 'catch': None})
            best = 0; k0 = s['g']
        if k0 is None: k0 = s['g']
        best = max(best, s.get('st') or 0)
        if out and out[-1]['catch'] is None and (s.get('st') or 0) >= out[-1]['best']: out[-1]['catch'] = s['g'] - out[-1]['g']
        last = s
    return out
fmt = lambda s: '—' if s is None else (f"{s/3600:.1f} h" if s >= 3600 else f"{s/60:.0f} min")
if __name__ == '__main__':
    for a in sys.argv[1:]:
        p, _, lab = a.partition(':'); d, R = runs(p); total = d['samp'][-1]['g']
        print(f"\n{lab or p}: {d['kind']}, {len(d['ses'])} sessions, {fmt(total)} played, {len(R)} retools")
        print(f"{'#':>3} {'day':>4} {'played at':>10} {'run length':>11} {'patents':>8} {'catch-up':>9}  share")
        for i, r in enumerate(R):
            ln = r['g'] - (r['start'] or 0); sh = (r['catch'] / ln) if (r['catch'] is not None and ln) else None
            print(f"{r['ret']:>3} {r['day']:>4} {fmt(r['g']):>10} {fmt(ln):>11} {str(r['pat']):>8} {fmt(r['catch']):>9}  {'' if sh is None else f'{sh:.0%}'}{'  SKIP' if sh is not None and sh < .1 else ''}")
