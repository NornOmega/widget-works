"""Districts with real sessions: the run model played on the simulator's own session schedule, with away earnings.

Why: the simulated average player plays three 8-12 minute sessions a day and is away 4-7 hours between them.
Away pay (about half of steady output, up to 8 hours) is 10-16 times what a session's active play makes, so it,
not active minutes, sets how fast districts go. districts.py counts active minutes only.

The model, on the M=1 curve from runmodel.py (a run with multiplier M is the M=1 run played M times faster):
- active play for dt seconds moves the run along the curve by K * 1.5^d * dt   (K: the game's own boosts, orders, crates)
- an absence of H hours adds Ka * 1.5^d * rate_at(t) * min(H, 8) * 3600 widgets, which moves the run to where that
  many more widgets have been made                                                   (Ka: away pay, fitted)
- the landmark of district d is built once the run reaches t1(L_d)
- d is the district; patents step the multiplier x1.5 per district, and the game's own boosts grow by g per district too
  (research, rarities, stickers, relics and away perks open district by district: fitted g)

Usage: python3 sessions.py econ.json [kind=avg] [days=7]            plan with the costs in the game (read from LMB)
       import sessions; sessions.play(E, LMB, kind, days, K, Ka)  -> list of (session index, district built)"""
import json, sys, math, bisect, re
sys.path.insert(0, __file__.rsplit('/', 1)[0]); import runmodel

SCH = {'fast': dict(n=4, len=(12, 15), gap=(3, 5), skip=[]), 'avg': dict(n=3, len=(8, 12), gap=(4, 7), skip=[]),
       'lazy': dict(n=2, len=(5, 8), gap=(8, 10), skip=[4, 9])}
SEED = {'fast': 11, 'avg': 22, 'lazy': 33}

def schedule(kind, days):
    """The exact plan days.js uses: [(day, start seconds, length seconds)]."""
    s = SCH[kind]; seed = [SEED[kind]]
    def rnd():
        seed[0] = (seed[0] * 1664525 + 1013904223) % 4294967296; return seed[0] / 4294967296
    between = lambda ab: ab[0] + (ab[1] - ab[0]) * rnd()
    plan = []
    for d in range(days):
        if d in s['skip']: continue
        t = d * 86400 + rnd() * 3600
        for k in range(s['n']):
            ln = round(between(s['len']) * 60); plan.append((d, t, ln)); t += ln + between(s['gap']) * 3600
    return plan

def lm_cost(LMB, k): return LMB[k] if k < 8 else min(1e300, LMB[7] * 7.0 ** min(k - 7, 300))

def play(E, LMB, kind='avg', days=7, K=8.0, Ka=0.45, m=None, step=1.5, g=1.0):
    m = m or runmodel.Model(E, 1.5)
    ts, lifes = m.ts, m.lifes
    life_at = lambda t: lifes[max(0, bisect.bisect_right(ts, t) - 1)] + m.rate_at(t) * (t - ts[max(0, bisect.bisect_right(ts, t) - 1)])
    def t_of_life(L):
        j = bisect.bisect_right(lifes, L) - 1; j = max(0, min(j, len(ts) - 1))
        return ts[j] + (L - lifes[j]) / max(m.rate_at(ts[j]), 1e-300)
    plan = schedule(kind, days); d = 0; t = 0.0; built = []; prev_end = None; need = m.t1(lm_cost(LMB, 0))
    for si, (day, at, ln) in enumerate(plan):
        if prev_end is not None:
            H = min((at - prev_end) / 3600, 8.0)
            t = t_of_life(life_at(t) + Ka * (step * g) ** d * m.rate_at(t) * H * 3600)
        left = float(ln)
        while left > 0 and d < 12:
            if t >= need:  # build at once, start the next district
                built.append((si, d + 1, ln - left)); d += 1; t = 0.0; need = m.t1(lm_cost(LMB, d)); continue
            v = K * (step * g) ** d; dt = min(left, (need - t) / v); t += v * dt; left -= dt
            if left <= 1e-9 and t >= need - 1e-9: built.append((si, d + 1, ln)); d += 1; t = 0.0; need = m.t1(lm_cost(LMB, d))
        prev_end = at + ln
    return built, plan

def lmb_from_game(path):
    s = open(path).read(); return [float(x) for x in re.search(r'const LMB=\[([^\]]*)\]', s).group(1).split(',')]

if __name__ == '__main__':
    E = json.load(open(sys.argv[1])); kind = sys.argv[2] if len(sys.argv) > 2 else 'avg'; days = int(sys.argv[3]) if len(sys.argv) > 3 else 7
    LMB = lmb_from_game(__file__.rsplit('/', 3)[0] + '/www/index.html')
    built, plan = play(E, LMB, kind, days)
    print(f"{kind}, {days} days, {len(plan)} sessions; landmarks built:")
    for si, dd, sec in built: print(f"  district {dd} done in session {si + 1} (day {plan[si][0] + 1}), {sec / 60:.0f} min into it")
