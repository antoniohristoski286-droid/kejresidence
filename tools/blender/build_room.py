"""Ја гради сцената за цел стан од планот и ја зачувува како build/<тип>.blend.
Сите соби на станот се во иста сцена: она што се гледа низ врата секогаш е вистинската соседна соба.

Пуштање:  tools/blender/run.sh build A     (планот оди преку export-plan.mjs)
Потоа: render_room.py --room bath (прегледи и конечна панорама).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
from mathutils import Matrix, Vector

import kej as K
import fixtures as X
import furniture as F
from kej import P, asset, box, lathe, pbr, plain, srgb, tube

TYPE = (sys.argv[sys.argv.index('--') + 1:] + ['A'])[0] if '--' in sys.argv else 'A'
CEIL, WT, EXT = 2.7, 0.14, 0.32            # висина, дебелина на внатрешен и надворешен ѕид
DOOR_H, WIN_TOP, SILL = 2.1, 2.4, 0.45

K.reset()
sc = bpy.context.scene
plan = K.load_plan(TYPE)
rooms = {r['id']: r for r in plan['rooms']}
item = lambda room, kind: [f for f in plan['furniture'][room] if f['kind'] == kind]


# ------------------------------------------------------------------ обвивка на станот

def wall_paint(name, color):
    """Боја нанесена со валјак: фин релјеф + многу блага нерамнина на малтерот."""
    if name in K._mats:
        return K._mats[name]
    n = K.Nodes(name)
    pos = n.add('ShaderNodeNewGeometry').outputs['Position']
    a = n.noise(260, 2, .6, vec=pos)
    b = n.noise(1.6, 3, .5, vec=pos)
    bp = n.add('ShaderNodeBump')
    bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = .22, .0007
    n.link(a, bp.inputs['Height'])
    b2 = n.add('ShaderNodeBump')
    b2.inputs['Strength'].default_value, b2.inputs['Distance'].default_value = .25, .006
    n.link(b, b2.inputs['Height'])
    n.link(bp.outputs[0], b2.inputs['Normal'])
    c = srgb(color)
    col = n.mix(n.noise(.9, 4, .6, vec=pos), tuple(v * .965 for v in c), tuple(min(1, v * 1.02) for v in c))
    p = n.principled(**{'Base Color': col, 'Roughness': .72, 'Specular IOR Level': .35})
    n.link(b2.outputs[0], p.inputs['Normal'])
    K._mats[name] = n.mat
    return n.mat


WALL = wall_paint('wall', '#f0ece4')
CEILM = wall_paint('ceiling', '#f6f4f0')
TRIM = F.white_paint()
FRAME = plain('alu_anthracite', '#2c2e30', .42, .0, bump=.12, bump_scale=1100, smudge=.05)


def walls():
    lines = {}
    for s in plan['walls']:
        lines.setdefault((s['o'], round(s['c'], 3)), []).append((s['a'], s['b']))
    opens = [(d, False) for d in plan['doors']] + [(w, True) for w in plan['windows']]
    maxc = {'h': plan['h'], 'v': plan['w']}
    for (o, c), iv in lines.items():
        cuts = [(g, w) for g, w in opens if g['o'] == o and abs(g['c'] - c) < 1e-6]
        a = min([i[0] for i in iv] + [g['mid'] - g['half'] for g, _ in cuts])
        b = max([i[1] for i in iv] + [g['mid'] + g['half'] for g, _ in cuts])
        t0, t1 = c - WT / 2, c + WT / 2
        if c < 1e-6:
            t0 = c + WT / 2 - EXT
        if abs(c - maxc[o]) < 1e-6:
            t1 = c - WT / 2 + EXT
        # спој со попречните ѕидови
        a, b = a - WT / 2 + .001, b + WT / 2 - .001
        w = box('wall', *((a, t0, 0, b, t1, CEIL + .05) if o == 'h' else (t0, a, 0, t1, b, CEIL + .05)), WALL, r=0)
        w.modifiers.clear()
        for g, win in cuts:
            l, r = g['mid'] - g['half'], g['mid'] + g['half']
            z0 = (-.5 if g.get('balcony') else SILL) if win else -.5
            z1 = WIN_TOP if win else DOOR_H
            cut = box('cut', *((l, t0 - 1, z0, r, t1 + 1, z1) if o == 'h' else (t0 - 1, l, z0, t1 + 1, r, z1)), WALL, r=0)
            bo = w.modifiers.new('b', 'BOOLEAN')
            bo.object, bo.operation, bo.solver = cut, 'DIFFERENCE', 'EXACT'
            K.apply_modifiers(w)
            bpy.data.objects.remove(cut)
        bv = w.modifiers.new('bv', 'BEVEL')
        bv.width, bv.segments, bv.limit_method = .003, 2, 'ANGLE'
        w.data.polygons.foreach_set('use_smooth', [True] * len(w.data.polygons))
        w.modifiers.new('wn', 'WEIGHTED_NORMAL').weight = 80


def floors():
    """Даб: секоја штица е посебна, со свој дел од фурнирот, тон и фина фуга."""
    box('subfloor', -.2, -.2, -.2, plan['w'] + .2, plan['h'] + .2, -.0045, plain('subfloor', '#1c130c', .9), r=0)
    mat = pbr('floor_oak', 'oak_veneer_05', 1.0, color='#b89a76', tint_mix=.82, contrast=1.25, rot90=True, stretch=2.4, per_object=False,
              rough_mul=.80, normal=.45, attr='tone', vary=.13)
    q = random.Random(12)
    bm = bmesh.new()
    lay = bm.faces.layers.float.new('tone')
    uvl = bm.loops.layers.uv.new('UVMap')
    pw, g = .19, .0005
    x = -.1
    while x < plan['w'] + .1:
        y = -.1 - q.uniform(0, 1.9)
        while y < plan['h'] + .1:
            ln = 2.2 if q.random() < .75 else q.uniform(1.0, 1.8)
            a, b = max(y, -.1), min(y + ln, plan['h'] + .1)
            if b - a > .02:
                r = bmesh.ops.create_cube(bm, size=1)
                bmesh.ops.scale(bm, vec=(pw - g, b - a - g, .014), verts=r['verts'])
                es = [e for e in {e for v in r['verts'] for e in v.link_edges} if all(v.co.z > 0 for v in e.verts)]
                vs = set(r['verts'])
                bv = bmesh.ops.bevel(bm, geom=es, offset=.0013, segments=1, affect='EDGES')
                vs = {v for v in vs if v.is_valid} | {v for f in bv['faces'] for v in f.verts}
                fs = {f for v in vs for f in v.link_faces}
                ou, ov, tn = q.uniform(0, 9), q.uniform(0, 9), min(1, max(0, q.gauss(.5, .24)))
                for f in fs:
                    f[lay] = tn
                    for lp in f.loops:
                        lp[uvl].uv = (lp.vert.co.x + ou, lp.vert.co.y + ov)
                bmesh.ops.translate(bm, verts=list(vs), vec=P(x + pw / 2, (a + b) / 2, -.007 + q.uniform(-.00012, .00012)))
            y += ln
        x += pw
    me = bpy.data.meshes.new('planks')
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    K.new_object('planks', me, mat)


def ceiling():
    c = box('ceiling', -.2, -.2, CEIL, plan['w'] + .2, plan['h'] + .2, CEIL + .2, CEILM, r=0)
    c.modifiers.clear()


def skirting():
    for r in plan['rooms']:
        if r['scene'] == 'bath':
            continue
        x0, x1, y0, y1 = r['x'] + WT / 2, r['x'] + r['w'] - WT / 2, r['y'] + WT / 2, r['y'] + r['h'] - WT / 2
        for o, c, face, sgn, a, b in (('h', r['y'], y0, 1, x0, x1), ('h', r['y'] + r['h'], y1, -1, x0, x1),
                                      ('v', r['x'], x0, 1, y0, y1), ('v', r['x'] + r['w'], x1, -1, y0, y1)):
            cuts = sorted((g['mid'] - g['half'] - (.066 if not g.get('window') else 0), g['mid'] + g['half'] + (.066 if not g.get('window') else 0))
                          for g in plan['doors'] + [w for w in plan['windows'] if w.get('balcony')]
                          if g['o'] == o and abs(g['c'] - c) < 1e-6 and a < g['mid'] < b)
            cuts += [(f['x'] - .071, f['x'] + f['w'] + .071) for f in plan['furniture'][r['id']] if f['kind'] == 'entrydoor' and o == 'h' and sgn < 0]
            s = a
            for l, h in cuts + [(b, b)]:
                if l > s + .01 and l <= b + 1e-6:
                    f0, f1 = sorted((face, face + sgn * .013))
                    box('skirting', *((s, f0, 0, l, f1, .07) if o == 'h' else (f0, s, 0, f1, l, .07)), TRIM, r=.003, grain='x' if o == 'h' else 'y')
                s = max(s, h)


def door(d, into, hinge, angle, leaf=True):
    """Врата со рамка, лајсни и дабово крило. into: кон која страна се отвора (+1/-1), hinge: на кој крај е шарката."""
    o, c, m, h = d['o'], d['c'], d['mid'], d['half']
    B = lambda a0, t0, z0, a1, t1, z1, mat, **k: box('door_part', *((a0, t0, z0, a1, t1, z1) if o == 'h' else (t0, a0, z0, t1, a1, z1)), mat, **k)
    j, dp = .03, WT / 2 + .012
    B(m - h, c - dp, 0, m - h + j, c + dp, DOOR_H, TRIM)
    B(m + h - j, c - dp, 0, m + h, c + dp, DOOR_H, TRIM)
    B(m - h, c - dp, DOOR_H - j, m + h, c + dp, DOOR_H, TRIM)
    for s in (-1, 1):
        t0, t1 = sorted((c + s * WT / 2, c + s * (WT / 2 + .014)))
        B(m - h - .062, t0, 0, m - h + .006, t1, DOOR_H + .062, TRIM, r=.003)
        B(m + h - .006, t0, 0, m + h + .062, t1, DOOR_H + .062, TRIM, r=.003)
        B(m - h + .006, t0, DOOR_H - .006, m + h - .006, t1, DOOR_H + .062, TRIM, r=.003)
    if not leaf:
        return
    if angle == 0:                                         # затворена врата: летва за допир и праг, без светлина низ процепот
        q0, q1 = sorted((c - into * (dp - .001), c + into * (WT / 2 - .0425)))
        B(m - h + j - .001, q0, .0005, m - h + j + .013, q1, DOOR_H - j + .001, TRIM)
        B(m + h - j - .013, q0, .0005, m + h - j + .001, q1, DOOR_H - j + .001, TRIM)
        B(m - h + j + .012, q0, DOOR_H - j - .014, m + h - j - .012, q1, DOOR_H - j + .001, TRIM)
        B(m - h + j - .0004, c - dp - .006, -.003, m + h - j + .0004, c + dp + .006, .0062, plain('alu', '#8d8c89', .35, .9))
    w, H, t = 2 * h - 2 * j - .006, DOOR_H - j - .01, .04
    parts = [box('leaf', 0, -t / 2, .006, w, t / 2, H, F.oak_fine(), r=.002)]
    for s in (-1, 1):
        q = lathe('rosette', [(0, .008), (.025, .008), (.0265, .006), (.0265, 0)], F.black(), 0, 0, 0, 40)
        q.matrix_world = Matrix.Translation(P(w - .06, s * (t / 2), 1.03)) @ Matrix.Rotation(math.radians(90 * s), 4, 'X')
        parts.append(q)
        q = lathe('rosette', [(0, .008), (.025, .008), (.0265, .006), (.0265, 0)], F.black(), 0, 0, 0, 40)
        q.matrix_world = Matrix.Translation(P(w - .06, s * (t / 2), .95)) @ Matrix.Rotation(math.radians(90 * s), 4, 'X')
        parts.append(q)
        parts.append(tube('lever', [(w - .06, s * (t / 2), 1.03), (w - .06, s * (t / 2 + .045), 1.03), (w - .075, s * (t / 2 + .052), 1.03), (w - .185, s * (t / 2 + .052), 1.03)], .0085, F.black()))
    root = K.link(bpy.data.objects.new('door', None))
    for q in parts:
        q.parent = root
    # основна насока: од шарката кон другиот крај
    hp = m + hinge * (h - j - .003)
    out = WT / 2 - t / 2 if angle < 120 else WT / 2 + .02 + t / 2      # сосема отворена: крилото лежи покрај ѕидот, надвор од лајсната
    root.location = P(hp, c + into * out) if o == 'h' else P(c + into * out, hp)
    base = {('h', 1): 180, ('h', -1): 0, ('v', 1): 90, ('v', -1): -90}[(o, hinge)]      # агол во Blender (X = десно, Y = нагоре)
    to = {'h': (0, -into), 'v': (into, 0)}[o]                                          # насока на отворање во Blender
    tgt = math.degrees(math.atan2(to[1], to[0]))
    turn = (tgt - base + 180) % 360 - 180
    root.rotation_euler = (0, 0, math.radians(base + turn * angle / 90))


def window(w):
    """Алуминиумска рамка: лизгачка балконска врата (2 крила) или прозорец."""
    if w['o'] == 'v':                                      # лев ѕид: истиот прозорец, завртен за 90°
        with X.at(0, 0, 90):
            window({**w, 'o': 'h', 'mid': -w['mid']})
        return
    l, r, z0 = w['mid'] - w['half'], w['mid'] + w['half'], (.0 if w.get('balcony') else SILL)
    y, dp = -.10, .07
    fw = .055
    fr = lambda *a, **k: box('win_frame', *a, FRAME, r=.0025, **k)
    fr(l, y - dp, z0, l + fw, y + dp, WIN_TOP)
    fr(r - fw, y - dp, z0, r, y + dp, WIN_TOP)
    fr(l + fw, y - dp, WIN_TOP - fw, r - fw, y + dp, WIN_TOP)
    fr(l + fw, y - dp, z0, r - fw, y + dp, z0 + (.03 if w.get('balcony') else fw))
    m = (l + r) / 2
    s = .06
    for a, b, yy in ((l + fw - .01, m + s / 2, y + .028), (m - s / 2, r - fw + .01, y - .028)):
        za, zb = z0 + .028, WIN_TOP - fw + .012
        t = .022
        fr(a, yy - t, za, a + s, yy + t, zb)
        fr(b - s, yy - t, za, b, yy + t, zb)
        fr(a + s, yy - t, za, b - s, yy + t, za + s + .015)
        fr(a + s, yy - t, zb - s, b - s, yy + t, zb)
        for g in (-.008, .008):
            me = bpy.data.meshes.new('pane')
            me.from_pydata([P(a + s - .005, yy + g, za + s), P(b - s + .005, yy + g, za + s), P(b - s + .005, yy + g, zb - s + .005), P(a + s - .005, yy + g, zb - s + .005)], [], [(0, 1, 2, 3)])
            K.new_object('pane', me, K.glass_pane())
        box('gasket', a + s - .001, yy - .012, za + s, a + s + .004, yy + .012, zb - s, plain('rubber', '#0b0b0b', .7), r=0)
        box('gasket', b - s - .004, yy - .012, za + s, b - s + .001, yy + .012, zb - s, plain('rubber', '#0b0b0b', .7), r=0)
    # рачка на внатрешното крило
    hx = m + s / 2 - .03
    box('win_handle', hx - .011, y + .05, z0 + .98, hx + .011, y + .06, z0 + 1.14, F.black(), r=.004)
    tube('win_handle', [(hx, y + .055, z0 + 1.06), (hx, y + .095, z0 + 1.06), (hx, y + .10, z0 + 1.04), (hx, y + .10, z0 + .93)], .0085, F.black())
    # внатрешен праг / штица
    if w.get('balcony'):
        box('threshold', l, y + dp, -.004, r, WT / 2 + .002, .006, FRAME, r=.002)
    else:
        box('sill', l - .03, y + dp, SILL - .002, r + .03, WT / 2 + .05, SILL + .022, TRIM, r=.004)
    K.area('portal', m, y - .16, (z0 + WIN_TOP) / 2, r - l, WIN_TOP - z0, 1, rot=(math.radians(-90), 0, 0), portal=True)
    # мека светлина од небото: надополнување како кај фотографија на ентериер (не се гледа директно)
    fl = K.area('win_fill', m, y + .13, (z0 + WIN_TOP) / 2, r - l - .15, WIN_TOP - z0 - .15, 55 * (r - l) * (WIN_TOP - z0) / 7, 6200, rot=(math.radians(-90), 0, 0))
    fl.visible_glossy = False


def balcony():
    b = plan['balcony']
    r = rooms[b['room']]
    m = r['x'] + r['w'] / 2
    x0, x1, y1 = m - b['w'] / 2, m + b['w'] / 2, WT / 2 - EXT
    y0 = y1 - b['d']
    til = pbr('balcony_tile', 'granite_tile_03', 1.8, color='#8f8a82', contrast=.7, per_object=False, normal=.8)
    box('balcony', x0, y0, -.22, x1, y1, -.03, til, r=.004)
    alu = FRAME
    g = K.glass_pane()
    n = 4
    for i in range(n + 1):
        x = x0 + .04 + (x1 - x0 - .08) * i / n
        box('post', x - .02, y0 + .04, -.03, x + .02, y0 + .065, 1.02, alu, r=.003)
    box('rail', x0, y0 + .025, 1.02, x1, y0 + .08, 1.045, alu, r=.004)
    box('rail_b', x0 + .04, y0 + .042, .05, x1 - .04, y0 + .063, .08, alu, r=.003)
    for q in (.049, .057):
        me = bpy.data.meshes.new('rail_glass')
        me.from_pydata([P(x0 + .05, y0 + q, .08), P(x1 - .05, y0 + q, .08), P(x1 - .05, y0 + q, 1.02), P(x0 + .05, y0 + q, 1.02)], [], [(0, 1, 2, 3)])
        K.new_object('rail_glass', me, g)
    for x in (x0 + .03, x1 - .03):
        box('rail_s', x - .02, y0 + .06, 1.021, x + .02, y1, 1.044, alu, r=.004)
        for q in (-.004, .004):
            me = bpy.data.meshes.new('rail_glass')
            me.from_pydata([P(x + q, y0 + .08, .08), P(x + q, y1 - .03, .08), P(x + q, y1 - .03, 1.02), P(x + q, y0 + .08, 1.02)], [], [(0, 1, 2, 3)])
            K.new_object('rail_glass', me, g)


def world():
    """Дневна светлина и поглед кон езеро и ридови (radkow_lake, CC0). Погледот е малку потемен од
    светлината што влегува: фотографите на ентериер ја мешаат експозицијата на ист начин."""
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    t = w.node_tree
    t.nodes.clear()
    N = t.nodes.new
    co, mp, env = N('ShaderNodeTexCoord'), N('ShaderNodeMapping'), N('ShaderNodeTexEnvironment')
    env.image = K.load_img(os.path.join(K.ASSETS, 'hdris', 'radkow_lake.hdr'))
    # yaw 76° од HDR сликата да биде право низ прозорецот (Blender +Y)
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(-(90 + 76)))
    t.links.new(co.outputs['Generated'], mp.inputs[0])
    t.links.new(mp.outputs[0], env.inputs[0])
    lit, see = N('ShaderNodeBackground'), N('ShaderNodeBackground')
    t.links.new(env.outputs[0], lit.inputs[0])
    t.links.new(env.outputs[0], see.inputs[0])
    lit.inputs[1].default_value, see.inputs[1].default_value = 1.0, .30
    lit.name, see.name = 'light', 'view'
    lp, mx, out = N('ShaderNodeLightPath'), N('ShaderNodeMixShader'), N('ShaderNodeOutputWorld')
    t.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0])
    t.links.new(lit.outputs[0], mx.inputs[1])
    t.links.new(see.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], out.inputs[0])
    w.cycles.sampling_method = 'MANUAL'
    w.cycles.sample_map_resolution = 4096


def plate(xw, yc, zc, side, axis='v', kind='switch'):
    """Прекинувач / приклучок."""
    m = plain('plate', '#f1efea', .3)
    B = lambda a0, d0, z0, a1, d1, z1, mat, **k: box('plate', *((xw + side * d0, a0, z0, xw + side * d1, a1, z1) if axis == 'v' else (a0, xw + side * d0, z0, a1, xw + side * d1, z1)), mat, **k)
    B(yc - .0405, 0, zc - .0405, yc + .0405, .008, zc + .0405, m, r=.0025, seg=3)
    if kind == 'switch':
        B(yc - .0275, .006, zc - .0275, yc + .0275, .0105, zc + .0275, m, r=.0012)
    else:
        dk = plain('socket_in', '#d8d5ce', .35)
        o = lathe('socket', [(.0205, .0085), (.0195, .0012), (0, .001)], dk, 0, 0, 0, 40)
        rot = Matrix.Rotation(math.radians(90 * side), 4, 'Y') if axis == 'v' else Matrix.Rotation(math.radians(90 * side), 4, 'X')
        o.matrix_world = Matrix.Translation(P(xw + side * .0002, yc, zc) if axis == 'v' else P(yc, xw + side * .0002, zc)) @ rot


# ------------------------------------------------------------------ заедничко

def ceiling_details(spots, detector):
    """Вградени рефлектори и детектор за чад на таванот."""
    white = plain('ceiling_plastic', '#f1efeb', .45)
    for x, y in spots:
        lathe('spot_ring', [(.030, -.004), (.040, -.006), (.044, -.003), (.045, .001)], white, x, y, CEIL)
        lathe('spot_lens', [(0, -.0005), (.031, -.0005)], K.emitter('spot_lens', 3500, 2.2), x, y, CEIL, steps=32)
    x, y = detector
    lathe('smoke_detector', [(0, -.034), (.022, -.034), (.026, -.030), (.044, -.027), (.050, -.018), (.052, .001)], white, x, y, CEIL)


def faces(r):
    """Лицата на ѕидовите на соба: лево, десно, горе, долу (план-координати)."""
    return r['x'] + WT / 2, r['x'] + r['w'] - WT / 2, r['y'] + WT / 2, r['y'] + r['h'] - WT / 2


def switches(room):
    """Прекинувач покрај секоја врата, на страната каде што има слободен ѕид."""
    r = rooms[room]
    solid = [f for f in plan['furniture'][room] if f['h'] > 1.0]
    for d in plan['doors']:
        if room not in (d['a'], d['b']):
            continue
        v = d['o'] == 'v'
        lo, hi = (r['y'], r['y'] + r['h']) if v else (r['x'], r['x'] + r['w'])
        side = 1 if (r['x'] if v else r['y']) > d['c'] - .01 else -1
        for e in (d['mid'] - d['half'] - .17, d['mid'] + d['half'] + .17):
            px, py = (d['c'] + side * .2, e) if v else (e, d['c'] + side * .2)
            if lo + .13 < e < hi - .13 and not any(f['x'] - .06 < px < f['x'] + f['w'] + .06 and f['y'] - .06 < py < f['y'] + f['d'] + .06 for f in solid):
                plate(d['c'] + side * WT / 2, e, 1.1, side, axis=d['o'])
                break


def sheers(room, lmin=-9.0, seed=5):
    """Проѕирни завеси на шина, од двете страни на прозорецот. lmin = до каде смее левата (покрај ноќно шкафче)."""
    w = next(w for w in plan['windows'] if w['room'] == room and w['o'] == 'h')
    l, r = w['mid'] - w['half'], w['mid'] + w['half']
    L0, _, y0, _ = faces(rooms[room])
    _, R1, _, _ = faces(rooms[room])
    cy = y0 + .085
    a, b = max(l - .34, L0 + .03, lmin), min(r + .34, R1 - .03)
    box('curtain_rail', a - .02, cy - .012, CEIL - .014, b + .02, cy + .012, CEIL + .001, TRIM, r=.002)
    big = w['half'] > 1.35
    F.curtain(a, max(a + .42, l + (.42 if big else .16)), cy, .012, CEIL - .014, F.sheer(), 9 if big else 6, seed)
    F.curtain(min(b - .42, r - (.50 if big else .16)), b, cy, .012, CEIL - .014, F.sheer(), 10 if big else 6, seed + 1)


def art(name):
    return os.path.join(K.HERE, 'art', name)


# ------------------------------------------------------------------ спални

def bedroom():
    r = rooms['bedroom']
    L0, R1, T, B = faces(r)
    one = lambda k: item('bedroom', k)[0]
    hb, fr = one('headboard'), one('bedframe')
    w, ln, yc = hb['d'], fr['x'] + fr['w'] - hb['x'], hb['y'] + hb['d'] / 2
    with X.at(hb['x'] - .01, yc, 90):
        X.bed(w, ln)
    for i, n in enumerate(item('bedroom', 'nightstand')):
        X.nightstand(n, lamp=True, rot=90, book=i == 1)
    rg = one('rug')
    F.rug(rg['x'], rg['y'], rg['w'], rg['d'])
    wd = one('wardrobe')
    if wd['w'] > wd['d']:                                  # тип А: по долниот ѕид
        with X.at(*X.against(wd, 'up')):
            X.wardrobe(wd['w'], wd['d'], 4)
        K.retone(asset('potted_plant_02', R1 - .30, T + .42, 0, rot=70, scale=.95), .95, (1, 1, 1), .78)
        sheers('bedroom', lmin=r['x'] + .62, seed=41)
    else:                                                  # тип Б: по десниот ѕид, со огледало
        with X.at(*X.against(wd, 'left')):
            X.wardrobe(wd['d'], wd['w'], 4, mirror=1)
        sheers('bedroom', seed=43)
    F.frame(L0, yc, 1.68, .5, .7, art('lines.jpg'), side=1)
    if wd['w'] < wd['d']:
        for x, a in ((.95, 'shapes.jpg'), (1.60, 'lake.jpg')):
            with X.at(L0 + x, B, -90):
                F.frame(0, 0, 1.55, .5, .7, art(a), side=-1)
    X.ceiling_lamp(r['x'] + r['w'] / 2, r['y'] + r['h'] / 2, CEIL, 20, 3300)
    switches('bedroom')


def kids():
    r = rooms['bedroom2']
    L0, R1, T, B = faces(r)
    for i, hb in enumerate(item('bedroom2', 'headboard')):
        fr = item('bedroom2', 'bedframe')[i]
        with X.at(hb['x'] - .01, hb['y'] + hb['d'] / 2, 90):
            X.bed(hb['d'], fr['x'] + fr['w'] - hb['x'], duvet=('#c3cdd0', '#e3cdb4')[i], throw=('#5f7a86', '#b9785c')[i], head=.82, seed=131 + 10 * i)
    n = item('bedroom2', 'nightstand')[0]
    X.nightstand(n, lamp=True, rot=90, book=False)
    rg = item('bedroom2', 'rug')[0]
    F.rug(rg['x'], rg['y'], rg['w'], rg['d'])
    f = item('bedroom2', 'shelf')[0]
    with X.at(f['x'] + f['w'] / 2, T, 180):
        X.kids_shelf(f['w'], f['d'])
    f = item('bedroom2', 'dresser')[0]
    with X.at(*X.against(f, 'up')):
        X.dresser(f['w'], f['d'])
        X.toy_blocks(.2, -.22, .8, 6)
    F.book(f['x'] + .25, f['y'] + .24, .8, .22, .28, .02, '#b5654a', 8)
    F.book(f['x'] + .255, f['y'] + .235, .82, .2, .25, .014, '#d8a657', -6)
    with X.at(f['x'] + f['w'] / 2, B, -90):
        F.frame(0, 0, 1.5, .5, .5, art('kids.jpg'), side=-1)
    # ролетна од лен на прозорецот
    w = next(w for w in plan['windows'] if w['room'] == 'bedroom2')
    with X.at(0, 0, 90):
        m, h = -w['mid'], w['half']
        lin = F.linen('blind', '#e8e0d0')
        box('blind', m - h - .04, WT / 2 + .030, 1.98, m + h + .04, WT / 2 + .032, 2.50, lin, r=0)
        box('blind_c', m - h - .05, WT / 2 + .001, 2.501, m + h + .05, WT / 2 + .06, 2.56, TRIM, r=.004)
        box('blind_b', m - h - .04, WT / 2 + .026, 1.962, m + h + .04, WT / 2 + .036, 1.9795, F.oak(), r=.002, grain='x')
    X.ceiling_lamp(r['x'] + r['w'] / 2, r['y'] + r['h'] / 2, CEIL, 20, 3300)
    switches('bedroom2')


# ------------------------------------------------------------------ ходник

def hall():
    r = rooms['hall']
    L0, R1, T, B = faces(r)
    e = item('hall', 'entrydoor')[0]
    with X.at(e['x'] + e['w'] / 2, B, 0):
        X.entry_door()
    s = item('hall', 'shoecabinet')[0]
    left = s['x'] < r['x'] + r['w'] / 2
    with X.at(L0 if left else R1, s['y'] + s['d'] / 2, -90 if left else 90):
        X.shoe_cabinet(s['d'], s['w'], seed='ABC'.index(TYPE))
    for wd in item('hall', 'wardrobe'):
        with X.at(*X.against(wd, 'left')):
            X.wardrobe(wd['d'], wd['w'], 4, mirror=1)
    if TYPE == 'A':
        with X.at(L0, r['y'] + 2.0, -90):
            X.coat_rack(.46)
    elif TYPE == 'B':
        with X.at(R1, r['y'] + 3.1, 90):
            X.coat_rack(.8, 1)
        F.frame(R1, r['y'] + .72, 1.55, .5, .7, art('shapes.jpg'))
    # отирач пред влезната врата
    K.soft_box('mat', e['x'] + .08, B - .56, .0005, e['x'] + e['w'] - .08, B - .10, .013,
               F.linen('mat_linen', '#6f675b', .5), r=.005, res=.03, puff=0)
    X.ceiling_lamp(r['x'] + r['w'] / 2, r['y'] + r['h'] / 2, CEIL, 110, 4000)
    if r['h'] > 3:
        X.spotlight(r['x'] + r['w'] / 2, r['y'] + .75, CEIL, 22, 4000)
        X.spotlight(r['x'] + r['w'] / 2, r['y'] + 3.3, CEIL, 22, 4000)
    switches('hall')


# ------------------------------------------------------------------ бања

def bath():
    r = rooms['bath']
    L0, R1, T, B = faces(r)
    w, h = R1 - L0, B - T
    st = X.stone_tile('wall_stone', '#cdc6b9', '#dbd5c9')
    fl = X.stone_tile('floor_stone', '#a49c8f', '#b4ac9f', .30)
    ht = X.hand_tile()
    tr = item('bath', 'showertray')[0]
    t = tr['w']
    d = next(d for d in plan['doors'] if 'bath' in (d['a'], d['b']))
    jam = d['half'] + .063
    # под: плочките лежат како ѕид свртен нагоре
    before = {o.as_pointer() for o in bpy.data.objects}
    X.tiles(0, w + .06, 0, h + .06, .6, .6, fl, seed=3, thick=.008, proud=.004, grout='#8f877a')
    m = Matrix.Translation(P(L0 - .03, T - .03, 0)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    for o in bpy.data.objects:
        if o.as_pointer() not in before:
            o.matrix_basis = m @ o.matrix_basis
    # ѕидови: локално x расте надесно кога гледаш кон ѕидот од собата
    for deg, ox, oy, ln, sh in ((0, L0, B, w, None), (180, R1, T, w, (w - t, w)), (90, R1, B, h, None), (-90, L0, T, h, (0, t))):
        holes = []
        if deg == 0 and d['o'] == 'h':
            holes = [(d['mid'] - jam - L0, d['mid'] + jam - L0, 0, DOOR_H + .063)]
        if deg == 90 and d['o'] == 'v':
            holes = [(B - d['mid'] - jam, B - d['mid'] + jam, 0, DOOR_H + .063)]
        with X.at(ox, oy, deg):
            a, b = 0, ln
            if sh:
                X.tiles(sh[0], sh[1], .004, CEIL, .065, .2, ht, seed=deg + 7, wobble=.0045, grout='#cfc8bb')
                a, b = (0, sh[0]) if sh[0] > 0 else (sh[1], ln)
            X.tiles(a + .0005, b - .0005, .004, CEIL, .6, 1.2, st, holes, seed=deg + 11)
    o = .0105                                              # лице на плочките
    X.shower_tray(L0 + o, T + o, L0 + t, T + t)
    with X.at(L0 + o, T + t / 2, -90):
        X.shower_set()
    with X.at(L0 + t / 2 + .05, T + o, 180):
        X.shower_shelf()
    g = item('bath', 'showerglass')[0]
    if g['w'] > g['d']:
        with X.at(L0 + o, g['y'] + g['d'] / 2, 0):
            X.glass_screen(t - o)
    else:
        with X.at(g['x'] + g['w'] / 2, T + o, -90):
            X.glass_screen(t - o)
    c = item('bath', 'toilet')[0]
    with X.at(c['x'] + c['w'] / 2, T + o, 0):
        X.toilet()
    narrow = w < 1.8
    with X.at(R1 - o, T + .36 if not narrow else T + 1.34, 90):
        X.paper_roll()
    v = item('bath', 'vanity')[0]
    with X.at(*X.against(v, 'left' if narrow else 'right', o)):
        X.vanity(v['d'], v['w'])
    if TYPE == 'A':
        f = item('bath', 'washer')[0]
        with X.at(f['x'] + f['w'] / 2, B - o, 0):
            X.washer()
        asset('wicker_basket_01', f['x'] + f['w'] / 2 + .02, f['y'] + .33, .892, rot=5, scale=.8)
        with X.at(L0 + .93, B - o, 0):
            X.towel_rail()
    elif TYPE == 'C':
        with X.at(R1 - o, T + 1.45, 90):
            X.towel_rail(towel='#b9a78c')
    else:
        with X.at(L0 + o, T + 1.42, -90):
            X.towel_rail(.4)
    xs = (L0 + w * .30, L0 + w * .74)
    for x in xs:
        for y in (T + h * .24, T + h * .72):
            X.spotlight(x, y, CEIL, 30, 4000)
    # вентилатор
    vx, vy = L0 + w * .52, T + h * .48
    box('fan', vx - .08, vy - .08, CEIL - .012, vx + .08, vy + .08, CEIL + .001, plain('ceiling_plastic', '#f1efeb', .45), r=.004)
    for i in range(6):
        box('fan_s', vx - .06, vy - .055 + i * .02, CEIL - .0135, vx + .06, vy - .047 + i * .02, CEIL - .0115, plain('gap', '#14100c', .9), r=0)


# ------------------------------------------------------------------ дневна + кујна (сите типови)

def living():
    R = rooms['living']
    X0, Y = R['x'], R['y']
    wallL, wallR, _, wallB = faces(R)
    one = lambda k: item('living', k)[0]
    has = lambda k: bool(item('living', k))
    kx, ky0 = one('kitchen')['x'], one('kitchen')['y']
    spots = [(kx + v, ky0 - .65) for v in (.27, 1.77, 3.27)]
    ceiling_details([], (X0 + 1.0, Y + 3.0))

    t = one('rug')
    F.rug(t['x'], t['y'], t['w'], t['d'])
    s = one('sofa')
    F.sofa(s['x'], s['y'], s['w'], s['d'])
    arm = [o for o in bpy.data.objects if o.name.startswith(('sofa_arm', 'sofa_base', 'seat'))]
    F.blanket(s['x'] + .42, s['y'] + s['d'] - .27, .72, arm,
              pbr('throw_wool', 'curly_teddy_natural', .30, color='#b9a78c', contrast=1.5, normal=.8, sheen=.4))

    c = one('coffee')
    ct = asset('modern_coffee_table_01', c['x'] + c['w'] / 2, c['y'] + c['d'] / 2, .012, rot=91)
    K.retone(ct, 1.05, (1, 1, .9), .72)                # портокаловиот даб → ист тон како паркетот
    cz = .012 + .39
    cx, cy = c['x'] + c['w'] / 2, c['y'] + c['d'] / 2
    h = F.book(cx - .02, cy - .32, cz, .24, .31, .024, '#d8d0c2', 96)
    h += F.book(cx - .015, cy - .31, cz + h, .21, .28, .019, '#7d8570', 84)
    F.mug(cx - .1, cy + .12, cz, plain('stoneware', '#d9cfbf', .42, bump=.2, bump_scale=300))
    asset('potted_plant_04', cx + .1, cy + .38, cz, rot=20, scale=.72)

    u = one('tvunit')
    sx = u['d'] / 2.44
    K.retone(asset('modern_wooden_cabinet', u['x'] + u['w'] / 2, u['y'] + u['d'] / 2, 0, rot=-90, scale=sx), 2.5, (1, .95, .84), .62)
    uz = .68 * sx
    F.tv(u['x'] - (.01 if not has('slats') else .008), u['y'] + u['d'] / 2, 1.18)
    box('soundbar', u['x'] + .13, u['y'] + u['d'] / 2 - .42, uz, u['x'] + .21, u['y'] + u['d'] / 2 + .42, uz + .058, plain('soundbar', '#1d1d1e', .8, bump=.5, bump_scale=1500), r=.012, seg=4)
    asset('ceramic_vase_02', u['x'] + .2, u['y'] + .19, uz, rot=10, scale=.62)
    F.branches(u['x'] + .2, u['y'] + .19, uz + .17, n=7, seed=9, height=.42)
    bz = uz
    for i, (w, d, hh, col, rr) in enumerate(((.23, .29, .031, '#5b6470', 3), (.21, .27, .024, '#c8b79c', -4), (.18, .25, .02, '#ece7dd', 2))):
        bz += F.book(u['x'] + .19, u['y'] + u['d'] - .2, bz, w, d, hh, col, rr)

    for a in item('living', 'armback'):                    # грбот е горниот раб на фотелјата (0.75 × 0.8)
        asset('modern_arm_chair_01', a['x'] + a['w'] / 2, a['y'] + .4, 0, rot=ARM_ROT, scale=.86)

    tb = one('table')
    F.dining_table(tb['x'], tb['y'], tb['w'], tb['d'])
    fab = F.linen('chair_linen', '#d3c8b6')
    turns = iter((4, -7, -3, 9))
    for i, f in enumerate(item('living', 'chair') + item('living', 'chair2') + item('living', 'chair3')):
        F.chair(f['x'] + f['w'] / 2, f['y'] + f['d'] / 2, {'chair': 180, 'chair2': 0, 'chair3': -90}[f['kind']] + next(turns), fab, seed=50 + i)
    tx, ty, tz = tb['x'] + tb['w'] / 2, tb['y'] + tb['d'] / 2, .74
    asset('ceramic_vase_01', tx + .08, ty - .03, tz, rot=50, scale=.62)
    F.branches(tx + .08, ty - .03, tz + .2, n=8, seed=5, height=.42)
    asset('wooden_bowl_01', tx - .32, ty + .06, tz, rot=25, scale=.62)
    for k, (dx, dy, rr) in enumerate(((-.36, .05, 0), (-.27, .08, 120), (-.32, 0.0, 200))):
        asset('lemon', tx + dx, ty + dy, tz + .045 + .004 * k, rot=rr)
    # висечка ламба над масата
    pl = asset('modern_ceiling_lamp_01', tx, ty, CEIL - .952, scale=1.0)
    K.bulb('pendant', tx, ty, CEIL - .952 + .2, 7, 2700, .08)

    k, tl = one('kitchen'), one('tallunits')
    info = F.kitchen(k['x'], k['y'], tl['x'] + tl['w'], k['y'] + k['d'], tl['x'], CEIL)
    ky, z = k['y'], .9
    b = asset('wooden_cutting_board', k['x'] + .42, wallB - .055, z, rot=0, scale=.95)
    b.rotation_euler = (math.radians(80), 0, math.radians(3))
    b.location.z = z + .15
    asset('potted_plant_04', k['x'] + .1, wallB - .16, z, rot=130, scale=.85)
    # садови со прибор, шише масло, сапун
    cer = plain('ceramic', '#e7e0d4', .35, bump=.1, bump_scale=200)
    ux, uy = info['ox'] - .17, wallB - .13
    lathe('jar', [(0, 0), (.05, 0), (.054, .006), (.054, .14), (.052, .143), (.049, .14), (.049, .01), (0, .008)], cer, ux, uy, z)
    q = random.Random(2)
    for i in range(5):
        an = q.uniform(0, 6.28)
        top = (ux + .045 * math.cos(an), uy + .03 * math.sin(an), z + q.uniform(.25, .31))
        tube('utensil', [(ux - .02 * math.cos(an), uy - .02 * math.sin(an), z + .015), top], .0048, F.oak())
        sp = lathe('spoon', [(0, -.035), (.014, -.025), (.021, 0), (.016, .028), (0, .038)], F.oak(), *top, 24)
        sp.scale = (1, .35, 1)
        sp.rotation_euler = (0, .12, an)
    gl = plain('oil_glass', '#5b6a2a', .05, coat=.5)
    lathe('oil', [(0, 0), (.031, 0), (.033, .004), (.033, .17), (.026, .2), (.012, .225), (.012, .27), (.014, .272), (.014, .285), (0, .285)], gl, ux - .13, uy + .02, z)
    lathe('soap', [(0, 0), (.032, 0), (.034, .004), (.034, .11), (.03, .122), (.011, .127), (.011, .145), (.005, .147), (.005, .168), (0, .168)], plain('amber', '#4a2a12', .08, coat=.4), info['sx'] + .31, wallB - .12, z)
    tube('soap_p', [(info['sx'] + .31, wallB - .12, z + .165), (info['sx'] + .31, wallB - .155, z + .165)], .0042, F.black())
    # крпа на рачката од рерната
    towel = F.curtain(info['ox'] + .33, info['ox'] + .5, ky - .062, .36, .70, F.linen('towel', '#ddd6c8'), 2, 77, depth=.007)
    towel.modifiers.new('t', 'SOLIDIFY').thickness = .003

    for fl in item('living', 'floorlamp'):
        F.floor_lamp(fl['x'] + fl['w'] / 2, fl['y'] + fl['d'] / 2)
    for p in item('living', 'plant'):
        K.retone(asset('potted_plant_02', p['x'] + p['w'] / 2 + .05, p['y'] + p['d'] / 2 + .05, 0, rot=200, scale=1.12), .95, (1, 1, 1), .78)
    sheers('living')

    if has('slats'):                                       # студио: дабови летви од под до таван, ТВ на нив, кревет зад нив
        f = one('slats')
        n = 15
        for i in range(n):
            y = f['y'] + (f['d'] - .032) * i / (n - 1)
            box('slat', f['x'], y, .02, f['x'] + f['w'], y + .032, CEIL - .02, F.oak_fine(), r=.003)
        for z0, z1 in ((.0005, .0198), (CEIL - .0198, CEIL - .0005)):
            box('slat_rail', f['x'] - .004, f['y'] - .01, z0, f['x'] + f['w'] + .004, f['y'] + f['d'] + .01, z1, F.oak(), r=.002, grain='y')
        hb, fr = one('headboard'), one('bedframe')
        with X.at(hb['x'] - .01, hb['y'] + hb['d'] / 2, 90):
            X.bed(hb['d'], fr['x'] + fr['w'] - hb['x'])
        X.nightstand(one('nightstand'), rot=90)
        F.frame(wallL, hb['y'] + hb['d'] / 2, 1.68, .5, .7, art('lines.jpg'), side=1)

    # слики над софата (или над масата, кога софата е среде соба), прекинувачи, приклучоци
    ym = s['y'] + s['d'] / 2 if s['x'] + s['w'] > wallR - .2 else tb['y'] + tb['d'] / 2
    F.frame(wallR, ym - .33, 1.52, .5, .7, art('shapes.jpg'))
    F.frame(wallR, ym + .27, 1.52, .5, .7, art('lake.jpg'))
    switches('living')
    if not has('slats'):
        plate(wallL, u['y'] + u['d'] - .08, .62, 1, kind='socket')
    plate(wallR, s['y'] + s['d'] + .22, .3, -1, kind='socket')
    plate(wallR, s['y'] - .3, .3, -1, kind='socket')
    for xx in (k['x'] + .75, k['x'] + .832):
        plate(wallB - .011, xx, 1.13, -1, axis='h', kind='socket')

    # вградени LED светилки во плафонот над кујната
    for px, py in spots:
        X.spotlight(px, py, CEIL, 6, 3000)


ARM_ROT = -5

walls()
floors()
ceiling()
skirting()
for d in plan['doors']:
    ids = {d['a'], d['b']}
    kid = ids & {'bedroom', 'bedroom2'}
    if 'bath' in ids:
        door(d, -1, 1, 0)                                  # бањата е затворена
    elif not kid:
        door(d, -1, 1, 0, leaf=False)                      # дневна–ходник: отворен премин со рамка
    elif 'living' in ids:
        door(d, -1, 1, 176)                                # соба до дневна: крилото е покрај ѕидот
    else:
        door(d, -1, 1, 88)                                 # спалните се отворени навнатре, крилото е покрај ѕидот
for w in plan['windows']:
    window(w)
if plan['balcony']:
    balcony()
world()
MAKE = {'living': living, 'bedroom': bedroom, 'bedroom2': kids, 'bath': bath, 'hall': hall}
for r in plan['rooms']:
    with X.tagged(r['id']):
        MAKE[r['id']]()

out = os.path.join(K.BUILD, f'{TYPE}.blend')
bpy.ops.wm.save_as_mainfile(filepath=out, compress=False)
print('SAVED', out, len(bpy.data.objects), 'objects', sum(len(m.polygons) for m in bpy.data.meshes), 'polys')
