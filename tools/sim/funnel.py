"""Read players' backup codes (WW1.…) and report what they did, from the event log the game keeps in the save.

Usage: python3 funnel.py codes.txt [more files…]     one backup code per line (blank lines and anything else are skipped)

Reports, over all players:
- the first-time funnel: how many reached each step, and the median minutes of play to get there;
- return: day 2 (any session 24-48 h after the factory was born) and day 7 (144-168 h), as in the cohort plan;
- sessions: how many, how long, stamps per minute;
- which windows and tabs people open.
Entries: "<seconds since born, base 36><code><detail>"; codes are listed in the game next to elog()."""
import sys, json, base64, re, statistics as st
from urllib.parse import unquote

STEPS = [('first stamp', lambda e: e[1] == 'T'), ('first machine bought', lambda e: e[1] == 'B'),
         ('faction chosen', lambda e: e[1] == 'F'), ('first order delivered', lambda e: e[1] == 'O'),
         ('chapter 1 finished', lambda e: e[1] == 'C' and e[2] == '1'), ('second machine type', None),
         ('chapter 3 finished', lambda e: e[1] == 'C' and e[2] == '3'), ('first landmark built', lambda e: e[1] == 'R' and e[2] == '1'),
         ('second landmark', lambda e: e[1] == 'R' and e[2] == '2'), ('came back (session 2)', None)]

def decode(code):
    code = code.strip()
    if not code.startswith('WW1.'): return None
    try:
        raw = base64.b64decode(code[4:] + '=' * (-len(code[4:]) % 4)).decode('latin-1')
        return json.loads(raw.encode('latin-1').decode('utf-8'))
    except Exception:
        try: return json.loads(unquote(base64.b64decode(code[4:]).decode('latin-1')))
        except Exception: return None

def events(save):
    L = save.get('elog') or {}; out = []
    for e in (L.get('h') or []) + (L.get('a') or []):
        m = re.match(r'^([0-9a-z]+?)([A-Z])(.*)$', e)
        if m: out.append((int(m.group(1), 36), m.group(2), m.group(3)))
    out.sort(key=lambda x: x[0]); return out

def play_time(ev, upto):
    """Seconds of play (inside sessions) from birth to `upto` seconds."""
    t = 0; start = 0; on = True
    for s, c, d in ev:
        if s > upto: break
        if c == 'S' and not on: start = s; on = True
        elif c == 'E' and on: t += s - start; on = False
    if on: t += upto - start
    return t

def player(save):
    ev = events(save); r = {'events': len(ev)}
    types = set()
    for name, f in STEPS:
        hit = None
        if name == 'second machine type':
            for e in ev:
                if e[1] == 'B': types.add(e[2].split('x')[0])
                if len(types) >= 2: hit = e; break
        elif name == 'came back (session 2)':
            ss = [e for e in ev if e[1] == 'S' and e[2] not in ('', '0')]; hit = ss[0] if ss else None
        else: hit = next((e for e in ev if f(e)), None)
        r[name] = None if hit is None else play_time(ev, hit[0]) / 60
    starts = [e[0] for e in ev if e[1] == 'S'] or [0]
    r['day2'] = any(86400 <= s < 2 * 86400 for s in starts); r['day7'] = any(6 * 86400 <= s < 7 * 86400 for s in starts)
    r['born_days'] = (max(e[0] for e in ev) if ev else 0) / 86400
    ses = []; cur = None
    for s, c, d in ev:
        if c == 'S': cur = s
        elif c == 'E' and cur is not None: ses.append(s - cur); cur = None
    r['sessions'] = ses; r['taps'] = sum(int(d or 1) for s, c, d in ev if c == 'T')
    r['windows'] = [d for s, c, d in ev if c in 'WV']
    return r

def main(paths):
    codes = []
    for p in paths:
        for line in open(p, encoding='utf-8', errors='ignore'):
            for tok in re.findall(r'WW1\.[A-Za-z0-9+/=]+', line): codes.append(tok)
    P = [player(s) for s in (decode(c) for c in codes) if s]
    print(f"{len(P)} players ({len(codes)} codes read)\n")
    if not P: return
    print('First-time funnel (minutes of play to reach it):')
    for name, _ in STEPS:
        v = [p[name] for p in P if p[name] is not None]
        print(f"  {name:<24} {len(v):>3}/{len(P)} ({100 * len(v) / len(P):3.0f}%)   median {st.median(v):6.1f} min" if v else f"  {name:<24}   0/{len(P)}")
    old2 = [p for p in P if p['born_days'] >= 2]; old7 = [p for p in P if p['born_days'] >= 7]
    print(f"\nDay-2 return: {sum(p['day2'] for p in old2)}/{len(old2)} of players whose log reaches day 2")
    print(f"Day-7 return: {sum(p['day7'] for p in old7)}/{len(old7)} of players whose log reaches day 7")
    ses = [x for p in P for x in p['sessions']]
    if ses: print(f"\nSessions: {len(ses)} closed, median {st.median(ses) / 60:.1f} min, longest {max(ses) / 60:.0f} min")
    from collections import Counter
    w = Counter(x for p in P for x in p['windows'])
    print('\nMost opened windows and tabs:', ', '.join(f"{k} {n}" for k, n in w.most_common(12)))

if __name__ == '__main__': main(sys.argv[1:])
