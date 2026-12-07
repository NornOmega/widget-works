"""Solve landmark costs so the average player builds each landmark at a target session (sessions.py model),
then report what fast and lazy players get. Usage: python3 fit_lmb.py econ.json"""
import json, sys, math
sys.path.insert(0, __file__.rsplit('/', 1)[0]); import sessions, runmodel
K, KA, G = 6.0, 0.8, 1.5  # fitted to two simulator runs: 9 landmarks, each within one session
TARGET = [1, 4, 7, 10, 14, 18, 28, 42]  # 0-based session of the average player (3 a day): first on the first return, 6 by day 7, the 7th around day 10, the Omniforge around day 15
def fit(E):
    m = runmodel.Model(E, 1.5); L = [1e300] * 8
    for k in range(8):
        def when(x):
            L2 = L[:k] + [x] + [1e300] * (7 - k); b, _ = sessions.play(E, L2, 'avg', 14, K, KA, m, g=G)
            return b[k][0] if len(b) > k else 10 ** 9
        lo_ok = hi_ok = None; xs = [10 ** (e / 8) for e in range(40, 240)]
        good = [x for x in xs if when(x) == TARGET[k]]
        if not good:
            # nearest: smallest x that is not earlier than target
            good = [min((x for x in xs if when(x) >= TARGET[k]), default=xs[-1])]
        L[k] = float('%.2g' % math.sqrt(good[0] * good[-1]))
        print(f"district {k + 1}: target session {TARGET[k] + 1}, cost {L[k]:.3g} (range {good[0]:.3g}-{good[-1]:.3g})", flush=True)
    return L, m
if __name__ == '__main__':
    E = json.load(open(sys.argv[1])); L, m = fit(E); print('LMB', L)
    for kind in ['fast', 'avg', 'lazy']:
        for days in [7, 14]:
            b, plan = sessions.play(E, L, kind, days, K, KA, m, g=G); print(kind, days, 'days:', len(b), 'landmarks; sessions', [x[0] + 1 for x in b])
