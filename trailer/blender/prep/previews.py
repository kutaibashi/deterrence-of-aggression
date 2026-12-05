"""Copy each shot's beauty of a round into previews/<shot>.png (8-bit) and build previews/sheet.png with the
central 1080/1920 safe box drawn on each tile.

    python3 prep/previews.py r01                 every shot from round r01
    python3 prep/previews.py r02 b1=r03 b9=r03   a default round and per-shot overrides
    python3 prep/previews.py r00 --out previews/r00

Tiles carry the round they come from; the note says which rounds are on the sheet."""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
out_dir = os.path.join(HERE, 'previews')
if '--out' in args:
    i = args.index('--out')
    out_dir = os.path.join(HERE, args[i + 1])
    del args[i:i + 2]
default = args[0] if args and '=' not in args[0] else 'r00'
override = dict(a.split('=', 1) for a in args if '=' in a)
SHOTS = [('b1', 'B1 cold open  f0-240'), ('b2', 'B2 the break  f240-360'), ('b4', 'B4 Aleppo  f480-660'),
         ('b6', 'B6 Hama  f780-900'), ('b8', 'B8 Homs  f1020-1200'), ('b9', 'B9 Saydnaya  f1200-1380'),
         ('b11', 'B11 Damascus  f1560-1710')]
T, PAD = 720, 16
os.makedirs(out_dir, exist_ok=True)
sheet = Image.new('RGB', (4 * T + 5 * PAD, 2 * T + 3 * PAD + 2 * 34), (11, 10, 8))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 22)
except OSError:
    font = ImageFont.load_default()
used = []
for i, (s, label) in enumerate(SHOTS):
    rnd = override.get(s, default)
    used.append('%s %s' % (s.upper(), rnd))
    im = Image.open(os.path.join(HERE, 'shots', s, 'rounds', rnd, 'plate', 'beauty.png')).convert('RGB')
    im.save(os.path.join(out_dir, s + '.png'))
    t = im.resize((T, T), Image.LANCZOS)
    td = ImageDraw.Draw(t)
    a, b = T * (1 - 1080 / 1920) / 2, T * (1 + 1080 / 1920) / 2
    for xy in [(a, 0, a, T), (b, 0, b, T), (0, a, T, a), (0, b, T, b)]:
        td.line(xy, fill=(217, 180, 90), width=1)
    x = PAD + (i % 4) * (T + PAD)
    y = PAD + (i // 4) * (T + PAD + 34)
    sheet.paste(t, (x, y + 34))
    d.text((x, y + 4), label + ('  ' + rnd if rnd != default else ''), fill=(243, 235, 220), font=font)
rounds = sorted(set([default] + list(override.values())))
note = 'lookdev previews (960 px), round %s' % default
if override:
    note += '\n(%s)' % ', '.join('%s %s' % (k.upper(), v) for k, v in override.items())
note += '\nbrass lines: central 1080 px column and band'
d.text((PAD + 3 * (T + PAD), PAD + T + PAD + 34 + 40), note, fill=(217, 180, 90), font=font)
sheet.save(os.path.join(out_dir, 'sheet.png'))
print('wrote', out_dir, '·', ', '.join(used))
