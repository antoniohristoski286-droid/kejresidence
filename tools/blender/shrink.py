"""Кеш од текстурите за рендер: најмногу 2048 px и 8 бита (16-битните 4K текстури бараат 8 GB меморија).

  python3 tools/blender/shrink.py          (HDRI не се пипа)"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT, MAX = os.path.join(HERE, 'assets'), os.path.join(HERE, 'build', 'tex'), 2048


def one(p):
    dst = os.path.join(OUT, os.path.relpath(p, SRC))
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(p):
        return 0
    im = Image.open(p)
    if im.mode.startswith('I'):                       # 16-битна сива
        im = im.convert('I').point(lambda v: v / 257).convert('L')
    if max(im.size) > MAX:
        k = MAX / max(im.size)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, **({'compress_level': 1} if dst.endswith('.png') else {'quality': 96, 'subsampling': 0}))
    return 1


if __name__ == '__main__':
    fs = [os.path.join(d, f) for d, _, n in os.walk(SRC) for f in n if f.lower().endswith(('.png', '.jpg', '.jpeg'))]
    with ProcessPoolExecutor(4) as ex:
        print('нови', sum(ex.map(one, fs)), 'од', len(fs), file=sys.stderr)
