"""Lay the parts from sheet.js on one labelled page: python3 sheet.py <dir>  ->  <dir>/component_sheet.png"""
import sys, json
from PIL import Image, ImageDraw, ImageFont
d = sys.argv[1]; names = json.load(open(f'{d}/parts.json'))
ims = [Image.open(f'{d}/{i}.png').convert('RGB') for i in range(len(names))]
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
except OSError: font = ImageFont.load_default()
W, gap, colw = 1700, 40, 800
cols = [[], []]; hs = [0, 0]
for n, im in zip(names, ims):
    s = min(1, colw / im.width); im = im.resize((int(im.width * s), int(im.height * s)))
    c = 0 if hs[0] <= hs[1] else 1; cols[c].append((n, im)); hs[c] += im.height + 70
page = Image.new('RGB', (W, max(hs) + 160), '#efe6d2'); dr = ImageDraw.Draw(page)
dr.text((gap, 40), 'Widget Works: component sheet (cut from the running game, art bible tokens)', fill='#2b1a0e', font=font)
for c, items in enumerate(cols):
    y = 110; x = gap + c * (colw + 60)
    for n, im in items:
        dr.text((x, y), n, fill='#7a5c3c', font=font); y += 36; page.paste(im, (x, y)); y += im.height + 34
page.save(f'{d}/component_sheet.png'); print(page.size)
