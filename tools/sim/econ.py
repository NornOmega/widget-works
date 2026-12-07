"""Widget Works economy spreadsheet: every cost and rate, with walls marked.
Usage: python3 econ.py econ.json out.xlsx [days_avg.json days_fast.json days_lazy.json]
econ.json comes from `node econ.js`; the days files from `node days.js`, and add the walls players actually hit."""
import json, sys, math, statistics
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

E = json.load(open(sys.argv[1])); OUT = sys.argv[2]; RUNS = [json.load(open(f)) for f in sys.argv[3:]]
for R in RUNS:  # runs made before 'rebuy' existed: every rise in machine types was logged as 'machine'
    if not any(e['k'] == 'rebuy' for e in R['ev']):
        best = 0
        for e in list(R['ev']):
            if e['k'] == 'machine':
                e['k'] = 'rebuy'
                if e['v'] > best: best = e['v']; R['ev'].append({**e, 'k': 'machine'})
        R['ev'].sort(key=lambda e: e['g'])
WALL = PatternFill('solid', fgColor='F8CBAD'); WARN = PatternFill('solid', fgColor='FFE699'); HEAD = PatternFill('solid', fgColor='3A2A1A')
wb = Workbook(); wb.remove(wb.active)

def sheet(name, cols, rows, note=None, widths=None, mark=None):
    ws = wb.create_sheet(name); r0 = 1
    if note:
        ws.cell(1, 1, note).font = Font(italic=True); ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(4, len(cols))); r0 = 3
    for j, c in enumerate(cols, 1):
        x = ws.cell(r0, j, c); x.font = Font(bold=True, color='FFFFFF'); x.fill = HEAD; x.alignment = Alignment(wrap_text=True, vertical='top')
    for i, row in enumerate(rows, r0 + 1):
        for j, v in enumerate(row, 1):
            x = ws.cell(i, j, v)
            if isinstance(v, float): x.number_format = '0.00E+00' if (abs(v) >= 1e6 or 0 < abs(v) < 1e-2) else '#,##0.00'
        f = mark(row) if mark else None
        if f:
            for j in range(1, len(cols) + 1): ws.cell(i, j).fill = f
    for j, w in enumerate(widths or [], 1): ws.column_dimensions[get_column_letter(j)].width = w
    ws.freeze_panes = ws.cell(r0 + 1, 1)
    return ws

def dur(s):
    if s is None: return ''
    s = float(s)
    for u, k in (('days', 86400), ('h', 3600), ('min', 60)):
        if s >= k: return f"{s / k:.1f} {u}"
    return f"{s:.0f} s"

# --- machines -----------------------------------------------------------------------------------------------------
P = E['P']; rows = []; walls = []
ratios = [P[i][1] / P[i - 1][1] for i in range(1, len(P))]; med = statistics.median(ratios)
for i, (n, c, r) in enumerate(P):
    pay = c / r; prev = P[i - 1] if i else None
    cr = c / prev[1] if prev else None; rr = r / prev[2] if prev else None; pr = pay / (prev[1] / prev[2]) if prev else None
    gate = 'first machine' if i == 0 else (f'own 1 {prev[0]}' if i % 5 else f'own {E["TGATE"]} machines of tier {i // 5} in total')
    flag = ''
    if prev and cr > med * 1.25: flag = f'price step ×{cr:.1f} vs usual ×{med:.1f}'
    if prev and pr > 1.6: flag = (flag + '; ' if flag else '') + f'payback ×{pr:.1f} longer than the one before'
    if i and i % 5 == 0: flag = (flag + '; ' if flag else '') + 'tier gate'
    if flag: walls.append(('Machine', f'#{i + 1} {n}', flag))
    rows.append([i + 1, n, i // 5 + 1, c, r, pay, dur(pay), cr, rr, gate, c * 1.15 ** 9, c * (1.15 ** 25 - 1) / .15, flag])
sheet('Machines', ['#', 'Machine', 'Tier', 'First one costs', 'Widgets/s each (base)', 'Payback (s, base)', 'Payback', 'Price ×previous', 'Output ×previous', 'Appears when', '10th costs', 'First 25 cost (total)', 'Wall?'],
      rows, 'Each extra machine of a kind costs 15% more. Owning 25, 50, 100, 200, 300, 400 and 500 of one kind doubles it (milestones). Payback is at base rate, before any bonus. Orange = a wall in the price math.',
      [5, 18, 5, 14, 14, 14, 11, 10, 10, 30, 14, 16, 46], lambda row: WALL if 'price step' in row[-1] or 'payback' in row[-1] else (WARN if row[-1] else None))

# --- upgrades -----------------------------------------------------------------------------------------------------
pc = {f'p{i}_': (n, c) for i, (n, c, r) in enumerate(P)}
urows = []
for uid, name, cost in E['U']:
    if uid[0] == 'p':
        i = int(uid[1:].split('_')[0]); thr = int(uid.split('_')[1]); base = P[i][1]
        urows.append([name, 'machine ×2', f'own {thr}', cost, cost / base, ''])
    else:
        urows.append([name, 'stamps ×2', '', cost, None, ''])
sheet('Upgrades', ['Upgrade', 'Effect', 'Needs', 'Cost', 'Cost ÷ machine price', ''], urows, 'Sorted by cost, as the game shows them.', [30, 14, 12, 14, 18, 4])

# --- research -----------------------------------------------------------------------------------------------------
sheet('Research', ['Id', 'Project', 'Cost', 'Time (s)', 'Time', 'Effect'], [[a, b, c, t, dur(t), e] for a, b, c, t, e in E['R']],
      'One project at a time, in order. Research runs on the real clock, so it keeps going while the player is away: a good thing to start before closing the game.', [10, 22, 14, 10, 10, 60])

# --- levels and retool ----------------------------------------------------------------------------------------------
def life_for(L):  # inverse of lvX: 2*log10(l/10) up to 24, then 0.8 per decade-half
    x = L if L <= 24 else 24 + (L - 24) / .8
    return 10 * 10 ** (x / 2)
lrows = [[L + 1, life_for(L), life_for(L) / life_for(L - 1) if L else None] for L in range(0, 81)]
sheet('Levels', ['Level', 'Lifetime widgets needed', '× the level before'], lrows, 'Levels come from lifetime widgets made. They never go down, retools included.', [8, 22, 18])

def potF(l):
    a = l / 1e8
    return a ** E['PEXP'] if a <= 1e10 else 100 * (a / 1e10) ** .16
rrows = []
for k in range(7, 31):
    l = 10 ** k; p = max(math.floor(potF(l)), 5 if l >= E['FIRSTR'] else 0)
    rrows.append([l, p, 1 + .1 * p])
sheet('Retool', ['Lifetime widgets this run', 'Patents (first retool)', 'Output after retooling ×'], rrows,
      f'The first retool always gives at least 5 patents once {E["FIRSTR"]:.0e} widgets have been made. Each patent adds 10% output forever. The Retool button glows at ×1.5 the first time and ×2 after.', [24, 22, 24])

# --- ladder, chapters, factions ---------------------------------------------------------------------------------------
sheet('Unlocks', ['Id', 'Unlock', 'Level', 'Minutes after the last one', 'Retools needed'], E['UNL'], 'The unlock ladder: each opens at its level and at least this long after the previous one (game clock).', [8, 28, 8, 22, 14])
sheet('Chapters', ['Chapter', 'Goals'], E['CH'], 'Story chapters complete in order, at least 60 s apart.', [28, 110])
RQ = [0, 0, 1, 2, 2, 3, 3]; MR = ['', '5 min', '20 min', '1 h', '3 h', '8 h']
frows = [[i, n, t, lv + 1, nd, par.replace('+', ', '), (f'rank {RQ[t]} with each parent (flown {MR[RQ[t]]})' if RQ[t] else '')] for i, n, t, lv, nd, par in E['FX']]
sheet('Factions', ['Id', 'Faction', 'Tier', 'Level', 'Also needs', 'Parents', 'Mastery needed'], frows, 'Factions open by level, parents and mastery (time spent flying a parent flag).', [10, 26, 6, 7, 22, 22, 36])

# --- what players actually hit ------------------------------------------------------------------------------------------
if RUNS:
    srows = []
    for R in RUNS:
        k = R['kind']; S = R['samp']
        for s in R['ses']:
            sm = [x for x in S if x['si'] == s['si']]
            gains = [e['ss'] for e in R['ev'] if e['si'] == s['si'] and e['k'] in ('gain', 'machine', 'rebuy')]
            pts = [0] + sorted(set(gains)) + [s['len']]; w = max(b - a for a, b in zip(pts, pts[1:]))
            nx = [x['nx'] for x in sm if x.get('nx') is not None]
            st = sm[-1] if sm else {}
            srows.append([k, s['d'] + 1, s['k'] + 1, s['len'] / 60, s['gapH'], len(gains), w, w / s['len'], st.get('kinds'), st.get('lvl'), st.get('ret'), st.get('st'), min(nx) if nx else None, dur(min(nx)) if nx else ''])
            if w > s['len'] / 2: walls.append(('Session', f"{k} day {s['d'] + 1} session {s['k'] + 1}", f"waited {w} s of a {s['len']} s session for a gain; {st.get('kinds')} machine types, next type {dur(min(nx)) if nx else '?'} away"))
        # droughts: two or more sessions in a row with nothing new at all
        NEWK = ('unlock', 'machine', 'chapter', 'faction', 'research'); run = []
        for s in R['ses'] + [None]:
            has = s is not None and any(e['si'] == s['si'] and e['k'] in NEWK for e in R['ev'])
            if s is not None and not has: run.append(s); continue
            if len(run) >= 2:
                sm = [x for x in S if x['si'] == run[-1]['si']]
                walls.append(('Drought', f"{k} day {run[0]['d'] + 1} session {run[0]['k'] + 1} to day {run[-1]['d'] + 1} session {run[-1]['k'] + 1}", f"{len(run)} sessions in a row with nothing new; stuck at {sm[-1]['kinds']} machine types, level {sm[-1]['lvl'] + 1}, chapter {sm[-1]['ch']}; ended by " + ('a retool' if s and any(e['si'] == s['si'] and e['k'] == 'retool' for e in R['ev']) else 'the next purchase' if s else 'the end of the run')))
            run = []
    sheet('Sessions (simulated)', ['Player', 'Day', 'Session', 'Minutes', 'Hours away before', 'Gains', 'Longest wait for a gain (s)', 'Wait ÷ session', 'Machine types', 'Level', 'Retools', 'Output/s', 'Next new machine type (s of income)', 'Next type'],
          srows, 'Every simulated session. Orange = the wait for a gain was more than half the session (T15).', [8, 5, 8, 8, 10, 7, 12, 10, 10, 7, 8, 12, 16, 12],
          lambda row: WALL if row[7] > .5 else None)
# --- districts: the retool plan from the run model, next to what the simulated players did ------------------------------------
try:
    import sessions, fit_lmb, retool as _rt
    import os; WWWI = os.path.join(os.environ.get('WWW') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../www'), 'index.html')
    LMB = sessions.lmb_from_game(WWWI)
    model = {k: {dd: si + 1 for si, dd, _ in sessions.play(E, LMB, k, 14, fit_lmb.K, fit_lmb.KA, g=fit_lmb.G)[0]} for k in ('fast', 'avg', 'lazy')}
    meas = {}
    for R in RUNS:
        for e in R['ev']:
            if e['k'] == 'retool': meas.setdefault(R['kind'], {}).setdefault(e['v'], []).append(e['si'] + 1)
    NM = ['Clock Tower', "Lamplighters' Hall", 'Market Hall', 'Lighthouse', 'Still House', 'Exchange Dome', 'Town Hall', 'Omniforge']
    drows = [[d + 1, NM[d], LMB[d], fit_lmb.TARGET[d] + 1] + sum([[model[k].get(d + 1), ', '.join(map(str, meas.get(k, {}).get(d + 1, []))) or None] for k in ('fast', 'avg', 'lazy')], []) for d in range(8)]
    sheet('Districts', ['District', 'Landmark', 'Cost', 'Target session (avg)', 'Fast: model', 'Fast: simulated', 'Average: model', 'Average: simulated', 'Lazy: model', 'Lazy: simulated'], drows,
          'The session each landmark is built in. Model: tools/sim/sessions.py plays the run curve on the simulator\'s own session plan, with away pay '
          f'(K={fit_lmb.K}, Ka={fit_lmb.KA}, growth {fit_lmb.G} per district); costs 1-5 from tools/sim/fit_lmb.py, 6-8 set from simulator runs (late runs break through their wall with one night of away pay, which the model cannot see). '
          'Several simulated runs are listed side by side. Orange = an average-player run more than two sessions from the target.',
          [9, 18, 12, 12, 10, 10, 10, 10, 10, 10],
          lambda row: WALL if row[7] and any(abs(int(x) - row[3]) > 2 for x in str(row[7]).split(', ')) else None)
except Exception as ex:
    import traceback; traceback.print_exc()
sheet('Walls', ['Where', 'What', 'Why'], walls, 'Everything marked as a wall, from the price math and from the simulated players.', [10, 36, 90])
wb.move_sheet('Walls', offset=-len(wb.sheetnames) + 1)
wb.save(OUT); print('wrote', OUT, len(walls), 'walls marked')
