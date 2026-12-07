"""Districts: the retool plan as numbers. For each district, a target run length (active play) and a multiplier
step; the run model gives the landmark cost that makes the run that long, and the catch-up time.
Usage: python3 districts.py econ.json [K=2.8] [step=4] [taps=1.5]
K is the game's own multiplier at the start of run 1 (roles, boosters, rewards), fitted to the simulator (fit in RETOOL.md).
Run d has multiplier M_d = K * step^(d-1): patents add a fixed step per district, earned by building the landmark."""
import json, sys, math
sys.path.insert(0, __file__.rsplit('/', 1)[0]); import runmodel
NAMES = ['The Works', 'The Lane', 'The Market', 'The Docks', 'The Back Room', 'The Exchange', 'The Square', 'The Omniforge']
TARGET = [25, 45, 60, 75, 90, 100, 110, 120]  # minutes of active play per run

def inv(m, T):  # landmark cost whose run takes T seconds at M=1
    lo, hi = 1.0, 1e60
    for _ in range(200):
        mid = math.sqrt(lo * hi)
        if m.t1(mid) < T: lo = mid
        else: hi = mid
    return lo

def plan(E, K=2.8, step=4.0, tps=1.5, target=TARGET):
    m = runmodel.Model(E, tps); rows = []; prev = None
    for d, T in enumerate(target):
        M = K * step ** d; L = inv(m, T * 60 * M); tend = m.t1(L)  # tend on the M=1 clock
        out = M * m.rate_at(tend)
        catch = None
        if prev:
            # first moment this run's output reaches the previous run's final output
            lo, hi = 0.0, T * 60
            if M * m.rate_at(hi * M) >= prev:
                for _ in range(60):
                    mid = (lo + hi) / 2
                    if M * m.rate_at(mid * M) >= prev: hi = mid
                    else: lo = mid
                catch = hi
        rows.append(dict(d=d + 1, name=NAMES[d], minutes=T, M=M, L=L, out=out, catch=catch, share=None if catch is None else catch / (T * 60)))
        prev = out
    return rows

if __name__ == '__main__':
    E = json.load(open(sys.argv[1])); K = float(sys.argv[2]) if len(sys.argv) > 2 else 2.8
    step = float(sys.argv[3]) if len(sys.argv) > 3 else 4; tps = float(sys.argv[4]) if len(sys.argv) > 4 else 1.5
    print(f"K={K} step=x{step} per district")
    for r in plan(E, K, step, tps):
        cu = '—' if r['catch'] is None else '%.0f min (%.0f%%)' % (r['catch'] / 60, r['share'] * 100)
        print(f"{r['d']} {r['name']:<14} {r['minutes']:>4} min  M x{r['M']:<10.3g} landmark {r['L']:<10.3g} output at end {r['out']:<10.3g}/s  catch-up {cu}")
