"""Растојание од камерата до секоја површина во собите на еден стан: за движењето низ вратите во pano.js.

  Blender -b build/A.blend --factory-startup --disable-autoexec -P depth.py      (само процесор, ~20 s)
Прави img/pano/<соба>-depth.png: 512 x 256, иста проекција како панорамата; R*256+G = 65535 * (0.25 m / растојание).
"""
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from camera import CAMERA, EYE  # noqa: E402

W, H, NEAR, FAR = 512, 256, .25, 40.0
typ = os.path.splitext(os.path.basename(bpy.data.filepath))[0]
sc = bpy.context.scene
for ob in sc.objects:                                 # низ стакло се гледа понатаму
    ob.hide_viewport = ob.hide_render or 'glass' in ob.name or ob.type not in ('MESH', 'CURVE')
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
for key, cam in CAMERA.items():
    if not key.startswith(typ + '-'):
        continue
    t = time.time()
    o = Vector((cam['spot'][0], -cam['spot'][1], EYE))
    v = np.zeros((H, W))
    for j in range(H):
        lat = (0.5 - (j + .5) / H) * math.pi
        for i in range(W):
            lon = ((i + .5) / W - .5) * 2 * math.pi
            d = Vector((math.sin(lon) * math.cos(lat), math.cos(lon) * math.cos(lat), math.sin(lat)))
            hit, loc, *_ = sc.ray_cast(dg, o, d, distance=FAR)
            v[j, i] = NEAR / max(NEAR, (loc - o).length if hit else FAR)
    q = np.round(v * 65535).astype(np.uint32)
    px = np.ones((H, W, 4), np.float32)
    px[..., 0], px[..., 1], px[..., 2] = (q >> 8) / 255, (q & 255) / 255, 0
    im = bpy.data.images.new(key, W, H, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(px[::-1].ravel())
    im.filepath_raw, im.file_format = os.path.join(HERE, '..', '..', 'img', 'pano', key + '-depth.png'), 'PNG'
    im.save()
    print('DEPTH', key, round(time.time() - t, 1), 's  m:', np.percentile(NEAR / v, [0, 10, 50, 90, 100]).round(2), flush=True)
