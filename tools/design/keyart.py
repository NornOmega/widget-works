"""Key art: the target main screen, drawn as vector art (SVG), then rendered to PNG by keyart.js.

The direction (docs/redesign/SOUL.md):
  Aunt Mabel's toy works at the end of the line, lamp-lit on a rainy night, drawn like a pop-up storybook:
  ink lines that wobble a little, flat paint, paper grain. The factory is the screen; the interface lives in it.

Every shape here goes through ink(): a hand-drawn outline (seeded jitter, so it is the same every run).
Usage: python3 keyart.py out.svg"""
import math, random, sys

R = random.Random(7)
W, H = 390, 844
INK = '#2b1a0e'

def j(v, a=0.9): return v + R.uniform(-a, a)

def wob(pts, close=True, a=0.9):
    """A path through pts with each point nudged, and quadratic midpoints: hand-drawn, not CAD."""
    p = [(j(x, a), j(y, a)) for x, y in pts]
    if close: p.append(p[0])
    d = f'M{p[0][0]:.1f} {p[0][1]:.1f}'
    for i in range(1, len(p)):
        mx, my = (p[i - 1][0] + p[i][0]) / 2 + R.uniform(-a, a) * .6, (p[i - 1][1] + p[i][1]) / 2 + R.uniform(-a, a) * .6
        d += f' Q{mx:.1f} {my:.1f} {p[i][0]:.1f} {p[i][1]:.1f}'
    return d + (' Z' if close else '')

def rrpts(x, y, w, h, r, n=3):
    pts = []
    for cx, cy, a0 in [(x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)]:
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def ink(d, fill, sw=2.4, extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round" {extra}/>'

def box(x, y, w, h, r, fill, sw=2.4, a=0.8, extra=''): return ink(wob(rrpts(x, y, w, h, r), a=a), fill, sw, extra)

def line(pts, sw=2, col=INK, a=0.6, extra=''):
    return f'<path d="{wob(pts, False, a)}" fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" {extra}/>'

def circ(cx, cy, r, fill, sw=2.4, n=14, a=.6):
    return ink(wob([(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)], a=a), fill, sw)

def text(x, y, s, size, fill=INK, font='Alfa Slab One', anchor='middle', extra=''):
    return f'<text x="{x}" y="{y}" font-family="{font}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" {extra}>{s}</text>'

g = []
defs = f'''<defs>
 <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1030"/><stop offset="1" stop-color="#2a2350"/></linearGradient>
 <radialGradient id="glow"><stop offset="0" stop-color="#ffd36a" stop-opacity=".55"/><stop offset=".5" stop-color="#ffb43a" stop-opacity=".18"/><stop offset="1" stop-color="#ffb43a" stop-opacity="0"/></radialGradient>
 <radialGradient id="pool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf6a" stop-opacity=".35"/><stop offset="1" stop-color="#ffcf6a" stop-opacity="0"/></radialGradient>
 <filter id="paper" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .17  0 0 0 0 .1  0 0 0 0 .05  0 0 0 .09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
 <pattern id="rain" width="40" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(12)"><path d="M10 0v14M30 28v12M22 48v10" stroke="#a8b8e8" stroke-width="1" opacity=".35"/></pattern>
</defs>'''

# ---------- the hall: back wall, three tall windows onto the night town ----------
g.append(f'<rect width="{W}" height="560" fill="#3a2418"/>')
for y in range(96, 330, 22):  # brick courses, faint
    off = 0 if (y // 22) % 2 else 18
    g.append(line([(0, y), (W, y)], 1, '#2e1c12', .4))
    for x in range(off, W, 36): g.append(line([(x, y), (x, y + 22)], 1, '#2e1c12', .3))
for wx in (22, 146, 270):
    ww, wy, wh = 98, 92, 196
    arch = [(wx, wy + wh), (wx, wy + 40)] + [(wx + ww / 2 + ww / 2 * math.cos(math.radians(a)), wy + 40 - 40 * math.sin(math.radians(a))) for a in range(180, -1, -20)] + [(wx + ww, wy + wh)]
    g.append(ink(wob(arch, a=.7), 'url(#sky)', 3))
    # the town beyond: rooftops, a few lit windows (one per district built), the moon in the middle window
    sil = [(wx + 2, wy + wh - 2)]
    for k in range(7):
        x0 = wx + 2 + k * (ww - 4) / 7; hgt = 30 + ((k * 37 + wx) % 46)
        sil += [(x0, wy + wh - hgt), (x0 + (ww - 4) / 7 * .5, wy + wh - hgt - (8 if k % 3 == 0 else 0)), (x0 + (ww - 4) / 7, wy + wh - hgt)]
    sil.append((wx + ww - 2, wy + wh - 2))
    g.append(f'<path d="{wob(sil, a=.5)}" fill="#141838"/>')
    for k in range(9):
        lx = wx + 8 + (k * 23 + wx) % (ww - 18); ly = wy + wh - 14 - (k * 13) % 34
        g.append(f'<rect x="{lx}" y="{ly}" width="4" height="5" fill="#ffd36a" opacity="{.95 if k % 3 == 0 else .25}"/>')
    if wx == 146: g.append(circ(wx + 66, wy + 52, 11, '#fff4d6', 0))
    g.append(f'<rect x="{wx}" y="{wy}" width="{ww}" height="{wh}" fill="url(#rain)" clip-path="none" opacity=".9"/>')
    # mullions
    g.append(line([(wx + ww / 2, wy + 4), (wx + ww / 2, wy + wh)], 3))
    g.append(line([(wx, wy + 110), (wx + ww, wy + 110)], 3))
    g.append(box(wx - 6, wy + wh - 2, ww + 12, 12, 3, '#6e4c2a', 2.4))  # sill

# ---------- hanging lamps and their pools of light ----------
for lx in (84, 306):
    g.append(line([(lx, 0), (lx, 70)], 1.6))
    g.append(f'<ellipse cx="{lx}" cy="300" rx="120" ry="140" fill="url(#glow)"/>')
    g.append(ink(wob([(lx - 22, 92), (lx - 8, 70), (lx + 8, 70), (lx + 22, 92)], a=.5), '#2e4a3a', 2.4))
    g.append(circ(lx, 95, 6, '#fff1b0', 1.6))

# ---------- the counter: an odometer on a brass plaque, part of the wall ----------
g.append(box(98, 14, 194, 64, 10, '#c58f00', 3))
g.append(box(104, 20, 182, 52, 7, '#e3b45c', 1.6, .5))
digits = '0001284'
for i, dch in enumerate(digits):
    x = 114 + i * 24
    g.append(box(x, 28, 20, 30, 3, '#1a0e05', 1.6, .4))
    g.append(text(x + 10, 51, dch, 21, '#f6e6c4' if i >= 3 else '#6e4c2a'))
for sx in (108, 282): g.append(circ(sx, 46, 2.6, '#7a4f1c', 1))
g.append(text(195, 70, '17 A SECOND', 9.5, '#4a2610', 'Barlow', extra='font-weight="700" letter-spacing="1.5"'))

# ---------- Mabel, top left: a portrait cameo with something to say ----------
g.append(circ(38, 128, 27, '#f3e5c6', 3))
g.append(f'<path d="{wob([(20,118),(24,104),(38,98),(52,104),(56,118),(54,112),(38,108),(22,112)], a=.4)}" fill="#d8d4cc" stroke="{INK}" stroke-width="2"/>')  # hair
g.append(circ(38, 97, 8, '#d8d4cc', 2))  # bun
g.append(f'<circle cx="31" cy="128" r="5.5" fill="none" stroke="{INK}" stroke-width="1.8"/><circle cx="45" cy="128" r="5.5" fill="none" stroke="{INK}" stroke-width="1.8"/>')
g.append(f'<circle cx="31" cy="128" r="1.8" fill="{INK}"/><circle cx="45" cy="128" r="1.8" fill="{INK}"/><path d="M36.5 128h3" stroke="{INK}" stroke-width="1.6"/>')
g.append(line([(30, 141), (38, 146), (46, 141)], 2))
g.append(f'<circle cx="25" cy="138" r="3" fill="#e8907a" opacity=".6"/><circle cx="51" cy="138" r="3" fill="#e8907a" opacity=".6"/>')
g.append(box(66, 112, 132, 34, 5, '#fbf3df', 2, .6, 'transform="rotate(-2 132 129)"'))
g.append(f'<path d="M68 132l-8 6 10-1z" fill="#fbf3df" stroke="{INK}" stroke-width="2" stroke-linejoin="round"/>')
g.append(text(132, 128, 'Lovely! Now a', 12.5, INK, 'IM Fell English', extra='font-style="italic" transform="rotate(-2 132 129)"'))
g.append(text(132, 142, 'Stamp Press, dear.', 12.5, INK, 'IM Fell English', extra='font-style="italic" transform="rotate(-2 132 129)"'))

# ---------- the goal: a paper tag on a string, top right ----------
g.append(line([(336, 78), (336, 104)], 1.4))
g.append(f'<g transform="rotate(5 336 140)">' + ink(wob([(306, 104), (366, 104), (372, 116), (372, 176), (300, 176), (300, 116)], a=.5), '#f4ead4', 2.2) +
         f'<circle cx="336" cy="114" r="3.5" fill="#3a2418" stroke="{INK}" stroke-width="1.4"/>' + text(336, 136, 'GOAL', 9, '#a4552a', 'Barlow', extra='font-weight="700" letter-spacing="2"') +
         text(336, 152, 'Stamp Press', 12, INK, 'Barlow', extra='font-weight="700"') + box(310, 160, 52, 7, 3, '#e6d4ac', 1.2, .3) + box(310, 160, 18, 7, 3, '#1f9a5a', 1.2, .3) + '</g>')

# ---------- the floor: walnut planks in perspective ----------
floor = [(0, 330), (W, 330), (W, 560), (0, 560)]
g.append(ink(wob(floor, a=.4), '#6e4c2a', 0))
for k in range(1, 9):
    y = 330 + (k ** 1.5) * 9.3
    g.append(line([(0, y), (W, y)], 1.2, '#4a2e18', .5))
for k in range(-6, 8):
    g.append(line([(195 + k * 28, 330), (195 + k * 70, 560)], 1, '#4a2e18', .5))
g.append(f'<ellipse cx="84" cy="420" rx="110" ry="60" fill="url(#pool)"/><ellipse cx="306" cy="420" rx="110" ry="60" fill="url(#pool)"/>')

# ---------- the machines: back row under dust sheets (not yet built), front row working ----------
def sheet(cx, base, w, h):  # a machine you don't own yet: a shape under a dust sheet, with a brass tag
    top = [(cx - w / 2 + 8, base - h * .55), (cx - w / 3, base - h * .92), (cx - w / 8, base - h), (cx + w / 5, base - h * .97), (cx + w / 2 - 6, base - h * .6)]
    hem = [(cx + w / 2, base)] + [(cx + w / 2 - k * w / 6, base - (3 if k % 2 else -2)) for k in range(1, 6)] + [(cx - w / 2, base)]
    o = ink(wob(top + hem, a=.9), '#d9c39a', 2.2)
    for fx in (-w / 4, 0, w / 5): o += line([(cx + fx * .6, base - h * .85), (cx + fx, base - 4)], 1.3, '#9a7e56', .8)
    o += box(cx + w / 2 - 22, base - 20, 16, 11, 2, '#c58f00', 1.4, .3) + text(cx + w / 2 - 14, base - 11, '?', 9, INK)
    return o

for cx in (70, 160, 250, 330):
    g.append(sheet(cx, 344, 66, 48))

def face(cx, cy, s=1, mood='happy'):
    o = f'<ellipse cx="{cx - 9 * s}" cy="{cy}" rx="{6 * s}" ry="{7 * s}" fill="#fff" stroke="{INK}" stroke-width="1.8"/><ellipse cx="{cx + 9 * s}" cy="{cy}" rx="{6 * s}" ry="{7 * s}" fill="#fff" stroke="{INK}" stroke-width="1.8"/>'
    o += f'<circle cx="{cx - 8 * s}" cy="{cy + 1.5 * s}" r="{3 * s}" fill="{INK}"/><circle cx="{cx + 10 * s}" cy="{cy + 1.5 * s}" r="{3 * s}" fill="{INK}"/><circle cx="{cx - 9 * s}" cy="{cy - .5 * s}" r="{1 * s}" fill="#fff"/><circle cx="{cx + 9 * s}" cy="{cy - .5 * s}" r="{1 * s}" fill="#fff"/>'
    o += line([(cx - 5 * s, cy + 11 * s), (cx, cy + 14 * s), (cx + 5 * s, cy + 11 * s)], 1.8)
    return o

# Hand Crank: wheel, hopper, chute (front left)
hx, hy = 96, 452
g.append(f'<ellipse cx="{hx}" cy="{hy + 4}" rx="56" ry="9" fill="#2a170a" opacity=".45"/>')
g.append(box(hx - 34, hy - 66, 60, 66, 10, '#e3b45c', 2.6))
g.append(ink(wob([(hx - 26, hy - 66), (hx - 20, hy - 88), (hx + 12, hy - 88), (hx + 18, hy - 66)], a=.5), '#b8801c', 2.4))  # hopper
for k in range(3): g.append(circ(hx - 12 + k * 11, hy - 90, 4.5, '#c9ad82', 1.4))
g.append(face(hx - 4, hy - 40, 1))
g.append(circ(hx + 34, hy - 38, 22, 'none', 2.6))
for a in range(0, 360, 60):
    g.append(line([(hx + 34, hy - 38), (hx + 34 + 20 * math.cos(math.radians(a + 15)), hy - 38 + 20 * math.sin(math.radians(a + 15)))], 2.2))
g.append(circ(hx + 34, hy - 38, 5, '#a4552a', 2))
g.append(box(hx + 48, hy - 64, 10, 18, 4, '#a4552a', 2, .4))  # handle
g.append(box(hx - 52, hy - 22, 20, 12, 3, '#7a4f1c', 2, .4))  # chute
g.append(box(hx - 30, hy + 2, 34, 15, 7, '#c58f00', 1.6, .4) + text(hx - 13, hy + 13, '×6', 11, '#2b1a0e'))

# Stamp Press: tall frame and ram (front right), mid-strike with a THUNK
px, py = 262, 456
g.append(f'<ellipse cx="{px}" cy="{py + 4}" rx="58" ry="9" fill="#2a170a" opacity=".45"/>')
g.append(box(px - 44, py - 130, 12, 130, 3, '#4a2610', 2.4, .5))
g.append(box(px + 32, py - 130, 12, 130, 3, '#4a2610', 2.4, .5))
g.append(box(px - 50, py - 142, 100, 16, 5, '#7a4f1c', 2.6))
g.append(line([(px, py - 126), (px, py - 104)], 4))
g.append(box(px - 24, py - 104, 48, 24, 4, '#a82a12', 2.6))  # the ram, coming down
g.append(box(px - 34, py - 64, 68, 64, 10, '#d0432a', 2.6))
g.append(face(px, py - 38, 1.05))
g.append(circ(px + 46, py - 98, 11, '#f4ead4', 2.2))  # gauge
g.append(line([(px + 46, py - 98), (px + 52, py - 104)], 1.8, '#a82a12'))
# THUNK burst
burst = []
for k in range(16):
    r = 34 if k % 2 == 0 else 22; a = math.radians(k * 22.5)
    burst.append((px - 70 + r * math.cos(a), py - 118 + r * .7 * math.sin(a)))
g.append(ink(wob(burst, a=.8), '#ffcf1f', 2.2))
g.append(text(px - 70, py - 113, 'THUNK!', 13, INK, extra='transform="rotate(-6 192 343)"'))

# ---------- the belt along the front, carrying widgets to the crate pile ----------
g.append(box(118, 482, 180, 18, 8, '#3e2614', 2.4))
for k in range(7): g.append(circ(132 + k * 24, 491, 5, '#7a4f1c', 1.4, 8))
def widget(cx, cy, s=1):
    pts = []
    for k in range(16):
        r = (9 if k % 2 == 0 else 7) * s; a = 2 * math.pi * k / 16
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return ink(wob(pts, a=.3), '#ffcf1f', 1.8) + circ(cx, cy, 3 * s, '#c58f00', 1.2, 8, .2)
for x in (150, 206, 262): g.append(widget(x, 474))
# crates, piling up (more crates = more made, visibly)
for (cx, cy) in [(318, 500), (360, 500), (338, 466)]:
    g.append(box(cx - 22, cy - 18, 44, 36, 3, '#b8801c', 2.4))
    g.append(line([(cx - 22, cy - 18), (cx + 22, cy + 18)], 1.6, '#7a4f1c'))
    g.append(line([(cx + 22, cy - 18), (cx - 22, cy + 18)], 1.6, '#7a4f1c'))
for (x, y) in [(330, 444), (346, 440), (338, 432)]: g.append(widget(x, y, .7))

# ---------- the Stamp: a brass plunger standing on the floor, bottom left ----------
sx, sy = 62, 556
g.append(f'<ellipse cx="{sx}" cy="{sy}" rx="56" ry="11" fill="#1a0e05" opacity=".55"/>')
g.append(box(sx - 36, sy - 24, 72, 24, 7, '#3e2614', 2.8))
g.append(box(sx - 8, sy - 58, 16, 36, 3, '#e3b45c', 2.6))
g.append(ink(wob([(sx - 52, sy - 56), (sx - 47, sy - 84), (sx - 20, sy - 100), (sx + 20, sy - 100), (sx + 47, sy - 84), (sx + 52, sy - 56)], a=.6), '#d0432a', 3.2))
g.append(f'<path d="M{sx - 34} {sy - 84}q18-12 40-10" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55" fill="none"/>')
g.append(text(sx, sy - 66, 'STAMP', 16, '#fbf3df'))
g.append(box(sx + 50, sy - 70, 40, 20, 4, '#fbf3df', 1.8, .5, f'transform="rotate(8 {sx + 70} {sy - 60})"'))
g.append(text(sx + 70, sy - 55, '+2', 13, '#1f9a5a', extra=f'transform="rotate(8 {sx + 70} {sy - 60})"'))

# ---------- the workbench: one card, the one decision that matters now ----------
g.append(ink(wob([(-4, 566), (W + 4, 562), (W + 4, 600), (-4, 604)], a=.6), '#4a2610', 3))  # bench edge
for k in range(5): g.append(line([(0, 574 + k * 6), (W, 572 + k * 6 + (k % 2))], 1, '#3e2614', .8))
g.append(f'<rect y="600" width="{W}" height="{H - 600}" fill="#2e1d10"/>')
for k in range(9): g.append(line([(0, 612 + k * 26), (W, 610 + k * 26)], 1, '#3a2418', 1.2))
card = f'<g transform="rotate(-1.2 195 690)">' + box(20, 616, 350, 150, 8, '#f4ead4', 2.6) + f'<rect x="22" y="618" width="346" height="146" fill="#f4ead4" filter="url(#paper)"/>'
# the machine on the card, small
card += box(40, 640, 70, 70, 10, '#d0432a', 2.4) + face(75, 668, .85)
card += box(36, 630, 8, 84, 2, '#4a2610', 1.6, .4) + box(106, 630, 8, 84, 2, '#4a2610', 1.6, .4) + box(32, 624, 86, 10, 3, '#7a4f1c', 1.8, .4)
card += text(128, 652, 'NEXT ON THE FLOOR', 9.5, '#a4552a', 'Barlow', 'start', 'font-weight="700" letter-spacing="1.6"')
card += text(128, 676, 'Stamp Press', 22, INK, anchor='start')
card += text(128, 696, 'Thunk. Widget. Thunk.', 13, '#6e4c2a', 'IM Fell English', 'start', 'font-style="italic"')
# the buy button: brass, sitting on its darker edge
card += box(128, 714, 220, 40, 12, '#7a4f1c', 2.4) + box(128, 708, 220, 40, 12, '#f2c14e', 2.6)
card += f'<path d="M140 716q90-6 196 0" stroke="#fff" stroke-width="3" opacity=".5" fill="none" stroke-linecap="round"/>'
card += widget(176, 728, .85) + text(222, 736, '34', 20, INK) + text(300, 735, 'BUILD', 15, INK)
card += '</g>'
g.append(card)
g.append(line([(150, 784), (240, 784)], 4, '#6e4c2a'))
g.append(text(195, 800, 'ALL MACHINES', 9, '#c9ad82', 'Barlow', extra='font-weight="700" letter-spacing="2"'))

# ---------- the four places, burned into the bench edge ----------
def icon(kind, cx, cy, on):
    col = '#ffcf1f' if on else '#c9ad82'
    if kind == 'build': o = box(cx - 9, cy - 4, 18, 13, 2, 'none', 2, .3) + line([(cx - 5, cy - 4), (cx - 5, cy - 9), (cx + 5, cy - 9), (cx + 5, cy - 4)], 2)
    elif kind == 'boost': o = ink(wob([(cx + 2, cy - 11), (cx - 7, cy + 1), (cx, cy + 1), (cx - 2, cy + 11), (cx + 7, cy - 2), (cx, cy - 2)], a=.2), 'none', 2)
    elif kind == 'rivals': o = line([(cx - 7, cy + 11), (cx - 7, cy - 10)], 2) + ink(wob([(cx - 7, cy - 10), (cx + 9, cy - 6), (cx - 7, cy - 1)], a=.2), 'none', 2)
    else: o = box(cx - 8, cy - 6, 16, 16, 4, 'none', 2, .3) + line([(cx - 6, cy - 9), (cx + 6, cy - 9)], 2)
    return f'<g stroke="{col}" style="stroke:{col}">{o.replace(INK, col)}</g>'
for i, (k, lab) in enumerate([('build', 'Build'), ('boost', 'Boost'), ('rivals', 'Rivals'), ('jar', 'Collection')]):
    cx = 49 + i * 97
    if i == 0: g.append(box(cx - 40, 812, 80, 30, 8, '#4a2610', 0, .4))
    g.append(icon(k, cx, 824, i == 0))
    g.append(text(cx, 840, lab.upper(), 8, '#ffcf1f' if i == 0 else '#c9ad82', 'Barlow', extra='font-weight="700" letter-spacing="1.4"'))

svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{defs}{"".join(g)}</svg>'
open(sys.argv[1] if len(sys.argv) > 1 else 'keyart.svg', 'w').write(svg)
print(len(svg), 'bytes')
