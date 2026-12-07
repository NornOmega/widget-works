"""Turn playtesters' backup codes into play stats, and set them beside the simulated players.
Usage: python3 stats.py codes.txt [days_fast.json days_avg.json days_lazy.json]
codes.txt holds one line per tester: a name, a space, then the backup code (WW1.…), exactly as copied from the game."""
import sys, json, base64, datetime, statistics
from urllib.parse import unquote

def decode(code):
    code = code.strip()
    if not code.startswith('WW1.'): raise ValueError('not a Widget Works backup code')
    raw = base64.b64decode(code[4:] + '=' * (-len(code[4:]) % 4)).decode('latin-1')
    return json.loads(raw.encode('latin-1').decode('utf-8'))

def kinds(S): return sum(1 for n in S.get('own', []) if n > 0)

def summary(S):
    st = S.get('st', {}); L = st.get('ses', [])
    day0 = datetime.date.fromtimestamp(L[0][0] / 1000) if L else None
    days = {}
    for t, sec in L:
        d = (datetime.date.fromtimestamp(t / 1000) - day0).days
        days.setdefault(d, []).append(sec)
    lens = [sec / 60 for t, sec in L if sec >= 20]
    gaps = [(b[0] - (a[0] + a[1] * 1000)) / 36e5 for a, b in zip(L, L[1:])]
    return {
        'days with play': f"{len(days)} of {max(days) + 1 if days else 0}",
        'sessions': len(L),
        'sessions a day (median)': statistics.median([len(v) for v in days.values()]) if days else 0,
        'minutes a session (median)': round(statistics.median(lens), 1) if lens else 0,
        'hours between sessions (median)': round(statistics.median(gaps), 1) if gaps else '-',
        'minutes played in total': round((st.get('play') or 0) / 60),
        'level': (S.get('lvl') or 0) + 1,
        'machine types': kinds(S),
        'retools': st.get('ret', 0),
        'chapter': (S.get('story') or {}).get('ch', 0),
        'faction': S.get('fac') or '-',
        'factions open': len(S.get('fxk') or []),
        'Zing choice': (S.get('zg') or {}).get('dec') or '-',
        'research done': len((S.get('rs') or {}).get('done') or []),
        'links wired': len(S.get('links') or []),
        'trade routes': len((S.get('tr') or {}).get('r') or {}),
        'missions / orders': f"{st.get('mis', 0)} / {st.get('ord', 0)}",
        'daily gifts opened': (S.get('daily') or {}).get('n', 0),
        'wheel spins': st.get('spin', 0),
        '_byday': {d: (len(v), round(sum(v) / 60)) for d, v in sorted(days.items())},
    }

WPM = 230
def reading(S):
    """Story windows read or skipped: a window counts as read if it stayed open for at least 40% of its reading time
    at 230 words a minute (a quick reader skims; a skipper closes it in a second or two)."""
    rd = (S.get('story') or {}).get('rd') or {}; out = []
    for k, (sec, words, n) in rd.items():
        need = words * 60 / WPM
        out.append((k, sec, words, n, 'read' if sec >= .4 * need else 'skipped'))
    return out

def sim_at(R, day):
    S = [x for x in R['samp'] if x['d'] < day]
    if not S: return None
    x = S[-1]; return {'level': x['lvl'] + 1, 'machine types': x['kinds'], 'retools': x['ret'], 'chapter': x['ch']}

if __name__ == '__main__':
    lines = [l.split(None, 1) for l in open(sys.argv[1]) if l.strip()]
    sims = [json.load(open(f)) for f in sys.argv[2:]]
    for name, code in lines:
        try: s = summary(decode(code))
        except Exception as e: print(f"\n== {name}: could not read the code ({e}) =="); continue
        print(f"\n== {name} ==")
        for k, v in s.items():
            if not k.startswith('_'): print(f"  {k:34} {v}")
        rd = reading(decode(code))
        if rd:
            r = [x for x in rd if x[4] == 'read']; sk = [x for x in rd if x[4] == 'skipped']
            print(f"  story windows read / skipped:      {len(r)} / {len(sk)}")
            for kind in ('letter', 'dec', 'inc', 'note', 'guild'):
                a = [x for x in rd if x[0].split(':')[0] == kind]
                if a: print(f"    {kind:7} read {sum(1 for x in a if x[4] == 'read')} of {len(a)}; skipped: {', '.join(x[0].split(':', 1)[1] for x in a if x[4] == 'skipped') or 'none'}")
        print('  by day (sessions, minutes):', ', '.join(f"day {d + 1}: {n}, {m}" for d, (n, m) in s['_byday'].items()))
        if sims and s['_byday']:
            day = max(s['_byday']) + 1
            print(f"  simulated players after {day} day(s):")
            for R in sims:
                a = sim_at(R, day)
                if a: print(f"    {R['kind']:5} level {a['level']}, {a['machine types']} machine types, {a['retools']} retools, chapter {a['chapter']}")
