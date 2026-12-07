"""Story audit: every story screen in reading order, when each simulated player sees it, and what is wrong with it.
Usage: python3 story_audit.py story.json out.md days_fast.json days_avg.json days_lazy.json [--notes notes.json]
story.json comes from `node story.js save.json story.json`; the days files from `node days.js` (with window logging).

What it marks:
  LONG      more than 20 seconds to read at 230 words a minute (77 words)
  STALL     the chapter before it stayed open for more than a day of play for some player
  NEVER     no simulated player saw it in the run
  REPEAT    the same dispatch came back in a later session
  + any note from notes.json (goals that ask for play the game doesn't reward, letters that contradict what came before)

It also prints the two proof numbers: the share of sessions with a story beat, and the longest chapter for each player."""
import json, sys
from collections import defaultdict

WPM, LIMIT_S = 230, 20
MAXW = int(WPM * LIMIT_S / 60)
args = [a for a in sys.argv[1:] if not a.startswith('--')]
notes = {}
if '--notes' in sys.argv:
    nf = sys.argv[sys.argv.index('--notes') + 1]; notes = json.load(open(nf)); args.remove(nf)
SCR = json.load(open(args[0])); OUT = args[1]; RUNS = []
for f in args[2:]:  # name a run with file.json:label, else it is called by its player
    f, _, lab = f.partition(':'); R = json.load(open(f)); R['label'] = lab or R['kind']; RUNS.append(R)
ORDER = ['fast', 'avg', 'lazy']; RUNS.sort(key=lambda R: ORDER.index(R['kind']) if R['kind'] in ORDER else 9)

# What a window title means. The bot logs the first heading in the window.
letters = [s for s in SCR if s['kind'] == 'letter']; dists = {}
for s in letters: dists[s['district'] + ' is lit'] = s['id']
inc_t = {s['title'][:50]: s for s in SCR if s['kind'] == 'dispatch'}
let_t = {s['title'][:50]: s for s in letters}
BEAT = {'letter', 'decision', 'dispatch', 'guild', 'villain'}

def key_of(s): return f"{s['kind']}:{s['id']}"

def seen(R):
    """For one run: when each screen was first seen, how often, and which sessions held a story beat."""
    ses = {s['si']: s for s in R['ses']}; first = {}; count = defaultdict(int); beat_s = defaultdict(set); chap = []
    def mark(k, e, what):
        count[k] += 1; beat_s[e['si']].add(what)
        if k not in first: first[k] = e
    for e in R['ev']:
        if e['k'] == 'chapter':
            chap.append(e)
            # finishing chapter n shows the letter for chapter n+1 in the same window (or after its decision)
            mark(f"letter:{e['v']}", e, 'letter')
            if any(s['kind'] == 'decision' and s['id'] == e['v'] - 1 for s in SCR): mark(f"decision:{e['v'] - 1}", e, 'decision')
        elif e['k'] in ('window', 'decision'):  # older runs logged only the windows with buttons to press
            v = e['v']
            if v in inc_t: mark(key_of(inc_t[v]), e, 'dispatch')
            elif v in ('Welcome to the guild', 'Back under our flag'): mark('guild:any', e, 'guild')  # 'Welcome back' is the away screen, not a story beat
            elif v == 'From Graves Tower' or v.startswith('A note from'): mark('villain:any', e, 'villain')
        elif e['k'] == 'unlock':
            k = f"tip:{e['v']}"
            if k not in first: first[k] = e
    for e in R['ev']:  # the first letter is shown by the tutorial, at the start
        if e['k'] == 'unlock' and e['v'] == 'start': first.setdefault('letter:0', e); break
    for s in SCR:
        if s['kind'] in ('intro', 'tutorial'): first.setdefault(key_of(s), {'d': 0, 'k': 0, 'si': 0, 'ss': 0, 'g': 0})
    return first, count, beat_s, chap, ses

INFO = {}
for R in RUNS:
    first, count, beat_s, chap, ses = seen(R)
    # chapter lengths: from the chapter opening to it finishing, in real hours and in days with play
    lens = []; prev = None; t0 = {s['si']: s for s in R['ses']}
    def real_h(e):  # hours since the first session started
        s = t0[e['si']]; base = R['ses'][0]
        return (s.get('at', 0) - base.get('at', 0)) / 36e5 + e['ss'] / 3600 if 'at' in s else None
    opened = {'si': 0, 'd': 0, 'ss': 0, 'g': 0}; done = [0]
    for e in chap:
        days_played = len({s['d'] for s in R['ses'] if opened['si'] <= s['si'] <= e['si']})
        lens.append((e['v'], opened['d'], e['d'], days_played, e['si'] - opened['si']))
        opened = e
    last = R['ses'][-1]; days_played = len({s['d'] for s in R['ses'] if s['si'] >= opened['si']})
    open_ch = (chap[-1]['v'] if chap else 0) + 1
    if open_ch <= len(letters): lens.append((open_ch, opened['d'], None, days_played, last['si'] - opened['si'] + 1))
    nb = sum(1 for s in R['ses'] if beat_s.get(s['si']))
    INFO[R['label']] = dict(first=first, count=count, beat_s=beat_s, lens=lens, ses=R['ses'], nb=nb)

def when(e): return f"d{e['d'] + 1}·s{e.get('k', 0) + 1 if 'k' in e else ''}" if e else '—'

def when2(kind, e):  # kind here is the run's label
    if not e: return '—'
    s = next((x for x in INFO[kind]['ses'] if x['si'] == e['si']), None)
    return f"day {e['d'] + 1} s{(s['k'] + 1) if s else '?'}"

# flags
stall_ch = defaultdict(list)
for k, I in INFO.items():
    for ch, d0, d1, dp, ns in I['lens']:
        if dp > 2: stall_ch[ch].append(f"{k}: chapter {ch} open {dp} days with play" + ('' if d1 is not None else ', still open at the end'))

rows = []
for s in SCR:
    k = key_of(s); fl = []
    if s['words'] > MAXW: fl.append(f"LONG {s['words']} words ≈ {s['words'] * 60 / WPM:.0f} s")
    if s['kind'] == 'letter' and s['id'] >= 1 and stall_ch.get(s['id']):
        fl.append('STALL before it (' + '; '.join(stall_ch[s['id']]) + ')')
    if s['kind'] == 'letter' and stall_ch.get(s['id'] + 1) and s['id'] + 1 > len(letters) - 0:
        pass
    if s['kind'] in ('letter', 'decision', 'dispatch', 'guild') and RUNS and not any(k in I['first'] for I in INFO.values()) and s['kind'] != 'guild':
        fl.append('NEVER seen by any player')
    rep = [f"{kk} ×{I['count'][k]}" for kk, I in INFO.items() if I['count'].get(k, 0) > 1 and s['kind'] == 'dispatch']
    if rep: fl.append('REPEAT ' + ', '.join(rep))
    if k in notes: fl.append(notes[k])
    rows.append((s, [when2(kk, INFO[kk]['first'].get(k)) for kk in INFO], fl))

esc = lambda t: str(t).replace('|', '\\|').replace('\n\n', ' ¶ ').replace('\n', ' ')
L = ['# Story audit', '', f"Every story screen in reading order, with the day and session each simulated player first sees it ({', '.join(INFO)}). "
     f"A screen is LONG if it takes more than {LIMIT_S} s to read at {WPM} words a minute ({MAXW} words). The text column is the raw text, cut to 400 characters.", '']
# summary first
L += ['## The proof numbers', '', '| Player | Sessions | With a story beat | Longest chapter (days with play) | Chapters finished |', '|---|---|---|---|---|']
for k, I in INFO.items():
    worst = max(I['lens'], key=lambda x: x[3]) if I['lens'] else None
    fin = sum(1 for x in I['lens'] if x[2] is not None)
    L.append(f"| {k} | {len(I['ses'])} | {I['nb']} ({100 * I['nb'] / max(1, len(I['ses'])):.0f}%) | " + (f"chapter {worst[0]}: {worst[3]} days" + (' (still open)' if worst[2] is None else '') if worst else '—') + f" | {fin} |")
L += ['', '## Chapter by chapter', '', '| Chapter | ' + ' | '.join(INFO) + ' |', '|---|' + '---|' * len(INFO)]
for ch in range(1, len(letters) + 1):
    cells = []
    for k, I in INFO.items():
        x = next((x for x in I['lens'] if x[0] == ch), None)
        cells.append('—' if not x else (f"day {x[1] + 1}→{x[2] + 1}" if x[2] is not None else f"day {x[1] + 1}→ still open") + f" ({x[3]} days played)" + (' **STALL**' if x[3] > 2 else ''))
    L.append(f"| {ch} {esc(letters[ch - 1]['title'])} | " + ' | '.join(cells) + ' |')
L += ['', '## Sessions without a story beat', '']
for k, I in INFO.items():
    miss = [s for s in I['ses'] if not I['beat_s'].get(s['si'])]
    L.append(f"- **{k}**: {len(miss)} of {len(I['ses'])}" + (': ' + ', '.join(f"day {s['d'] + 1} s{s['k'] + 1}" for s in miss[:30]) + (' …' if len(miss) > 30 else '') if miss else ''))
L += ['', '## Every screen', '', '| # | Kind | Title | From | Words | ' + ' | '.join(INFO) + ' | Flags | Text |', '|---|---|---|---|---|' + '---|' * len(INFO) + '---|---|']
for n, (s, ws, fl) in enumerate(rows, 1):
    t = s['text'] if len(s['text']) <= 400 else s['text'][:397] + '…'
    extra = (f" · goals: {s['goals']}" if s.get('goals') else '') + (f" · when: {s['gate']}" if s.get('gate') else '')
    L.append(f"| {n} | {s['kind']} | {esc(s['title'])} | {s['by']} | {s['words']} | " + ' | '.join(ws) + f" | {esc('; '.join(fl))} | {esc(t)}{esc(extra)} |")
open(OUT, 'w').write('\n'.join(L) + '\n')
for k, I in INFO.items():
    worst = max(I['lens'], key=lambda x: x[3]) if I['lens'] else None
    print(f"{k}: beats in {I['nb']}/{len(I['ses'])} sessions ({100 * I['nb'] / max(1, len(I['ses'])):.0f}%); longest chapter {worst[0] if worst else '-'} over {worst[3] if worst else 0} days with play")
print('flags:', sum(1 for r in rows if r[2]), 'of', len(rows), 'screens; wrote', OUT)
