"""A run of Widget Works as maths: buy whatever pays back fastest, stamp at a steady pace, and save up for a goal.
It reads the real prices and rates from the game (econ.json from `node econ.js`), so it follows the game when they change.

Scaling: every rate in a run is multiplied by the same M (patents, faction, stickers...), and the costs are not, so a run
with multiplier M is the M=1 run played M times faster. One curve, T1(L) = time from a fresh start to afford a goal
costing L at M=1, gives every run: T(M, L) = T1(L) / M. Catch-up uses the same curve: the output a run reaches at time t is
M * R1(t*M).

Usage: python3 runmodel.py econ.json [taps_per_second=1.5] [M=1]   prints T1 for goals 1e3..1e60
       import runmodel; m = runmodel.Model(econ); m.t1(L), m.rate_at(t)"""
import json, sys, math, bisect

class Model:
    def __init__(self, E, tps=1.5, gate=None):
        self.P = [(p[1], p[2]) for p in E['P']]; self.N = len(self.P)
        self.MS = E['MS']; self.TG = gate or E['TGATE']; self.tps = tps
        self.ups = {}; self.cups = []
        for u in E['U']:
            if u[0][0] == 'p':
                i, thr = u[0][1:].split('_'); self.ups.setdefault(int(i), []).append((int(thr), u[2]))
            else: self.cups.append(u[2])
        self.cups.sort(); self._run()

    def _mult(self, i, n, nu):  # one machine's output per unit: milestones and its own upgrades
        return 2 ** (sum(1 for m in self.MS if n >= m) + nu)

    def _run(self, Lmax=1e62, tmax=3e8):
        own = [0] * self.N; own[0] = 1; nu = [0] * self.N; k = 0; c = 0.0; t = 0.0
        rate = lambda: sum(own[i] * self.P[i][1] * self._mult(i, own[i], nu[i]) for i in range(self.N) if own[i])
        click = lambda cps: self.tps * (2 ** k + cps * .005 * k)
        ts, lifes, rates = [0.0], [0.0], []; life = 0.0
        def vis(i):
            T = i // 5
            if own[i] or i == 0: return True
            if T == 0: return own[i - 1] > 0
            return sum(own[(T - 1) * 5:(T - 1) * 5 + 5]) >= self.TG
        while life < Lmax and t < tmax:
            cps = rate(); inc = cps + click(cps); rates.append(inc)
            best = None
            for i in range(self.N):
                if not vis(i): continue
                n = own[i]; cost = self.P[i][0] * 1.15 ** n
                g = self.P[i][1] * ((n + 1) * self._mult(i, n + 1, nu[i]) - n * self._mult(i, n, nu[i]))
                cand = (cost / max(g, 1e-300) + max(0, cost - c) / inc, cost, 'm', i)
                if best is None or cand < best: best = cand
                if n and nu[i] < len(self.ups.get(i, [])):
                    thr, uc = sorted(self.ups[i])[nu[i]]
                    if n >= thr:
                        g = n * self.P[i][1] * self._mult(i, n, nu[i])
                        cand = (uc / g + max(0, uc - c) / inc, uc, 'u', i)
                        if cand < best: best = cand
            if k < len(self.cups):
                uc = self.cups[k]; g = self.tps * (2 ** k + cps * .005)
                cand = (uc / g + max(0, uc - c) / inc, uc, 'c', 0)
                if cand < best: best = cand
            _, cost, kind, i = best
            w = max(0.0, (cost - c) / inc); t += w; c += w * inc; life += w * inc
            c -= cost
            if kind == 'm': own[i] += 1
            elif kind == 'u': nu[i] += 1
            else: k += 1
            ts.append(t); lifes.append(life)
        self.ts, self.lifes, self.rates = ts, lifes, rates + [rate() + click(rate())]

    def rate_at(self, t):  # widgets a second at time t of an M=1 run
        j = max(0, bisect.bisect_right(self.ts, t) - 1); return self.rates[min(j, len(self.rates) - 1)]

    def t1(self, L):
        """Time from a fresh start to afford a goal costing L (M=1): keep buying while it gets you there sooner, then save."""
        best = 1e30
        for j in range(len(self.ts)):
            r = self.rates[j]; tt = self.ts[j] + L / r  # stop buying after step j, save from zero
            if tt < best: best = tt
            elif self.ts[j] > best: break
        return best

if __name__ == '__main__':
    E = json.load(open(sys.argv[1])); tps = float(sys.argv[2]) if len(sys.argv) > 2 else 1.5; M = float(sys.argv[3]) if len(sys.argv) > 3 else 1
    m = Model(E, tps)
    f = lambda s: f"{s/60:.1f} min" if s < 7200 else f"{s/3600:.1f} h"
    for e in range(3, 61, 3): print(f"goal 1e{e:<3} {f(m.t1(10.0 ** e) / M):>10}   output then {m.rate_at(m.t1(10.0 ** e)):.3g}/s")
