"""Рендер на соба од build/<тип>.blend (Cycles, GPU).

  Blender -b build/A.blend --disable-autoexec -P render_room.py -- flat --room bath --yaw 0 --pitch -8 --fov 75 --size 960x600 --spp 64 --out x.png
  Blender -b build/A.blend --disable-autoexec -P render_room.py -- pano --room bath --size 8192 --spp 96 --out A-bath.png
  Blender -b build/B.blend --disable-autoexec -P render_room.py -- doors --small --size 4096 --spp 16 --noise 0.05 --out build/doors      (по една од средината на секоја врата)
  Повеќе насоки одеднаш:  flat --yaw 0,90,180,-90
yaw: 0 = кон прозорецот (горниот ѕид на планот), + = десно.
"""
import argparse
import json
import math
import os
import sys
import time

import bpy

ap = argparse.ArgumentParser()
ap.add_argument('mode', choices=['flat', 'pano', 'doors'])
ap.add_argument('--room', default='living')
ap.add_argument('--yaw', default='0')
ap.add_argument('--pitch', type=float, default=-6)
ap.add_argument('--fov', type=float, default=75)
ap.add_argument('--size', default='960x600')
ap.add_argument('--spp', type=int, default=64)
ap.add_argument('--noise', type=float, default=0.02)
ap.add_argument('--cam', default='')               # x,y во план-координати (исто како во pano-data)
ap.add_argument('--exposure', type=float, default=None)
ap.add_argument('--out', default='preview.png')
ap.add_argument('--light', default='')            # day=3,view=1,warm=0.2,kelvin=5600
ap.add_argument('--texlimit', default='OFF')         # ги намалува сите слики, и погледот надвор: само за проби
ap.add_argument('--small', action='store_true')    # текстури од shrink.py (2K, 8 бита): 4 пати помалку меморија, HDRI останува 8K
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from camera import CAMERA, EYE                      # noqa: E402

sc = bpy.context.scene
name = os.path.splitext(os.path.basename(bpy.data.filepath))[0] + '-' + A.room
cx, cy = [float(v) for v in A.cam.split(',')] if A.cam else CAMERA[name]['spot']

# Што се гледа од секоја соба низ отворените врати (и третата соба, преку ходникот); другото не се рендерира (помалку меморија)
SEES = {'bath': [], 'hall': ['living', 'bedroom', 'bedroom2'], 'bedroom': ['living', 'hall'], 'bedroom2': ['hall', 'living'], 'living': ['bedroom', 'hall', 'bedroom2']}
for ob in sc.objects:
    if A.mode != 'doors' and ob.get('room') and ob['room'] not in [A.room] + SEES[A.room]:
        ob.hide_render = True

prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'METAL'
sc.render.engine = 'CYCLES'
c = sc.cycles
c.device = 'GPU'
c.samples, c.use_adaptive_sampling, c.adaptive_threshold = A.spp, True, A.noise
c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
if hasattr(c, 'denoising_use_gpu'):
    c.denoising_use_gpu = A.mode != 'pano'
c.denoising_input_passes, c.denoising_prefilter = 'RGB_ALBEDO_NORMAL', 'ACCURATE'
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 12, 6, 4, 6, 24
c.caustics_reflective = c.caustics_refractive = False
c.sample_clamp_indirect = 6
c.blur_glossy = 0.5
c.use_light_tree = True
c.texture_limit_render = A.texlimit
here = os.path.dirname(os.path.abspath(__file__))
for im in bpy.data.images if A.small else []:           # кешот од shrink.py место оригиналите
    p = os.path.realpath(bpy.path.abspath(im.filepath)) if im.filepath else ''
    q = p.replace(os.path.join(here, 'assets'), os.path.join(here, 'build', 'tex'))
    if q != p and os.path.exists(q):
        im.filepath = q
sc.render.use_persistent_data = A.mode != 'pano'
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = A.exposure if A.exposure is not None else CAMERA[name].get('exposure', 0)
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_depth = '16' if A.mode == 'pano' else '8'

# Однос меѓу дневната светлина и ламбите: се дотерува тука, без повторно градење на сцената
L = {**{'day': 3.4, 'view': 1.5, 'warm': 0.30, 'fill': 3.0, 'kelvin': 5600, 'tint': 10}, **CAMERA[name].get('light', {})}
for kv in filter(None, A.light.split(',')):
    k, v = kv.split('=')
    L[k] = float(v)
nt = sc.world.node_tree.nodes
for n in nt:                                          # соба со прозорец на друг ѕид: езерото да е и таму
    if n.type == 'MAPPING':
        n.inputs['Rotation'].default_value[2] += math.radians(CAMERA[name].get('sky', 0))
if CAMERA[name].get('west') or (A.mode == 'doors' and name[0] == 'B'):                           # низ собата на левиот ѕид се гледа и нејзиниот прозорец: езерото и таму (±25° околу лево)
    T, mp = sc.world.node_tree, next(n for n in nt if n.type == 'MAPPING')

    def calc(op, a, b=0.0):
        m = T.nodes.new('ShaderNodeMath')
        m.operation = op
        for s, v in zip(m.inputs, (a, b)):
            if isinstance(v, (int, float)):
                s.default_value = v
            else:
                T.links.new(v, s)
        return m.outputs[0]
    sep, rot = T.nodes.new('ShaderNodeSeparateXYZ'), T.nodes.new('ShaderNodeCombineXYZ')
    T.links.new(mp.inputs[0].links[0].from_socket, sep.inputs[0])
    left = calc('GREATER_THAN', calc('MULTIPLY', sep.outputs[0], -1.0), calc('MULTIPLY', calc('ABSOLUTE', sep.outputs[1]), 2.14))
    T.links.new(calc('ADD', mp.inputs['Rotation'].default_value[2], calc('MULTIPLY', left, -math.pi / 2)), rot.inputs[2])
    T.links.new(rot.outputs[0], mp.inputs['Rotation'])
nt['light'].inputs[1].default_value, nt['view'].inputs[1].default_value = L['day'], L['view']
for li in bpy.data.lights:
    if not (li.type == 'AREA' and li.cycles.is_portal):
        li.energy *= L['fill'] if li.name.startswith('win_fill') else L['warm']
sc.view_settings.use_white_balance = True
sc.view_settings.white_balance_temperature = L['kelvin']
sc.view_settings.white_balance_tint = L['tint']

if A.mode == 'doors':                                  # по една панорама од средината на секоја врата: бои за одењето во walk.js
    typ = name.split('-')[0]
    plan = json.load(open(f'{here}/build/plan-{typ}.json'))
    base = {'day': 3.4, 'view': 1.5, 'warm': 0.30, 'fill': 3.0, 'kelvin': 5600, 'tint': 10}
    lamps = [(li, 'fill' if li.name.startswith('win_fill') else 'warm') for li in bpy.data.lights if not (li.type == 'AREA' and li.cycles.is_portal)]
    lamps = [(li, li.energy / L[k], k) for li, k in lamps]
    cam = bpy.data.cameras.new('cam')
    ob = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(ob)
    sc.camera = ob
    cam.clip_start, cam.type = 0.05, 'PANO'
    (cam if hasattr(cam, 'panorama_type') else cam.cycles).panorama_type = 'EQUIRECTANGULAR'
    ob.rotation_euler = (math.radians(90), 0, 0)
    w = int(A.size.split('x')[0])
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, w // 2, 100
    os.makedirs(os.path.abspath(A.out), exist_ok=True)
    for d in plan['doors']:
        p = f"{os.path.abspath(A.out)}/{typ}-{d['a']}-{d['b']}.png"
        if os.path.exists(p):
            continue
        x, y = (d['c'], d['mid']) if d['o'] == 'v' else (d['mid'], d['c'])
        ca, cb = CAMERA[f"{typ}-{d['a']}"], CAMERA[f"{typ}-{d['b']}"]
        M = {k: ({**base, **ca.get('light', {})}[k] + {**base, **cb.get('light', {})}[k]) / 2 for k in base}
        nt['light'].inputs[1].default_value, nt['view'].inputs[1].default_value = M['day'], M['view']
        for li, e, k in lamps:
            li.energy = e * M[k]
        sc.view_settings.exposure = (ca.get('exposure', 0) + cb.get('exposure', 0)) / 2
        sc.view_settings.white_balance_temperature, sc.view_settings.white_balance_tint = M['kelvin'], M['tint']
        root = min((o for o in sc.objects if o.type == 'EMPTY' and o.name.split('.')[0] == 'door'), key=lambda o: math.hypot(o.location.x - x, -o.location.y - y), default=None)
        leaf = [root, *root.children_recursive] if root and 'bath' in (d['a'], d['b']) else []
        for o in leaf:                                  # крилото на бањата се црта одделно, па тука го нема
            o.hide_render = True
        ob.location = (x, -y, EYE)
        sc.render.filepath = p
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'DOOR {p} {time.time() - t:.0f}s', flush=True)
        for o in leaf:
            o.hide_render = False
    sys.exit(0)

cam = bpy.data.cameras.new('cam')
ob = bpy.data.objects.new('cam', cam)
sc.collection.objects.link(ob)
sc.camera = ob
ob.location = (cx, -cy, EYE)
cam.clip_start = 0.05
if A.mode == 'pano':
    w = int(A.size.split('x')[0])
    sc.render.resolution_x, sc.render.resolution_y = w, w // 2
    cam.type = 'PANO'
    holder = cam if hasattr(cam, 'panorama_type') else cam.cycles
    holder.panorama_type = 'EQUIRECTANGULAR'
    yaws = [0.0]
    pitch = 0
else:
    w, h = map(int, A.size.split('x'))
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam.sensor_fit = 'HORIZONTAL'
    cam.angle = math.radians(A.fov)
    yaws = [float(v) for v in A.yaw.split(',')]
    pitch = A.pitch
sc.render.resolution_percentage = 100

last = [0.0]


def progress(stats):                                  # ред на секои 30 секунди, за рендерите во заднина
    if time.time() - last[0] > 30:
        last[0] = time.time()
        print(time.strftime('%H:%M:%S'), stats, flush=True)


bpy.app.handlers.render_stats.append(progress)
base, ext = os.path.splitext(os.path.abspath(A.out))
for y in yaws:
    ob.rotation_euler = (math.radians(90 + pitch), 0, -math.radians(y))
    sc.render.filepath = f'{base}_{y:g}{ext}' if len(yaws) > 1 else base + ext
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(json.dumps({'done': sc.render.filepath, 'seconds': round(time.time() - t, 1)}))
