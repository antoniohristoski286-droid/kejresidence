"""Од рендерите на зградата (tower.py --pass split --view Standard --sky 0) ги прави сликите за stage.js.

  python3 publish_stage.py build/stage/f.png --az=-20,-18,...  --start 22

Ако постои и x_<агол>_env.png (рендер од 6000 px), тој агол добива и најголема слика img/stage/x/.
Денот е посебен рендер: tower.py --pass env --sun 38,-42,7 --day 1.5 --exposure -1 --out build/stage/d.png (и dx_22.png од 6000 px).
Од него се прават day-NN.webp; ако нема d_<агол>.png за сите агли, страницата нема „Ден“.

Прави img/stage/{s,l}/env-NN.webp, lamp-NN.webp, plate.webp (небо и ридови) и stage-data.js.
"""
import argparse
import json
import os
import re
import subprocess
import time

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'img', 'stage')
ap = argparse.ArgumentParser()
ap.add_argument('base')
ap.add_argument('--az', required=True)
ap.add_argument('--start', type=float, required=True)
ap.add_argument('--small', type=int, default=1600)
ap.add_argument('--yaw0', type=float, default=-6)
ap.add_argument('--plate', type=int, default=3200)
ap.add_argument('--plate-only', action='store_true')
A = ap.parse_args()
az = [float(v) for v in A.az.split(',')]
for d in ('s', 'l'):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)

base, ext = os.path.splitext(A.base)
size = None
xl = []
for i, a in enumerate(az):
    big = os.path.join(os.path.dirname(base), f'x_{a:g}_env{ext}')
    if os.path.exists(big):
        xl.append(i)
        if not A.plate_only:
            os.makedirs(os.path.join(OUT, 'x'), exist_ok=True)
            Image.open(big).convert('RGBA').save(f'{OUT}/x/env-{i:02d}.webp', quality=82, method=6, alpha_quality=90)
    if A.plate_only:
        size = (3600, 1800)
        break
    tag = f'_{a:g}'
    env, lamp = Image.open(f'{base}{tag}_env{ext}').convert('RGBA'), Image.open(f'{base}{tag}_lamps{ext}').convert('RGB')
    size = env.size
    sm = (A.small, round(A.small * size[1] / size[0]))
    env.save(f'{OUT}/l/env-{i:02d}.webp', quality=84, method=6, alpha_quality=90)
    env.resize(sm, Image.LANCZOS).save(f'{OUT}/s/env-{i:02d}.webp', quality=76, method=6, alpha_quality=80)
    lamp.save(f'{OUT}/l/lamp-{i:02d}.webp', quality=80, method=6)
    lamp.resize(sm, Image.LANCZOS).save(f'{OUT}/s/lamp-{i:02d}.webp', quality=74, method=6)

# ден: истата зграда на сонце
dd = os.path.dirname(base)
day = all(os.path.exists(f'{dd}/d_{a:g}{ext}') for a in az)
for i, a in enumerate(az if day and not A.plate_only else []):
    d = Image.open(f'{dd}/d_{a:g}{ext}').convert('RGBA')
    d.save(f'{OUT}/l/day-{i:02d}.webp', quality=84, method=6, alpha_quality=90)
    d.resize((A.small, round(A.small * d.height / d.width)), Image.LANCZOS).save(f'{OUT}/s/day-{i:02d}.webp', quality=76, method=6, alpha_quality=80)
    if i in xl:                                   # без посебна голема слика: од обичната, за адресата да постои
        big = f'{dd}/dx_{a:g}{ext}'
        (Image.open(big).convert('RGBA') if os.path.exists(big) else d).save(f'{OUT}/x/day-{i:02d}.webp', quality=82, method=6, alpha_quality=90)

# небо и ридови: исечок од истата панорама што ја осветлува зградата
H, W = 4096, 8192
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(HERE, 'assets', 'hdris', 'bell_park_dawn.hdr'), '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'],
                     check=True, capture_output=True).stdout
hdr = np.frombuffer(raw, '<f4').reshape(3, H, W)[[2, 0, 1]].transpose(1, 2, 0)   # gbr -> rgb
span = max(az) - min(az)
half = 38                                                      # степени лево и десно од центарот на кадарот
x0, x1 = A.yaw0 - max(az) - half, A.yaw0 - min(az) + half
y0, y1 = -14, 40
cols = np.arange(round((x1 - x0) / 360 * W))
u = ((x0 + (cols + .5) * 360 / W) / 360 + .5) % 1               # yaw 0 = средина на панорамата
r0, r1 = round((90 - y1) / 180 * H), round((90 - y0) / 180 * H)
img = hdr[r0:r1][:, (u * W).astype(int) % W]
img = np.clip(1 - np.exp(-img * .8), 0, 1)                    # небото е посветло од 1: меко го собираме за да не изгори
srgb = np.where(img <= .0031308, img * 12.92, 1.055 * np.power(np.maximum(img, 1e-6), 1 / 2.4) - .055)
im = Image.fromarray((srgb * 255 + .5).astype('uint8'))
im = im.filter(ImageFilter.GaussianBlur(1.5)).resize((A.plate, round(A.plate * im.height / im.width)), Image.LANCZOS)   # мала длабинска нејаснотија
im.save(f'{OUT}/plate.webp', quality=80, method=6)
day = all(os.path.exists(f'{OUT}/{s}/day-{i:02d}.webp') for s in 'sl' for i in range(len(az)))   # само она што навистина е запишано
data = {'v': int(time.time()), 'az': az, 'start': min(range(len(az)), key=lambda i: abs(az[i] - A.start)), 'w': size[0], 'h': size[1], 'x': xl, 'day': day,
        'plate': {'yaw0': A.yaw0, 'x0': x0, 'x1': x1, 'y0': y0, 'y1': y1}}
open(f'{OUT}/stage-data.js', 'w').write('// Автоматски направено со tools/blender/publish_stage.py\nconst STAGE = ' + json.dumps(data) + ';\n')
# preload во index.html мора да ја има истата верзија, инаку сликата се симнува двапати
page = os.path.join(HERE, '..', '..', 'index.html')
html = open(page, encoding='utf-8').read()
new, n = re.subn(r'img/stage/plate\.webp(\?v=\d+)?', f"img/stage/plate.webp?v={data['v']}", html)
assert n == 1, 'preload за plate.webp не е најден во index.html'
open(page, 'w', encoding='utf-8').write(new)
print(json.dumps(data), {d: round(sum(os.path.getsize(os.path.join(OUT, d, f)) for f in os.listdir(os.path.join(OUT, d))) / 1e6, 2) for d in ('s', 'l')},
      'plate KB', os.path.getsize(f'{OUT}/plate.webp') // 1024)
