"""Before and after, side by side: every story screen that changed, with its word count and why it changed.
Usage: python3 story_diff.py story_before.json story_after.json notes_before.json out.md
Both json files come from `node story.js`. Before counts the text only; after counts the whole window as drawn
(headers, buttons, labels), so the after numbers are the stricter of the two."""
import json, sys
B = json.load(open(sys.argv[1])); A = json.load(open(sys.argv[2])); N = json.load(open(sys.argv[3])); OUT = sys.argv[4]
MAXW = 77
key = lambda s: f"{s['kind']}:{s['id']}"
bm = {key(s): s for s in B}; am = {key(s): s for s in A}
order = [key(s) for s in A] + [k for k in bm if k not in am]
esc = lambda t: str(t).replace('|', '\\|').replace('\n\n', '<br><br>').replace('\n', '<br>')
rows = []; same = 0
for k in order:
    b, a = bm.get(k), am.get(k)
    if b and a and b['text'] == a['text'] and b.get('goals') == a.get('goals'): same += 1; continue
    why = []
    if b and b['words'] > MAXW: why.append(f"LONG ({b['words']} words)")
    if k in N: why.append(N[k])
    if not b: why.append('NEW')
    if b and b.get('goals') != (a or {}).get('goals') and b.get('goals'): why.append('goals changed')
    def cell(s, goals=True):
        if not s: return '—'
        t = esc(s['text'])
        if goals and s.get('goals'): t += f"<br><br>**Goals:** {esc(s['goals'])}"
        if s.get('tz'): t += f"<br>**Tomorrow's post:** {esc(s['tz'])}"
        return t
    rows.append(f"| {k} | {esc((a or b)['title'])} | {cell(b)} | {b['words'] if b else '—'} | {cell(a)} | {a['words'] if a else '—'} | {esc('; '.join(why))} |")
L = ['# Story text: before and after', '',
     f"Every story screen that changed ({len(rows)} of {len(order)}; {same} unchanged), in reading order. "
     "**Words before** counts the text alone. **Words after** counts the whole window as the player sees it, headers and buttons included, so it is the stricter number. "
     f"The limit is {MAXW} words: 20 seconds at 230 words a minute. Letters are shown in their longest version (every choice and twist that can add a line).", '',
     '| Screen | Title | Before | Words before | After | Words after | Why it changed |', '|---|---|---|---|---|---|---|'] + rows
open(OUT, 'w').write('\n'.join(L) + '\n')
over = [k for k in am if am[k]['words'] > MAXW]
print(f"{len(rows)} changed, {same} unchanged; after: {len(over)} screens over {MAXW} words {over}; wrote {OUT}")
