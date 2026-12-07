"""Snap the game's stylesheet to the art bible's tokens (docs/redesign/ART_BIBLE.md) and count what changed.

Only the CSS inside <style> is touched; game logic, canvas art and faction data are left alone.
- font sizes   -> the type scale: 11 12 13 14 16 18 22 28 34 px (clamp() and the one 90px hero stay)
- radii        -> 4 8 12 16 px, pill (99px) and circle (50%); 0 and multi-value radii stay
- spacing      -> padding / margin / gap in px on a 2-4-8 grid: 2 4 6 8 12 16 20 24 32 40 48 (layout offsets over 52px stay)
- weights      -> 400 and 700 (500 -> 400; 600, 800, 900 -> 700)
- depth        -> every soft drop shadow becomes a depth token: raised (offset under 4px) or lifted, warm on parchment
                  (--sh1, --sh2) or black over wood (--sd1, --sd2). Rings, press edges, insets and coloured glows stay.
- motion       -> one spring easing; transitions under .7s snap to .12 .2 .3 .5 s
- colours      -> the palette: every hex colour becomes its nearest palette colour (CIE76), keeping its own alpha.
                  The palette is the named colours (PINS) plus the most used colours, picked so no two are closer than
                  dE 10 (--palette N sets how many; default 38). Text colours only move away from their background:
                  dark text snaps to an equal or darker colour, light text to an equal or lighter one
                  (text means color: and the text variables --mute, --ink, --text, --fg). Surfaces (background:, --*bg*, --*card*)
                  follow the same rule, so text on them keeps its contrast. Black and white stay exact.

Usage: python3 tokens.py index.html [--write] [--palette N]   prints counts before -> after and the palette; --write saves"""
import re, sys, math, collections

TYPE = [11, 12, 13, 14, 16, 18, 22, 28, 34]
RADII = [4, 8, 12, 16]
SPACE = [0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48]

def split_list(v):
    out, d, cur = [], 0, ''
    for ch in v:
        d += ch == '('; d -= ch == ')'
        if ch == ',' and d == 0: out.append(cur); cur = ''
        else: cur += ch
    return out + [cur]

def near(v, scale): return min(scale, key=lambda s: (abs(s - v), -s))

def hex_rgba(h):
    h = h[1:]
    if len(h) in (3, 4): h = ''.join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4)); a = h[6:8] if len(h) == 8 else 'ff'
    return (r, g, b), a

def lab(rgb):
    def f(c):
        c /= 255; return ((c + .055) / 1.055) ** 2.4 if c > .04045 else c / 12.92
    r, g, b = (f(c) for c in rgb)
    x, y, z = (r * .4124 + g * .3576 + b * .1805) / .95047, r * .2126 + g * .7152 + b * .0722, (r * .0193 + g * .1192 + b * .9505) / 1.08883
    t = lambda v: v ** (1 / 3) if v > .008856 else 7.787 * v + 16 / 116
    return 116 * t(y) - 16, 500 * (t(x) - t(y)), 200 * (t(y) - t(z))

def counts(css):
    fs = re.findall(r'font-size:\s*([0-9.]+)px', css) + re.findall(r'font:\s*(?:italic\s+)?(?:\d00\s+)?([0-9.]+)px', css)
    return dict(colours=len(set(c.lower() for c in re.findall(r'#[0-9a-fA-F]{3,8}\b', css))),
                font_sizes=len(set(float(x) for x in fs)),
                radii=len(set(re.findall(r'border-radius:\s*([^;}]+)', css))),
                spacing=len(set(re.findall(r'(?:padding|margin|gap):\s*([^;}]+)', css))),
                shadows=len(set(re.findall(r'box-shadow:\s*([^;}]+)', css))),
                drop_shadows=len(set(p.strip() for v in re.findall(r'box-shadow:\s*([^;}]+)', css) for p in split_list(v.replace('!important', ''))
                                     if re.fullmatch(r'0(?:px)? [\d.]+px [1-9][\d.]*px(?: -?[\d.]+px)? #[0-9a-fA-F]{3,8}', p.strip()) or p.strip().startswith('var(--s'))),
                spacing_px=len(set(x for v in re.findall(r'(?:padding|margin|gap)[a-z-]*:\s*([^;}]+)', css) for x in re.findall(r'([0-9.]+)px', v))),
                transitions=len(set(re.findall(r'transition[a-z-]*:\s*([^;}]+)', css))),
                easings=len(set(re.findall(r'cubic-bezier\([^)]*\)', css))),
                weights=len(set(re.findall(r'font-weight:\s*(\d+)', css) + re.findall(r'font:\s*(?:italic\s+)?(\d00)\s', css))))

def snap(css):
    # type
    def fsz(m):
        v = float(m.group(2)); return m.group(1) + (m.group(2) if v >= 60 else str(near(v, TYPE))) + 'px'
    css = re.sub(r'(font-size:\s*)([0-9.]+)px', fsz, css)
    css = re.sub(r'(font:\s*(?:italic\s+)?(?:\d00\s+)?)([0-9.]+)px', fsz, css)
    # radii: single values only
    def rad(m):
        v = m.group(2).strip()
        mm = re.fullmatch(r'([0-9.]+)px', v)
        if not mm: return m.group(0)
        n = float(mm.group(1))
        if n == 0: return m.group(0)
        return m.group(1) + ('99px' if n >= 24 else f'{near(n, RADII)}px')
    css = re.sub(r'(border-radius:\s*)([^;}]+)', rad, css)
    # spacing: every px number inside padding / margin / gap (negatives keep their sign)
    def sp(m):
        body = re.sub(r'(-?)([0-9.]+)px', lambda k: k.group(1) + (f'{near(float(k.group(2)), SPACE)}px' if float(k.group(2)) <= 52 else k.group(2) + 'px'), m.group(2))
        return m.group(1) + body
    css = re.sub(r'((?:padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|(?:row-|column-)?gap):\s*)([^;}]+)', sp, css)
    # weights: Barlow at 400 and 700 only
    css = re.sub(r'(font-weight:\s*)(500|600|800|900)\b', lambda m: m.group(1) + ('400' if m.group(2) == '500' else '700'), css)
    css = re.sub(r'(font:\s*(?:italic\s+)?)(500|600|800|900)(\s)', lambda m: m.group(1) + ('400' if m.group(2) == '500' else '700') + m.group(3), css)
    # motion: one spring curve, and short transitions on four steps (loops and long animations keep their timing)
    css = re.sub(r'cubic-bezier\(\.3,1\.[4-7],\.5,1\)', 'cubic-bezier(.3,1.5,.5,1)', css)
    def tr(m):
        return m.group(1) + re.sub(r'(?<![0-9])(\d*\.?\d+)s\b', lambda k: (f"{near(float(k.group(1)), [.12, .2, .3, .5]):g}s".lstrip('0') if float(k.group(1)) < .7 else k.group(0)), m.group(2))
    css = re.sub(r'(transition(?:-duration)?:\s*)([^;}]+)', tr, css)
    # depth: soft drop shadows onto the two steps, in a warm and a dark version
    def shadow(m):
        out = []
        for p in split_list(m.group(2)):
            imp = ' !important' if '!important' in p else ''; q = p.replace('!important', '').strip()
            k = re.fullmatch(r'0(?:px)? ([\d.]+)px ([\d.]+)px(?: -?[\d.]+px)? (#[0-9a-fA-F]{3,8})', q)
            if k and float(k.group(1)) > 0 and float(k.group(2)) > 0:
                rgb, a = hex_rgba(k.group(3)); L = lab(rgb)[0]
                if L < 30:  # a dark drop shadow, not a glow
                    warm = max(rgb) - min(rgb) > 20
                    lift = float(k.group(1)) >= 4
                    p = 'var(--%s%d)' % ('sh' if warm else 'sd', 2 if lift else 1) + imp
            out.append(p)
        return m.group(1) + ','.join(out)
    css = re.sub(r'((?<![-\w])box-shadow:\s*)([^;}]+)', shadow, css)
    if '--sd1:' not in css:
        css = css.replace('--sh2:', '--sd1:0 2px 4px -1px #0008;--sd2:0 10px 28px -10px #000c;--sh2:', 1)
    # colours: onto the palette
    pal = palette(css, N)
    def col(m, text=False, tol=.5):
        c = m.group(0)
        if len(c) - 1 not in (3, 4, 6, 8): return c
        rgb, a = hex_rgba(c); L = lab(rgb)
        cand = pal
        if text:  # text never loses contrast: dark text only gets darker, light text only lighter (surfaces: the same)
            side = [p for p in pal if (p[1][0] <= L[0] + tol if L[0] < 55 else p[1][0] >= L[0] - tol)]
            cand = side or pal
        best = min(cand, key=lambda p: math.dist(p[1], L))[0]
        return best + ('' if a == 'ff' else a)
    css = re.sub(r'((?<![-\w])color:\s*|--w?(?:mute|ink|text|fg)[\w-]*:\s*)([^;}]+)', lambda d: d.group(1) + re.sub(r'#[0-9a-fA-F]{3,8}\b', lambda m: col(m, True), d.group(2)), css)
    # surfaces keep their distance from the text on them the same way: light ones only lighter, dark ones only darker
    css = re.sub(r'((?<![-\w])background(?:-color)?:\s*|--[\w-]*(?:bg|card)[\w-]*:\s*)([^;}]+)', lambda d: d.group(1) + re.sub(r'#[0-9a-fA-F]{3,8}\b', lambda m: col(m, True, 1.5), d.group(2)), css)
    css = re.sub(r'#[0-9a-fA-F]{3,8}\b', col, css)
    return css

# the named colours of the workshop: wood, paper, ink, brass, cobalt-copper, tomato, leaf green, rarity and alert colours
PINS = ['#ffffff', '#000000', '#2b1a0e', '#2e1d10', '#7a5c3c', '#f3e5c6', '#a4552a', '#4a2610', '#f2c14e', '#d0432a', '#b8801c',
        '#e3b45c', '#7a4f1c', '#4a2e18', '#3e2614', '#2a170a', '#1a0e05', '#f6e6c4', '#c9ad82', '#6e4c2a', '#f4ead4', '#fbf3df',
        '#1f9a5a', '#c58f00', '#a82a12',
        '#0c7a4c', '#3ee08f', '#36c5f0', '#2a5a7a', '#4f67ea', '#8b5cf6', '#ff5fa2', '#c0392b', '#2a2350', '#a8d0e6', '#e6d4ac', '#f8eed6', '#ffcf1f']  # greens, sky, deep blue, blue, violet, pink, alert red, night sky, pale sky (muted text on night), page and card parchment
N = 38
def palette(css, n):
    found = collections.Counter()
    for c in re.findall(r'#[0-9a-fA-F]{3,8}\b', css):
        if len(c) - 1 in (3, 4, 6, 8): found['#%02x%02x%02x' % hex_rgba(c.lower())[0]] += 1
    pal = [(c, lab(hex_rgba(c)[0])) for c in PINS]
    for c, k in found.most_common():
        if len(pal) >= n: break
        L = lab(hex_rgba(c)[0])
        if all(math.dist(L, p[1]) >= 10 for p in pal): pal.append((c, L))
    return pal

if __name__ == '__main__':
    path = sys.argv[1]; html = open(path, encoding='utf-8').read()
    if '--palette' in sys.argv: N = int(sys.argv[sys.argv.index('--palette') + 1])
    blocks = list(re.finditer(r'(<style[^>]*>)(.*?)(</style>)', html, re.S))
    before = counts(''.join(b.group(2) for b in blocks))
    out = html
    for b in reversed(blocks): out = out[:b.start(2)] + snap(b.group(2)) + out[b.end(2):]
    after = counts(''.join(b.group(2) for b in re.finditer(r'(<style[^>]*>)(.*?)(</style>)', out, re.S)))
    for k in before: print(f"{k:<11} {before[k]:>4} -> {after[k]:>4}")
    pal = palette(''.join(b.group(2) for b in blocks), N)
    print('palette', len(pal), ' '.join(p[0] for p in pal))
    if '--write' in sys.argv: open(path, 'w', encoding='utf-8').write(out); print('written')
