"""Графики за рамките на ѕидот: апстрактни облици, гранчиња, виножито (наш цртеж) и црно-бел пејзаж (од CC0 HDR, Poly Haven).
Пуштање: python make-art.py <montorfano.jpg>   (Pillow + numpy)"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'art')
Image.MAX_IMAGE_PIXELS = None
rs = np.random.RandomState(3)


def paper(w, h, base=(243, 238, 228)):
    n = rs.normal(0, 1, (h, w))
    n = np.asarray(Image.fromarray((n * 30 + 128).clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2)), float) - 128
    return (np.array(base)[None, None] + n[..., None] * .22).clip(0, 255)


def shapes():
    W, H, S = 1000, 1400, 2
    img = paper(W, H)

    def lay(draw, col):
        m = Image.new('L', (W * S, H * S), 0)
        draw(ImageDraw.Draw(m))
        m = np.asarray(m.resize((W, H), Image.LANCZOS), float) / 255
        g = np.asarray(Image.fromarray((rs.rand(H, W) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6)), float) / 255
        ink = (.93 + (g - .5) * .55).clip(0, 1) * m                # нерамно мастило, како отпечаток
        img[:] = img * (1 - ink[..., None]) + np.array(col)[None, None] * ink[..., None]
    blob = lambda cx, cy, r, sq, ph: [(S * (cx + r * sq * math.cos(a) * (1 + .13 * math.sin(2 * a + ph) + .06 * math.sin(3 * a + 2 * ph))),
                                       S * (cy + r * math.sin(a) * (1 + .10 * math.cos(2 * a + ph)))) for a in np.linspace(0, 2 * math.pi, 240)]
    lay(lambda d: d.polygon(blob(430, 520, 235, 1.0, .6), fill=255), (188, 128, 96))
    lay(lambda d: d.polygon(blob(600, 830, 215, 1.15, 2.1), fill=255), (139, 148, 121))
    lay(lambda d: d.polygon(blob(395, 960, 105, 1.0, 4.0), fill=255), (62, 58, 53))
    lay(lambda d: d.line([(S * (250 + 520 * t), S * (330 + 760 * t + 120 * math.sin(5 * t))) for t in np.linspace(0, 1, 200)], fill=255, width=7), (62, 58, 53))
    Image.fromarray(img.clip(0, 255).astype('uint8')).save(os.path.join(OUT, 'shapes.jpg'), quality=90)


def lines():
    """Две гранчиња со тенка линија."""
    W, H, S = 1000, 1400, 2
    img = paper(W, H, (241, 235, 224))
    m = Image.new('L', (W * S, H * S), 0)
    d = ImageDraw.Draw(m)
    for x0, lean, n, top in ((455, -.10, 9, 260), (590, .16, 7, 430)):
        stem = lambda t: (x0 + lean * 700 * t + 34 * math.sin(3 * t), 1150 - (1150 - top) * t)
        d.line([(S * a, S * b) for a, b in map(stem, np.linspace(0, 1, 120))], fill=255, width=9)
        for i in range(n):
            t = .16 + .84 * i / (n - 1)
            for sd in (-1, 1) if i < n - 1 else (0,):
                cx, cy = stem(t)
                an, ln = math.radians(-90 + sd * 52), 175 * (1.12 - .5 * t)
                pts = [(S * (cx + ln * u * math.cos(an) - w * ln * .19 * math.sin(math.pi * u) * math.sin(an)),
                        S * (cy + ln * u * math.sin(an) + w * ln * .19 * math.sin(math.pi * u) * math.cos(an)))
                       for w, us in ((1, np.linspace(0, 1, 40)), (-1, np.linspace(1, 0, 40))) for u in us]
                d.line(pts + pts[:1], fill=255, width=9)
    a = np.asarray(m.resize((W, H), Image.LANCZOS), float)[..., None] / 255 * .9
    img[:] = img * (1 - a) + np.array((74, 70, 62))[None, None] * a
    Image.fromarray(img.clip(0, 255).astype('uint8')).save(os.path.join(OUT, 'lines.jpg'), quality=90)


def kids():
    """Виножито и сонце за детската соба (квадрат)."""
    W, S = 1000, 2
    img = paper(W, W)
    for col, box in [((181, 101, 74), 330), ((216, 166, 87), 262), ((95, 122, 134), 194), ((139, 148, 121), 126)]:
        m = Image.new('L', (W * S, W * S), 0)
        ImageDraw.Draw(m).arc([S * (500 - box), S * (690 - box), S * (500 + box), S * (690 + box)], 180, 360, fill=255, width=46 * S)
        a = np.asarray(m.resize((W, W), Image.LANCZOS), float)[..., None] / 255 * .93
        img[:] = img * (1 - a) + np.array(col)[None, None] * a
    m = Image.new('L', (W * S, W * S), 0)
    ImageDraw.Draw(m).ellipse([S * 700, S * 150, S * 830, S * 280], fill=255)
    a = np.asarray(m.resize((W, W), Image.LANCZOS), float)[..., None] / 255 * .93
    img[:] = img * (1 - a) + np.array((216, 166, 87))[None, None] * a
    Image.fromarray(img.clip(0, 255).astype('uint8')).save(os.path.join(OUT, 'kids.jpg'), quality=90)


def photo(src):
    im = Image.open(src).convert('L')
    w, h = im.size
    # исечок 3:4 од хоризонтот, со бел пасе-парту околу фотографијата
    cw, ch = int(w * .085), int(w * .085 * 1.12)
    x, y = int(w * .80), int(h * .5 - ch * .66)
    c = im.crop((x, y, x + cw, y + ch)).resize((720, 806), Image.LANCZOS)
    a = np.asarray(c, float)
    lo, hi = np.percentile(a, (1, 99))
    a = ((a - lo) / (hi - lo)).clip(0, 1) ** 1.05 * 205 + 22 + rs.normal(0, 3.5, a.shape)
    page = paper(1000, 1400, (246, 244, 239))
    page[250:250 + 806, 140:860] = a[..., None] * np.array([1, .985, .955])
    Image.fromarray(page.clip(0, 255).astype('uint8')).save(os.path.join(OUT, 'lake.jpg'), quality=90)


os.makedirs(OUT, exist_ok=True)
shapes()
lines()
kids()
if len(sys.argv) > 1:
    photo(sys.argv[1])
