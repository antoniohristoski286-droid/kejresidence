"""Кеј Резиденс: целата зграда на кејот, изградена од истите планови како и становите.

Пуштање:  run.sh tower --az 22 --size 1600x900 --spp 64 --out build/t.png [--pass env|lamps|both]

Координати како во планот (data.js): фасадата кон реката е y = 0, зградата е во y > 0, реката во y < 0.
Становите се во ред B (x 0..12), A (12..22), C (22..29.6). Гледано од реката B е десно.
Камерата кружи околу зградата: az = 0 е право од реката, az > 0 ја открива страната на B.
"""
import argparse
import json
import math
import os
import random
import subprocess
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kej as K  # noqa: E402
from kej import P  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--az', default='22')
ap.add_argument('--size', default='1600x900')
ap.add_argument('--spp', type=int, default=64)
ap.add_argument('--noise', type=float, default=0.03)
ap.add_argument('--out', default='build/tower.png')
ap.add_argument('--pass', dest='what', default='both')        # env = дневна светлина, lamps = само ламби, both = заедно
ap.add_argument('--view', default='AgX')                      # Standard за слоевите на страницата
ap.add_argument('--exposure', type=float, default=0)
ap.add_argument('--sky', type=int, default=1)                 # 0 = проѕирно небо (позадината ја црта страницата)
ap.add_argument('--day', type=float, default=1.0)
ap.add_argument('--lamp', type=float, default=1.0)
ap.add_argument('--device', default='GPU')
ap.add_argument('--tex', default='1024')
ap.add_argument('--hdr', default='bell_park_dawn_4k.hdr')
ap.add_argument('--lamp-size', type=int, default=1600)        # слојот со светла е помал: меки се
ap.add_argument('--sun', default='')                          # елевација,азимут,јачина: сончев ден место самрак (азимут 0 = од реката, + = од страната на C)
ap.add_argument('--yaw0', type=float, default=-6)             # која насока од панорамата е зад зградата
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])

HERE = K.HERE
FLOORS, FH, Z1 = 11, 3.1, 4.2                                 # катови, висина на кат, под на 1. кат
WATER, QUAY = -2.4, -11.0                                     # ниво на реката, раб на кејот (y)
UNITS = {'B': 0.0, 'A': 12.0, 'C': 22.0}
W, DEPTH = 29.6, 11.0
TOP = Z1 + FLOORS * FH
CX, CY = W / 2, 4.0                                           # точка околу која кружи камерата
CAM_D, CAM_Z, HALF_W, OFF_X = 120.0, 9.0, 60.0, 13.0                       # растојание, висина, половина ширина на кадарот кај зградата
rng = random.Random(11)
PLAN = {t: json.loads(subprocess.check_output(['node', os.path.join(HERE, 'export-plan.mjs'), t])) for t in UNITS}

K.reset()
sc = bpy.context.scene


# ---------------------------------------------------------------- геометрија во групи (илјадници кутии, по еден предмет за материјал)
class Batch:
    def __init__(self):
        self.g = {}

    def box(self, mat, x0, y0, z0, x1, y1, z1):
        self.g.setdefault(mat.name, (mat, []))[1].append((x0, y0, z0, x1, y1, z1))

    def flush(self):
        for name, (mat, L) in self.g.items():
            v, f = [], []
            for x0, y0, z0, x1, y1, z1 in L:
                n = len(v)
                v += [P(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
                f += [tuple(n + i for i in q) for q in ((0, 1, 2, 3), (7, 6, 5, 4), (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3))]
            me = bpy.data.meshes.new('b_' + name)
            me.from_pydata(v, [], f)
            me.validate()
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(me)
            bm.free()
            K.box_uv(me)
            K.new_object('b_' + name, me, mat)


B = Batch()
box = B.box

white = K.pbr('plaster', 'plastered_wall', 3.2, color='#e7e2d8', normal=.5, bump=.15)
warm = K.pbr('greige', 'plastered_wall', 2.6, color='#8f867a', normal=.6)
stone = K.pbr('stone', 'granite_tile_03', 2.4, color='#5b5651')
wood = K.pbr('batten', 'oak_veneer_05', 1.6, color='#7a4f30', rot90=True, stretch=2)
dark = K.plain('frame', '#1d1c1b', rough=.42, metal=.3)
metal = K.plain('rail', '#2a2825', rough=.35, metal=.8)
soffit = K.pbr('soffit', 'oak_veneer_05', 2.0, color='#8d6440')
glass = K.glass_pane('win', (.86, .91, .90))
rail_g = K.glass_pane('balustrade', (.93, .96, .95))
inner = K.plain('inner', '#d9d0c2', rough=.9)
floor_m = K.plain('floor_in', '#9a7b58', rough=.5)
sheer = K.plain('curtain', '#efe9df', rough=1.0)
sofa = K.plain('sofa_in', '#6f6a62', rough=.95)
pave = K.pbr('pave', 'concrete_pavement_02', 3.0, color='#8d877e')
wallq = K.pbr('quaywall', 'precast_concrete_wall', 4.0, color='#77726a')
lawn = K.plain('lawn', '#4a4c26', rough=1.0)
_n = lawn.node_tree                                            # трева: крупни и ситни дамки, не рамна боја
_p = next(n for n in _n.nodes if n.type == 'BSDF_PRINCIPLED')
_t, _r = _n.nodes.new('ShaderNodeTexNoise'), _n.nodes.new('ShaderNodeValToRGB')
_g = _n.nodes.new('ShaderNodeNewGeometry')
_t.inputs['Scale'].default_value, _t.inputs['Detail'].default_value = .09, 9
_r.color_ramp.elements[0].position, _r.color_ramp.elements[1].position = .35, .68
_r.color_ramp.elements[0].color, _r.color_ramp.elements[1].color = (*K.srgb('#2c331a')[:3], 1), (*K.srgb('#6a6534')[:3], 1)
_n.links.new(_g.outputs['Position'], _t.inputs['Vector'])
_n.links.new(_t.outputs[0], _r.inputs[0])
_n.links.new(_r.outputs[0], _p.inputs['Base Color'])

# завесите пропуштаат светлина
nt = sheer.node_tree
pr = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
tr.inputs[0].default_value = (.85, .8, .72, 1)
tp = nt.nodes.new('ShaderNodeBsdfTransparent')
m1, m2 = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeMixShader')
m1.inputs[0].default_value, m2.inputs[0].default_value = .55, .3
out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
nt.links.new(pr.outputs[0], m1.inputs[1])
nt.links.new(tr.outputs[0], m1.inputs[2])
nt.links.new(m1.outputs[0], m2.inputs[1])
nt.links.new(tp.outputs[0], m2.inputs[2])
nt.links.new(m2.outputs[0], out.inputs[0])

LAMPS, PLANTS = [], []


def lamp(kind, name, loc, energy, kelvin, size=.1, rot=(0, 0, 0), size_y=None, spread=None):
    li = bpy.data.lights.new(name, kind)
    li.energy = energy
    li.color = K.srgb('#ffffff')[:3]
    li.use_temperature = True
    li.temperature = kelvin
    if kind == 'AREA':
        li.shape, li.size, li.size_y = 'RECTANGLE', size, size_y or size
        if spread:
            li.spread = math.radians(spread)
    else:
        li.shadow_soft_size = size
    ob = bpy.data.objects.new(name, li)
    ob.location, ob.rotation_euler = P(*loc), rot
    ob.visible_camera = False
    K.link(ob)
    LAMPS.append(ob)
    return ob


# ---------------------------------------------------------------- катови
T_OUT = .32                                                    # дебелина на фасадата


def front(x0, x1, z0, z1, mat, d=T_OUT):
    box(mat, x0, 0, z0, x1, d, z1)


def window(x0, x1, z0, z1, divs, seed, side=False):
    """Прозорец во фасадата y = 0 (или во страната x = 0): рамка, поделби, стакло, завеса."""
    r = random.Random(seed)

    def b(m, a0, d0, h0, a1, d1, h1):
        box(m, *((d0, a0, h0, d1, a1, h1) if side else (a0, d0, h0, a1, d1, h1)))
    fr, y = .06, .16
    for a, c in ((x0, x0 + fr), (x1 - fr, x1)):
        b(dark, a, y - .05, z0, c, y + .06, z1)
    b(dark, x0, y - .05, z0, x1, y + .06, z0 + fr)
    b(dark, x0, y - .05, z1 - fr, x1, y + .06, z1)
    for i in range(1, divs):
        a = x0 + (x1 - x0) * i / divs
        b(dark, a - .035, y - .045, z0, a + .035, y + .05, z1)
    b(glass, x0 + fr, y, z0 + fr, x1 - fr, y + .012, z1 - fr)
    # завеса: собрана на едната или на двете страни, понекогаш полунавлечена
    w = x1 - x0
    k = r.choice(((.16, .16), (.3, .0), (.0, .34), (.2, .12), (.5, .0), (.12, .4)))
    for frac, left in ((k[0], True), (k[1], False)):
        n = int(frac * w / .11)
        for i in range(n):                                    # набори
            a = x0 + .05 + i * .11 if left else x1 - .05 - (i + 1) * .11
            d = .42 + .05 * (i % 2) + r.uniform(-.01, .01)
            b(sheer, a, d, z0 - .3 if z0 > Z1 + .3 and (z0 - Z1) % FH > .3 else z0, a + .112, d + .012, z1 + .12)


def battens(x0, x1, z0, z1, y=-.05, step=.13, side=False):
    n = max(1, int((x1 - x0) / step))
    for i in range(n):
        a = x0 + (i + .5) * (x1 - x0) / n
        if side:
            box(wood, y, a - .035, z0, .01, a + .035, z1)
        else:
            box(wood, a - .035, y, z0, a + .035, .01, z1)


SLAB = .34
for f in range(FLOORS):
    z = Z1 + f * FH
    zc = z + FH - SLAB                                         # таван
    # плоча со бела лента што малку излегува
    box(white, -.12, -.12, zc, W + .12, DEPTH + .12, z + FH)
    box(inner, .3, .3, zc - .03, W - .3, DEPTH - .3, zc - .001)
    box(floor_m, .3, .3, z + .001, W - .3, 6.0, z + .03)
    for t, ox in UNITS.items():
        L = PLAN[t]
        wins = []
        for i, w in enumerate(L['windows']):
            if w['o'] == 'h':
                wins.append((ox + w['mid'] - w['half'], ox + w['mid'] + w['half'], bool(w.get('balcony')), w['room']))
        wins.sort()
        # ѕид меѓу прозорците: дрвени летви до прозорците, инаку малтер
        edge = ox
        for x0, x1, balc, room in wins + [(ox + L['w'], None, None, None)]:
            if x0 - edge > .02:
                front(edge, x0, z, zc, warm)
                if x0 - edge > .5:
                    battens(edge + .02, x0 - .02, z, zc)
            if x1 is None:
                break
            zw = z + (.02 if balc else .42)
            if not balc:
                front(x0, x1, z, zw, warm)
                battens(x0, x1, z, zw - .02)
                box(dark, x0 - .02, -.09, zw - .03, x1 + .02, .16, zw)
            window(x0, x1, zw, zc, 3 if balc else 2, f * 31 + ord(t) * 7 + len(room))
            edge = x1
        # внатре: ѕид меѓу становите, заден ѕид, мебел во силуета, светлина
        box(inner, ox + L['w'] - .1, .33, z, ox + L['w'] + .1, 6.1, zc)
        box(inner, ox, L['h'] - .05, z, ox + L['w'], L['h'] + .08, zc)
        for r in L['rooms']:
            if r['y'] > .1 and not (t == 'B' and r['id'] == 'bedroom2'):
                continue
            if r['x'] > .1:
                box(inner, ox + r['x'] - .05, .33, z, ox + r['x'] + .05, r['y'] + r['h'], zc)
            if r['h'] < 5:
                box(inner, ox + r['x'], r['y'] + r['h'] - .05, z, ox + r['x'] + r['w'], r['y'] + r['h'] + .05, zc)
            rx, ry = ox + r['x'] + r['w'] / 2, r['y'] + r['h'] / 2
            rr = random.Random(f * 101 + ord(t) + len(r['id']))
            if r['id'] == 'living':
                sx = rx + rr.uniform(-1, .6)
                box(sofa, sx, 3.0, z + .1, sx + 2.0, 3.8, z + .75)
                e = rr.uniform(70, 170)
            elif r['id'] == 'bath':
                e = 35
            else:
                box(sheer, rx - .8, ry - .6, z + .1, rx + .8, ry + .9, z + .55)
                e = rr.choice((14, 30, 55, 80))
            lamp('AREA', f'l_{f + 1}{t}_{r["id"]}', (rx, ry, zc - .08), e, rr.choice((2800, 3100, 3400, 3700)), size=min(1.6, r['w'] * .5))
        # балкон: тенка плоча, дрвен плафон, стаклена ограда
        b = L['balcony']
        wb = next(w for w in L['windows'] if w.get('balcony'))
        b0, b1, d = ox + wb['mid'] - b['w'] / 2, ox + wb['mid'] + b['w'] / 2, b['d']
        box(white, b0, -d, z - .2, b1, -.12, z)
        box(soffit, b0 + .05, -d + .05, z - .215, b1 - .05, -.12, z - .2)
        box(rail_g, b0 + .3, -d + .04, z + .06, b1 - .3, -d + .055, z + 1.05)
        box(metal, b0 + .25, -d + .02, z + 1.05, b1 - .25, -d + .075, z + 1.09)
        rr = random.Random(f * 13 + ord(t))
        if rr.random() < .75:                                  # саксија и столче на балконот
            px = rr.uniform(b0 + .6, b1 - .9)
            box(stone, px, -d + .25, z, px + .38, -d + .63, z + .42)
            box(metal, b1 - 1.6, -.8, z + .4, b1 - 1.05, -.3, z + .46)
            PLANTS.append((px + .19, -d + .44, rr.uniform(.6, 1.15), z + .4))
        lamp('AREA', f'b_{f + 1}{t}', ((b0 + b1) / 2, -d / 2, z + FH - .24), 9, 2700, size=2.4, size_y=.06)
    # страна на B (x = 0): прозорец на детската соба
    wk = next(w for w in PLAN['B']['windows'] if w['o'] == 'v')
    y0, y1 = wk['mid'] - wk['half'], wk['mid'] + wk['half']
    for a, c in ((0, y0), (y1, DEPTH)):
        box(warm if a == 0 else white, 0, a, z, T_OUT, c, zc)
    box(warm, 0, y0, z, T_OUT, y1, z + .42)
    window(y0, y1, z + .42, zc, 2, f * 17 + 5, side=True)
    battens(y0 - 1.1, y0 - .02, z, zc, side=True)
    battens(y0, y1, z, z + .4, side=True)
    # страна на C и задна фасада
    box(white, W - T_OUT, 0, z, W, DEPTH, zc)
    box(white, 0, DEPTH - T_OUT, z, W, DEPTH, zc)

# бели вертикални рамки по цела висина околу секој ред балкони
for t, ox in UNITS.items():
    b = PLAN[t]['balcony']
    wb = next(w for w in PLAN[t]['windows'] if w.get('balcony'))
    for s in (-1, 1):
        x = ox + wb['mid'] + s * (b['w'] / 2)
        box(white, x - .16, -b['d'] - .1, Z1 - .5, x + .16, .02, TOP + .9)
    box(white, ox + wb['mid'] - b['w'] / 2, -b['d'] - .1, TOP + .5, ox + wb['mid'] + b['w'] / 2, .02, TOP + .9)

# покрив: парапет, повлечена техника со летви, пергола
for x0, y0, x1, y1 in ((-.12, -.12, W + .12, .2), (-.12, DEPTH - .2, W + .12, DEPTH + .12), (-.12, 0, .2, DEPTH), (W - .2, 0, W + .12, DEPTH)):
    box(white, x0, y0, TOP, x1, y1, TOP + .9)
box(warm, 8, 4, TOP, 21, 9.6, TOP + 2.7)
for i in range(100):
    box(wood, 8 + i * .13, 3.94, TOP, 8.07 + i * .13, 4.0, TOP + 2.7)
box(dark, 7.6, 3.5, TOP + 2.7, 21.4, 10, TOP + 2.9)

# приземје: повлечено, стаклено, со столбови и осветлен влез
GY = 1.5
box(stone, .3, GY + .1, 0, 3.4, DEPTH - .4, Z1 - .5)
box(stone, 25.8, GY + .1, 0, W - .3, DEPTH - .4, Z1 - .5)
box(inner, 3.4, 7.2, 0, 25.8, 7.4, Z1 - .5)
box(floor_m, 3.4, GY, 0, 25.8, 7.3, .03)
box(white, -.12, -.12, Z1 - .5, W + .12, DEPTH + .12, Z1)
box(soffit, .1, .1, Z1 - .53, W - .1, GY + .4, Z1 - .5)
for i in range(16):
    x = 3.4 + i * 1.4933
    box(dark, x - .04, GY - .03, 0, x + .04, GY + .08, Z1 - .53)
box(dark, 3.4, GY - .03, 0, 25.8, GY + .08, .1)
box(glass, 3.4, GY + .02, .1, 25.8, GY + .035, Z1 - .53)
for x in (.45, 7.4, 14.8, 22.2, 28.7):
    box(white, x, .1, 0, x + .45, .55, Z1 - .5)
box(wood, 12.4, 5.2, 0, 17.4, 5.4, 2.9)                        # рецепција
for x in (5.5, 9.5, 14.8, 20, 24):
    lamp('AREA', f'lobby_{x}', (x, 4.2, Z1 - .6), 260, 2900, size=1.8)
for i in range(12):
    lamp('AREA', f'sof_{i}', (1.5 + i * 2.4, .7, Z1 - .55), 10, 2700, size=.25)

# ---------------------------------------------------------------- кеј
FAR = 420
box(pave, -160, QUAY, -.12, 190, DEPTH + 8, 0)
box(wallq, -160, QUAY - .5, WATER - 3, 190, QUAY + .01, -.12)
box(stone, -160, QUAY - .62, -.14, 190, QUAY + .1, .06)         # камен раб
box(lawn, -FAR, DEPTH + 8, -.3, FAR, FAR, -.02)
for x0, x1 in ((-34, -3), (33, 66)):                            # зелени површини лево и десно
    box(lawn, x0, -6.5, 0, x1, 8, .09)
    box(stone, x0 - .12, -6.62, 0, x1 + .12, -6.5, .14)
# ограда на кејот
for i in range(-52, 82):
    x = i * 1.8
    box(metal, x - .02, QUAY + .28, 0, x + .02, QUAY + .33, 1.02)
box(metal, -95, QUAY + .26, 1.02, 148, QUAY + .35, 1.06)
for zz in (.25, .5, .76):
    box(metal, -95, QUAY + .295, zz, 148, QUAY + .315, zz + .015)
# ниски светилки по шеталиштето
for i in range(-9, 15):
    x = i * 6.2 + 3
    box(metal, x - .06, QUAY + 1.2, 0, x + .06, QUAY + 1.32, .85)
    lamp('POINT', f'bol_{i}', (x, QUAY + 1.05, .8), 14, 2700, size=.05)
B.flush()

# ---------------------------------------------------------------- река
me = bpy.data.meshes.new('river')
me.from_pydata([P(-FAR, -FAR, WATER), P(FAR, -FAR, WATER), P(FAR, QUAY - .4, WATER), P(-FAR, QUAY - .4, WATER)], [], [(0, 1, 2, 3)])
river = bpy.data.materials.new('river')
river.use_nodes = True
N = river.node_tree
p = N.nodes['Principled BSDF']
p.inputs['Base Color'].default_value = (.012, .022, .022, 1)
p.inputs['Roughness'].default_value = .045
p.inputs['IOR'].default_value = 1.33
geo = N.nodes.new('ShaderNodeNewGeometry')
last = None
for scale, dist, (sx, sy) in ((.16, .10, (1, 2.6)), (.75, .028, (1, 2.2)), (2.6, .008, (1, 1.6))):
    mp = N.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (sx, sy, 1)
    no = N.nodes.new('ShaderNodeTexNoise')
    no.inputs['Scale'].default_value, no.inputs['Detail'].default_value = scale, 3
    bp = N.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = 1, dist
    N.links.new(geo.outputs['Position'], mp.inputs[0])
    N.links.new(mp.outputs[0], no.inputs['Vector'])
    N.links.new(no.outputs[0], bp.inputs['Height'])
    if last:
        N.links.new(last, bp.inputs['Normal'])
    last = bp.outputs[0]
N.links.new(last, p.inputs['Normal'])
K.new_object('river', me, river)

# ---------------------------------------------------------------- дрвја
_col = {}


def instance(aid, x, y, h, rot, z=0.0, pick=None):
    """Дрво како инстанца на колекција: илјадници лисја, една копија во меморија."""
    key = (aid, pick)
    if key not in _col:
        f = os.path.join(K.ASSETS, 'models', aid, aid + '.blend')
        with bpy.data.libraries.load(f, link=False) as (src, dst):
            dst.objects = list(src.objects)
        obs = [o for o in dst.objects if o and o.type == 'MESH']
        if any('LOD0' in o.name for o in obs):
            obs = [o for o in obs if 'LOD0' in o.name]
        roots = sorted({o.name for o in obs if not o.parent or o.parent.type != 'MESH'})
        if pick is not None:
            obs = [o for o in obs if o.name == roots[pick % len(roots)]]
        c = bpy.data.collections.new(f'{aid}_{pick}')
        for o in obs:
            c.objects.link(o)
        tmp = bpy.data.objects.new('tmp', None)
        sc.collection.children.link(c)
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(v) for o in obs for v in o.bound_box]
        lo = Vector([min(q[i] for q in pts) for i in range(3)])
        hi = Vector([max(q[i] for q in pts) for i in range(3)])
        c.instance_offset = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)
        sc.collection.children.unlink(c)
        _col[key] = (c, hi.z - lo.z)
        print('MODEL', aid, pick, len(obs), [round(v, 2) for v in hi - lo], flush=True)
        bpy.data.objects.remove(tmp)
    c, base = _col[key]
    e = bpy.data.objects.new(aid, None)
    e.instance_type, e.instance_collection = 'COLLECTION', c
    e.location, e.rotation_euler, e.scale = P(x, y, z), (0, 0, math.radians(rot)), (h / base,) * 3
    K.link(e)


# пред зградата: ниски, за да се гледаат сите катови; од страните повисоки
for x, y, h in ((-5.5, -3.5, 7.5), (-12, -2.0, 9), (-19.5, -4.2, 8), (-28, -1.5, 9.5), (35.5, -3.2, 7.8), (43, -1.4, 9.2), (51, -4.0, 8.2), (60, -2, 9)):
    instance('tree_small_02', x, y, h, rng.uniform(0, 360), .05)
for i in range(26):
    x = rng.choice((rng.uniform(-33, -4), rng.uniform(34, 65)))
    instance('searsia_lucida', x, rng.uniform(-6, 2), rng.uniform(.9, 1.7), rng.uniform(0, 360), .05, pick=i % 3)
for x in (4.2, 6.2, 8.4, 20.2, 22.6, 24.8):                    # жардиниери пред приземјето
    instance('shrub_01', x, -1.4, rng.uniform(.8, 1.1), rng.uniform(0, 360), 0, pick=0)
for i, (x, y, h, z) in enumerate(PLANTS):
    instance('shrub_01', x, y, h, i * 77, z, pick=0)
# појас дрвја зад зградата: го крие спојот меѓу земјата и вистинските ридови
for i in range(150):
    x = -170 + i * 2.45 + rng.uniform(-1.6, 1.6)
    y = rng.choice((rng.uniform(22, 34), rng.uniform(34, 75)))
    instance(rng.choice(('jacaranda_tree', 'jacaranda_tree', 'tree_small_02')), x, y, rng.uniform(7, 13), rng.uniform(0, 360), -.2)
for i in range(230):                                            # грмушки под дрвјата
    instance('searsia_lucida', -170 + i * 1.6 + rng.uniform(-.7, .7), rng.uniform(19.5, 24), rng.uniform(1.6, 3.4), rng.uniform(0, 360), -.15, pick=i % 3)

# ---------------------------------------------------------------- небо и светлина
w = bpy.data.worlds.new('w')
sc.world = w
w.use_nodes = True
N = w.node_tree
bg = N.nodes['Background']
co = N.nodes.new('ShaderNodeTexCoord')
mp = N.nodes.new('ShaderNodeMapping')
mp.inputs['Rotation'].default_value[2] = math.radians(90 - A.yaw0)
en = N.nodes.new('ShaderNodeTexEnvironment')
en.image = bpy.data.images.load(os.path.join(K.ASSETS, 'hdris', A.hdr))
en.interpolation = 'Cubic'
N.links.new(co.outputs['Generated'], mp.inputs[0])
N.links.new(mp.outputs[0], en.inputs[0])
N.links.new(en.outputs[0], bg.inputs[0])
if A.sun:                                                      # ведро небо горе, вистинскиот пејзаж долу (одрази во стаклата), и сонце
    el, saz, power = map(float, A.sun.split(','))
    sep, up, mix, hue = (N.nodes.new(t) for t in ('ShaderNodeSeparateXYZ', 'ShaderNodeValToRGB', 'ShaderNodeMixRGB', 'ShaderNodeValToRGB'))
    N.links.new(co.outputs['Generated'], sep.inputs[0])
    N.links.new(sep.outputs[2], up.inputs[0])
    N.links.new(sep.outputs[2], hue.inputs[0])
    up.color_ramp.elements[0].position, up.color_ramp.elements[1].position = .06, .2
    hue.color_ramp.elements[0].position, hue.color_ramp.elements[1].position = .05, .8
    hue.color_ramp.elements[0].color, hue.color_ramp.elements[1].color = (.62, .80, 1, 1), (.10, .27, .72, 1)
    N.links.new(up.outputs[0], mix.inputs[0])
    N.links.new(en.outputs[0], mix.inputs[1])
    N.links.new(hue.outputs[0], mix.inputs[2])
    N.links.new(mix.outputs[0], bg.inputs[0])
    sd = bpy.data.lights.new('sun', 'SUN')
    sd.energy, sd.angle, sd.color = power, math.radians(.6), (1, .93, .82)
    so = bpy.data.objects.new('sun', sd)
    K.link(so)
    e, b = math.radians(el), math.radians(saz)
    so.rotation_euler = Vector(P(math.sin(b) * math.cos(e), -math.cos(b) * math.cos(e), math.sin(e))).to_track_quat('Z', 'Y').to_euler()

# ---------------------------------------------------------------- рендер
sc.render.engine = 'CYCLES'
cp = bpy.context.preferences.addons['cycles'].preferences
cp.compute_device_type = 'METAL'
cp.get_devices()
for d in cp.devices:
    d.use = d.type == 'METAL'
sc.cycles.device = A.device
c = sc.cycles
c.samples, c.adaptive_threshold, c.use_denoising, c.denoiser = A.spp, A.noise, True, 'OPENIMAGEDENOISE'
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.transmission_bounces = 10, 4, 5, 32, 6
c.caustics_reflective = c.caustics_refractive = False
c.sample_clamp_indirect = 6
c.use_light_tree = True
c.texture_limit_render = A.tex
sc.render.use_persistent_data = True
sc.render.film_transparent = not A.sky
sc.view_settings.view_transform = A.view
if A.view == 'AgX':
    sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = A.exposure
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGB' if A.sky else 'RGBA'
RW, RH = map(int, A.size.split('x'))
sc.render.resolution_x, sc.render.resolution_y = RW, RH

cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
K.link(co)
sc.camera = co
cam.sensor_fit = 'HORIZONTAL'
cam.angle = 2 * math.atan(HALF_W / CAM_D)
cam.clip_end = 2000
# хоризонтална камера со поместен кадар: вертикалите остануваат вертикални, како кај архитектонска фотографија
half_h = HALF_W * RH / RW
cam.shift_x = OFF_X / (2 * HALF_W)                             # повеќе простор десно, под насловот
cam.shift_y = (17.5 - CAM_Z) / (2 * HALF_W)                    # средина на кадарот на висина 17.5 m

base, ext = os.path.splitext(os.path.abspath(A.out))
azs = [float(v) for v in A.az.split(',')]
lamp_e = {ob.name: ob.data.energy for ob in LAMPS}
for az in azs:
    a = math.radians(az)
    co.location = P(CX - CAM_D * math.sin(a), CY - CAM_D * math.cos(a), CAM_Z)
    co.rotation_euler = (math.pi / 2, 0, math.pi + a)          # гледа кон зградата
    for what in (('env', 'lamps') if A.what == 'split' else (A.what,)):
        bg.inputs[1].default_value = 0 if what == 'lamps' else A.day
        for ob in LAMPS:
            ob.hide_render = what == 'env'
            ob.data.energy = lamp_e[ob.name] * A.lamp
        suffix = (f'_{az:g}' if len(azs) > 1 else '') + (f'_{what}' if A.what == 'split' else '')
        sc.render.filepath = base + suffix + ext
        sc.render.resolution_x, sc.render.resolution_y = (A.lamp_size, round(A.lamp_size * RH / RW)) if what == 'lamps' else (RW, RH)
        if os.path.exists(sc.render.filepath) and len(azs) > 1:   # продолжи каде што застана
            continue
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(json.dumps({'done': sc.render.filepath, 'seconds': round(time.time() - t, 1)}), flush=True)
