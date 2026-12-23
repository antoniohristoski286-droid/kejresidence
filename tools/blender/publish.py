"""Готов рендер → слики за сајтот + насоки на вратите.

  python3 tools/blender/publish.py A-living --pano build/A-living.png --photo build/A-living-photo.png
Прави img/pano/<соба>.webp (+ -4k, -preview), img/rooms/<соба>.webp (+ -1280) и го дополнува img/pano/pano-data.js.
Насоките се сметаат од планот (build/plan-<тип>.json) и од местото на камерата: ништо не се внесува рачно.
"""
import argparse
import json
import math
import os
import re

from PIL import Image

from camera import CAMERA, EYE

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DATA = os.path.join(ROOT, 'img/pano/pano-data.js')
DOOR_H = 1.05                                         # hotspot на висина на рачката
HEAD = ('// Го прави tools/blender/publish.py од планот; не се менува рачно.\n'
        '// yaw 0 = средина на сликата, + = десно; степени.\n')

ap = argparse.ArgumentParser()
ap.add_argument('key')
ap.add_argument('--pano', required=True)
ap.add_argument('--photo', required=True)             # сајтот бара фотографија за секоја соба со панорама
A = ap.parse_args()
Image.MAX_IMAGE_PIXELS = None


def save(im, rel, q):
    p = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p, 'WEBP', quality=q, method=6)
    print(rel, im.size, os.path.getsize(p) // 1024, 'KB')


def rgb(path):
    """16-битен PNG → 8 бита преку PIL (sRGB, без промена на бои)."""
    return Image.open(path).convert('RGB')


im, ph = rgb(A.pano), rgb(A.photo)
if im.width not in (4096, 8192):                      # WebGL1: друга ширина = црна слика во прегледувачот
    raise SystemExit(f'Панорамата мора да е широка 4096 или 8192 px, а е {im.width}')
if ph.width < 1280:
    raise SystemExit(f'Фотографијата е премала: {ph.size}')
save(im, f'img/pano/{A.key}.webp', 86)
save(im.resize((4096, 2048), Image.LANCZOS), f'img/pano/{A.key}-4k.webp', 86)          # телефон
save(im.resize((1024, 512), Image.LANCZOS), f'img/pano/{A.key}-preview.webp', 70)
save(ph, f'img/rooms/{A.key}.webp', 86)
save(ph.resize((1280, round(1280 * ph.height / ph.width)), Image.LANCZOS), f'img/rooms/{A.key}-1280.webp', 80)

typ, room = A.key.split('-')
plan = json.load(open(os.path.join(HERE, 'build', f'plan-{typ}.json')))
cx, cy = CAMERA[A.key]['spot']


def yaw_to(x, y):
    return round(math.degrees(math.atan2(x - cx, cy - y)), 1)


doors = {}
for d in plan['doors']:
    if room not in (d['a'], d['b']):
        continue
    x, y = (d['c'], d['mid']) if d['o'] == 'v' else (d['mid'], d['c'])
    dist = math.hypot(x - cx, y - cy)
    doors[d['b'] if d['a'] == room else d['a']] = [yaw_to(x, y), round(math.degrees(math.atan2(DOOR_H - EYE, dist)), 1)]

data = {}
if os.path.exists(DATA):
    m = re.search(r'window\.PANO_DATA = (\{.*\});', open(DATA, encoding='utf8').read(), re.S)
    data = json.loads(m.group(1)) if m else {}
yaw, pitch = CAMERA[A.key].get('start', (0, -4))
data.setdefault(typ, {})[room] = {'yaw': yaw, 'pitch': pitch, 'doors': doors}
with open(DATA, 'w', encoding='utf8') as f:
    f.write(HEAD + 'window.PANO_DATA = ' + json.dumps(data, indent=1) + ';\n')
print(json.dumps(data[typ][room]))
