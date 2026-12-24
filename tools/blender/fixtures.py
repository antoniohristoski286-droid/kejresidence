"""Кеј Резиденс: бања, ходник, спални. Сè е моделирано во локален систем и потоа поставено до ѕид.

Локален систем: ѕидот е на y = 0, предметот излегува кон y = -d (гледа „нагоре“ на планот), x = 0 е средината.
`against(item, face)` го врти предметот така што гледа up / down / left / right.
"""
import math
import random
from contextlib import contextmanager

import bmesh
import bpy
from mathutils import Matrix, Vector

import furniture as F
import kej as K
from kej import P, asset, box, lathe, plain, soft_box, srgb, tube


@contextmanager
def at(x, y, deg=0.0, z=0.0):
    """Сè што ќе се направи внатре се врти (степени, спротивно од часовникот гледано одозгора) и се носи на (x, y)."""
    before = {o.as_pointer() for o in bpy.data.objects}
    yield
    m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(math.radians(deg), 4, 'Z')
    for o in bpy.data.objects:
        if o.as_pointer() not in before and o.parent is None:
            o.matrix_basis = m @ o.matrix_basis


def against(f, face, out=0.0):
    """Место за предмет од планот: (x, y, агол). out = колку е одвоен од ѕидот (плочки)."""
    x, y, w, d = f['x'], f['y'], f['w'], f['d']
    return {'up': (x + w / 2, y + d - out, 0), 'down': (x + w / 2, y + out, 180),
            'left': (x + w - out, y + d / 2, 90), 'right': (x + out, y + d / 2, -90)}[face]


@contextmanager
def tagged(room):
    """Ги означува предметите со соба, за рендерот да ги изостави оние што не се гледаат."""
    before = {o.as_pointer() for o in bpy.data.objects}
    yield
    for o in bpy.data.objects:
        if o.as_pointer() not in before:
            o['room'] = room


# ------------------------------------------------------------------ материјали

def greige():
    return plain('kitchen_front', '#b9b2a3', .46, bump=.06, bump_scale=700, smudge=.05)


def ceramic_white():
    return plain('sanitary', '#f3f2ee', .08, coat=.6, smudge=.02)


def mirror_mat():
    return plain('mirror', '#f2f2f2', .012, 1.0)


def stone_tile(name, a, b, rough=.24):
    """Порцеланска плочка со мирна камена шара; секоја плочка зема друг дел од шарата."""
    if name in K._mats:
        return K._mats[name]
    n = K.Nodes(name)
    tone = n.add('ShaderNodeAttribute', attribute_name='tone').outputs['Fac']
    pos = n.add('ShaderNodeTexCoord').outputs['Object']
    sh = n.add('ShaderNodeVectorMath', operation='ADD')
    cmb = n.add('ShaderNodeCombineXYZ')
    n.link(n.math('MULTIPLY', tone, 37.0), cmb.inputs[0])
    n.link(n.math('MULTIPLY', tone, 71.0), cmb.inputs[2])
    n.link(pos, sh.inputs[0])
    n.link(cmb.outputs[0], sh.inputs[1])
    v = sh.outputs[0]
    cloud = n.ramp(n.noise(2.2, 8, .62, vec=v), [(.3, 0.0), (.7, 1.0)])
    grain = n.ramp(n.noise(90, 3, .6, vec=v), [(.35, .93), (.65, 1.03)])
    c = n.mix(cloud, srgb(a), srgb(b))
    c = n.mix(1.0, c, grain, 'MULTIPLY')
    c = n.mix(1.0, c, n.ramp(tone, [(0.0, .965), (1.0, 1.02)]), 'MULTIPLY')
    p = n.principled(**{'Base Color': c, 'Roughness': n.ramp(n.noise(5, 5, .6, vec=v), [(.3, rough - .05), (.7, rough + .07)])})
    bp = n.add('ShaderNodeBump')
    bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = .12, .001
    n.link(n.noise(60, 4, .6, vec=v), bp.inputs['Height'])
    n.link(bp.outputs[0], p.inputs['Normal'])
    K._mats[name] = n.mat
    return n.mat


def hand_tile():
    """Истите рачни плочки како во кујната."""
    if 'hand_tile' in K._mats:
        return K._mats['hand_tile']
    n = K.Nodes('hand_tile')
    rnd = n.add('ShaderNodeAttribute', attribute_name='tone').outputs['Fac']
    b = n.add('ShaderNodeBump')
    b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = .35, .002
    n.link(n.noise(16, 2), b.inputs['Height'])
    p = n.principled(**{'Base Color': n.mix(rnd, srgb('#c9c7b4'), srgb('#dcd9c9')), 'Roughness': .13})
    n.link(b.outputs[0], p.inputs['Normal'])
    K._mats['hand_tile'] = n.mat
    return n.mat


# ------------------------------------------------------------------ плочки

def tiles(x0, x1, z0, z1, tw, th, mat, holes=(), wobble=0.0, seed=1, thick=.008, proud=.010, gap=.002, grout='#bdb6a8'):
    """Плочки на ѕид y = 0, лице на y = -proud. holes = [(x0, x1, z0, z1)] за врата. Без преклопени површини."""
    q = random.Random(seed)
    g = plain('grout_' + grout[1:], grout, .9)
    hx = sorted(holes)
    # фугирна маса: лента покрај дупките
    a = x0
    for h in hx + [(x1, x1, 0, 0)]:
        if h[0] - a > .004:
            box('grout', a + (.001 if a > x0 else 0), -proud + .0025, z0, h[0] - (.001 if h[0] < x1 else 0), .002, z1, g, r=0)
        if h[1] > h[0] and z1 - h[3] > .004:
            box('grout', h[0] - .0005, -proud + .0026, h[3] + .001, h[1] + .0005, .0019, z1 - .0005, g, r=0)
        a = h[1]
    bm = bmesh.new()
    lay = bm.faces.layers.float.new('tone')

    def put(a, b, lo, hi, tn):
        if b - a < .012 or hi - lo < .012:
            return
        r = bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(b - a, thick, hi - lo), verts=r['verts'])
        es = list({e for v in r['verts'] for e in v.link_edges})
        bv = bmesh.ops.bevel(bm, geom=es, offset=.0012, segments=1, affect='EDGES')
        vs = {v for f in bv['faces'] for v in f.verts}
        rot = Matrix.Rotation(q.gauss(0, wobble), 4, 'Z') @ Matrix.Rotation(q.gauss(0, wobble * .6), 4, 'X') if wobble else Matrix.Identity(4)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(P((a + b) / 2, -proud + thick / 2, (lo + hi) / 2)) @ rot, verts=list(vs))
        for f in {f for v in vs for f in v.link_faces}:
            f[lay] = tn
    nx, nz = math.ceil((x1 - x0) / tw - .01), math.ceil((z1 - z0) / th - .01)
    for k in range(nz):
        for i in range(nx):
            a, b = x0 + i * tw + gap / 2, min(x1, x0 + (i + 1) * tw) - gap / 2
            lo, hi = z0 + k * th + gap / 2, min(z1, z0 + (k + 1) * th) - gap / 2
            parts = [(a, b, lo, hi)]
            for h in hx:
                nxt = []
                for (pa, pb, pl, ph) in parts:
                    if pb <= h[0] or pa >= h[1] or pl >= h[3]:
                        nxt.append((pa, pb, pl, ph))
                        continue
                    if pa < h[0]:
                        nxt.append((pa, h[0], pl, ph))
                    if pb > h[1]:
                        nxt.append((h[1], pb, pl, ph))
                    if ph > h[3]:
                        nxt.append((max(pa, h[0]), min(pb, h[1]), h[3], ph))
                parts = nxt
            tn = q.random()
            for p in parts:
                put(*p, tn)
    me = bpy.data.meshes.new('tiles')
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    K.smooth(K.new_object('tiles', me, mat))


# ------------------------------------------------------------------ бања

def dshape(name, secs, mat, n=20):
    """Тело со D-основа (тоалет, капак): secs = [(z, полуширина, почеток, должина)], задната страна е рамна."""
    bm = bmesh.new()
    rings = []
    for z, hw, y0, ln in secs:
        c = y0 + ln - min(hw * 1.15, ln * .8)
        pts = [(-hw, y0), (-hw, y0 + (c - y0) * .5)]
        for i in range(n + 1):
            a = math.pi * i / n
            pts.append((-hw * math.copysign(abs(math.cos(a)) ** .86, math.cos(a)), c + (y0 + ln - c) * abs(math.sin(a)) ** .86))
        pts += [(hw, y0 + (c - y0) * .5), (hw, y0)]
        rings.append([bm.verts.new(P(x, y, z)) for x, y in pts])
    m = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(m):
            j = (i + 1) % m
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = K.new_object(name, me, mat)
    return K.smooth(ob)


def toilet():
    """Конзолен тоалет со плоча за водокотле. Ѕид на y = 0, излегува кон +y (се поставува со агол + 180)."""
    c = ceramic_white()
    dshape('wc_bowl', [(.095, .085, 0, .27), (.10, .10, 0, .30), (.15, .135, 0, .385), (.22, .16, 0, .455), (.30, .174, 0, .505),
                       (.355, .181, 0, .528), (.367, .180, 0, .527), (.372, .174, 0, .521)], c)
    dshape('wc_seat', [(.3735, .172, .05, .464), (.375, .178, .05, .472), (.388, .179, .05, .474), (.3895, .176, .05, .470)], c)
    dshape('wc_lid', [(.392, .175, .05, .469), (.394, .180, .05, .476), (.405, .180, .05, .476), (.411, .172, .055, .462), (.4125, .155, .065, .434)], c)
    for s in (-1, 1):
        lathe('wc_hinge', [(0, 0), (.011, 0), (.011, .018), (0, .018)], F.steel(), s * .075, .028, .372, 24)
    b = F.black()
    box('flush', -.123, 0, .97, .123, .011, 1.135, b, r=.004, seg=3)
    box('flush_b', -.108, .0105, .985, .012, .0145, 1.12, b, r=.002)
    box('flush_b', .017, .0105, .985, .108, .0145, 1.12, b, r=.002)


def paper_roll():
    """Држач со ролна (ѕид y = 0)."""
    b = F.black()
    box('roll_plate', -.075, -.008, .735, -.035, 0, .775, b, r=.002)
    tube('roll_bar', [(-.055, -.006, .755), (-.055, -.075, .755), (.075, -.075, .755)], .006, b)
    o = lathe('paper', [(.02, 0), (.052, 0), (.054, .003), (.054, .097), (.052, .1), (.02, .1), (.02, 0)], plain('paper', '#f4f2ed', .95, bump=.3, bump_scale=600), 0, 0, 0, 48)
    o.matrix_world = Matrix.Translation(P(-.035, -.075, .722)) @ Matrix.Rotation(math.radians(90), 4, 'Y')


def vanity(w, d, led=True):
    """Висечки дабов орман, камена плоча, мијалник-сад, црна батерија и огледало со светло зад него."""
    oak, blk, c = F.oak_fine(), F.black(), ceramic_white()
    box('van_body', -w / 2 + .002, -d + .02, .402, w / 2 - .002, 0, .80, oak, r=.002, grain='x')
    for lo, hi in ((.40, .592), (.598, .788)):
        box('van_front', -w / 2, -d, lo, w / 2, -d + .0195, hi, oak, r=.002, grain='x')
    box('van_gap', -w / 2 + .01, -d + .012, .59, w / 2 - .01, -d + .03, .799, plain('gap', '#14100c', .9), r=0)
    box('van_top', -w / 2 - .003, -d - .004, .801, w / 2 + .003, 0, .822, stone_tile('van_stone', '#cfc8ba', '#ddd7ca', .2), r=.002)
    r = .2
    b = lathe('basin', [(0, 0), (.115, 0), (.14, .008), (.185, .06), (.2, .108), (.199, .114), (.194, .115), (.19, .108), (.172, .058), (.12, .022), (.03, .014), (0, .014)], c, 0, 0, 0, 96)
    sy = d * .72 / (2 * r)
    b.matrix_world = Matrix.Translation(P(0, -d * .5 - .012, .822)) @ Matrix.Diagonal((1, sy, 1, 1))
    lathe('basin_drain', [(0, .003), (.02, .003), (.023, .0005)], F.steel(), 0, -d * .5 - .012, .8365, 32)
    yb = -.03 if d < .4 else -.045
    ys = -d * .5 + .02
    lathe('tap_base', [(0, 0), (.024, 0), (.024, .005), (.017, .008), (.016, .045), (0, .045)], blk, 0, yb, .822, 40)
    tube('tap', [(0, yb, .86), (0, yb, 1.06), (0, yb - .02, 1.095), (0, (yb + ys) / 2, 1.112), (0, ys, 1.09), (0, ys - .002, 1.055)], .0105, blk)
    tube('tap_lever', [(.012, yb, .86), (.062, yb, .872)], .0048, blk)
    # огледало
    mw, z0, z1 = min(w - .04, .86), 1.22, 2.02
    box('mir_glow', -mw / 2 + .03, -.018, z0 + .03, mw / 2 - .03, -.004, z1 - .03, K.emitter('mir_led', 4000, 9 if led else 0), r=0)
    box('mir_frame', -mw / 2, -.030, z0, mw / 2, -.0185, z1, blk, r=.002)
    box('mirror_glass', -mw / 2 + .006, -.0325, z0 + .006, mw / 2 - .006, -.0305, z1 - .006, mirror_mat(), r=.0006)
    # ситници
    if w > .8:
        ax = w / 2 - .11
        lathe('soap', [(0, 0), (.03, 0), (.032, .004), (.032, .105), (.028, .117), (.010, .122), (.010, .14), (.005, .142), (.005, .16), (0, .16)],
              plain('amber', '#4a2a12', .08, coat=.4), ax, -.14, .822)
        tube('soap_p', [(ax, -.14, .979), (ax, -.175, .979)], .004, blk)
        cx = ax - .02
        lathe('cup', [(0, 0), (.032, 0), (.034, .004), (.034, .09), (.032, .092), (.030, .088), (.030, .008), (0, .006)], plain('ceramic', '#e7e0d4', .35, bump=.1, bump_scale=200), cx, -.29, .822)
        for i, (col, an) in enumerate((('#7d8f86', .5), ('#c9a37e', 2.6))):
            tube('brush', [(cx - .015 * math.cos(an), -.29 - .015 * math.sin(an), .832), (cx + .035 * math.cos(an), -.29 + .035 * math.sin(an), 1.005)], .0038, plain('brush' + str(i), col, .4))
        asset('potted_plant_04', -w / 2 + .12, -.2, .822, rot=70, scale=.62)
    else:
        lathe('soap', [(0, 0), (.026, 0), (.028, .004), (.028, .10), (.024, .11), (.009, .115), (.009, .13), (.0045, .132), (.0045, .15), (0, .15)],
              plain('amber', '#4a2a12', .08, coat=.4), w / 2 - .036, -.05, .822)
    a = K.area('mir_light', 0, -.05, 1.62, mw * .9, .7, 7, 4000, rot=(math.radians(90), 0, 0))
    a.visible_glossy = False


def shower_set():
    """Термостатска батерија со тропски туш на ѕидот y = 0."""
    b = F.black()
    tube('sh_bar', [(-.14, -.055, 1.05), (.14, -.055, 1.05)], .021, b)
    for s in (-1, 1):
        o = lathe('sh_knob', [(0, 0), (.0225, 0), (.0235, .002), (.0235, .038), (.021, .041), (0, .041)], b, 0, 0, 0, 40)
        o.matrix_world = Matrix.Translation(P(s * .14, -.055, 1.05)) @ Matrix.Rotation(math.radians(90 * s), 4, 'Y')
        tube('sh_in', [(s * .075, 0, 1.05), (s * .075, -.055, 1.05)], .013, b)
        o = lathe('sh_ros', [(0, .008), (.027, .008), (.03, .005), (.03, 0)], b, 0, 0, 0, 40)
        o.matrix_world = Matrix.Translation(P(s * .075, 0, 1.05)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
    tube('sh_col', [(0, -.055, 1.06), (0, -.055, 2.06), (0, -.075, 2.13), (0, -.12, 2.15), (0, -.37, 2.15)], .0095, b)
    tube('sh_drop', [(0, -.37, 2.152), (0, -.37, 2.112)], .011, b)
    lathe('sh_head', [(0, 0), (.118, 0), (.123, .003), (.123, .008), (.118, .011), (.02, .013), (0, .013)], b, 0, -.37, 2.098, 72)
    lathe('sh_noz', [(0, 0), (.108, 0)], plain('nozzles', '#3a3a3a', .6, bump=1.0, bump_scale=260), 0, -.37, 2.0975, 72)
    tube('sh_fix', [(0, 0, 1.85), (0, -.055, 1.85)], .008, b)
    # рачен туш на лизгач
    box('sh_slide', -.018, -.078, 1.50, .018, -.04, 1.55, b, r=.005)
    tube('sh_hand', [(.0, -.085, 1.42), (.0, -.095, 1.53), (.0, -.12, 1.60)], .0105, b)
    o = lathe('sh_hhead', [(0, 0), (.046, 0), (.049, .003), (.049, .012), (.03, .018), (0, .019)], b, 0, 0, 0, 48)
    o.matrix_world = Matrix.Translation(P(0, -.135, 1.605)) @ Matrix.Rotation(math.radians(38), 4, 'X')
    tube('sh_hose', [(0, -.085, 1.42), (.03, -.10, 1.15), (.10, -.11, .82), (.14, -.09, .74), (.13, -.065, .86), (.06, -.056, 1.0), (.045, -.055, 1.03)], .0062, plain('hose', '#2a2a2a', .3, .6))


def shower_shelf():
    b = F.black()
    box('shelf', -.15, -.10, 1.16, .15, 0, 1.166, b, r=.001)
    box('shelf_l', -.15, -.10, 1.1665, .15, -.096, 1.196, b, r=.001)
    for x, h, r, col in ((-.085, .19, .028, '#c7bba6'), (-.01, .165, .031, '#6f7a63'), (.075, .13, .026, '#e9e4da')):
        lathe('bottle', [(0, 0), (r - .002, 0), (r, .003), (r, h * .78), (r * .8, h * .86), (.011, h * .88), (.011, h), (0, h)], plain('bottle' + col[1:], col, .35), x, -.05, 1.1665, 40)


def glass_screen(ln, h=2.02):
    """Фиксно стакло од ѕид (x = 0) до x = ln, по y = 0, со тенок црн профил."""
    b = F.black()
    box('gl_wall', 0, -.011, .035, .014, .011, h, b, r=.0015)
    box('gl_bot', .014, -.008, .035, ln, .008, .047, b, r=.0015)
    box('gl_top', .014, -.008, h - .014, ln, .008, h, b, r=.0015)
    box('gl_end', ln - .012, -.008, .047, ln, .008, h - .014, b, r=.0015)
    for y in (-.003, .003):
        me = bpy.data.meshes.new('sh_glass')
        me.from_pydata([P(.013, y, .046), P(ln - .011, y, .046), P(ln - .011, y, h - .013), P(.013, y, h - .013)], [], [(0, 1, 2, 3)])
        K.new_object('sh_glass', me, K.glass_pane('shower_glass', (.965, .985, .975)))


def shower_tray(x0, y0, x1, y1):
    m = plain('tray', '#dcd8cf', .55, bump=.5, bump_scale=320)
    box('tray', x0, y0, .002, x1, y1, .034, m, r=.006, seg=3)
    lathe('tray_drain', [(0, .002), (.05, .002), (.055, .0004)], F.steel(), (x0 + x1) / 2, (y0 + y1) / 2, .034, 48)


def towel_rail(w=.5, z0=.75, z1=1.65, towel='#8b9479'):
    b = F.black()
    for s in (-1, 1):
        tube('rail_v', [(s * w / 2, -.055, z0), (s * w / 2, -.055, z1)], .0125, b)
        for z in (z0 + .1, z1 - .1):
            tube('rail_f', [(s * w / 2, 0, z), (s * w / 2, -.055, z)], .008, b)
    n = 13
    for i in range(n):
        if i in (4, 9):
            continue
        z = z0 + .03 + (z1 - z0 - .06) * i / (n - 1)
        tube('rail_h', [(-w / 2, -.055, z), (w / 2, -.055, z)], .0085, b)
    zt = z0 + .03 + (z1 - z0 - .06) * 11 / (n - 1)
    lin = F.linen('towel_sage', towel)
    for y, zb in ((-.083, zt - .56), (-.030, zt - .40)):
        t = F.curtain(-.17, .15, y, zb, zt + .006, lin, 2, 21, depth=.006)
        t.modifiers.new('t', 'SOLIDIFY').thickness = .006
    c = K.soft_box('towel_top', -.176, -.092, zt + .002, .156, -.022, zt + .018, lin, r=.007, res=.012, puff=0)
    c.modifiers.remove(c.modifiers['n'])


def washer(w=.6, d=.58):
    m = plain('appliance', '#f0f0ee', .28, coat=.2)
    dk = plain('oven_glass', '#08080a', .06, spec=.6, smudge=.03)
    box('wash', -w / 2 + .004, -d, .012, w / 2 - .004, -.02, .85, m, r=.008, seg=3)
    box('wash_panel', -w / 2 + .02, -d - .003, .755, w / 2 - .02, -d + .002, .835, plain('panel', '#e3e3e0', .35), r=.002)
    box('wash_disp', .02, -d - .0045, .775, .17, -d - .002, .815, dk, r=.001)
    rot = Matrix.Rotation(math.radians(-90), 4, 'X')
    o = lathe('wash_knob', [(0, .02), (.024, .02), (.026, .017), (.027, 0)], F.steel(), 0, 0, 0, 48)
    o.matrix_world = Matrix.Translation(P(-.05, -d - .003, .795)) @ rot
    o = lathe('wash_ring', [(.150, .012), (.168, .026), (.192, .026), (.205, .012), (.207, 0)], plain('chrome_ring', '#8f9092', .25, 1.0), 0, 0, 0, 96)
    o.matrix_world = Matrix.Translation(P(0, -d + .001, .43)) @ rot
    o = lathe('wash_door', [(0, .03), (.06, .028), (.11, .021), (.152, .012)], dk, 0, 0, 0, 96)
    o.matrix_world = Matrix.Translation(P(0, -d + .001, .43)) @ rot
    box('wash_top', -w / 2, -d - .01, .866, w / 2, 0, .892, F.oak_fine(), r=.002, grain='x')
    box('wash_shim', -w / 2 + .05, -d + .06, .849, w / 2 - .05, -.06, .867, plain('gap', '#14100c', .9), r=0)


# ------------------------------------------------------------------ ходник

def entry_door(w=.9, h=2.08):
    """Сигурносна влезна врата, затворена (ѕид y = 0)."""
    trim, leafm = plain('entry_trim', '#33312f', .45, bump=.1, bump_scale=900), F.oak_fine()
    for s in (-1, 1):
        a, b = sorted((s * w / 2, s * (w / 2 + .07)))
        box('en_frame', a, -.034, 0, b, 0, h + .07, trim, r=.003)
    box('en_frame', -w / 2, -.034, h, w / 2, 0, h + .07, trim, r=.003)
    box('en_leaf', -w / 2 + .003, -.02, .012, w / 2 - .003, 0, h - .003, leafm, r=.002)
    for z in (.42, .84, 1.26, 1.68):
        box('en_line', -w / 2 + .004, -.0207, z, w / 2 - .004, -.0195, z + .005, trim, r=0)
    box('en_sill', -w / 2, -.05, .0005, w / 2, 0, .011, plain('alu', '#8d8c89', .35, .9), r=.002)
    b = F.black()
    x = w / 2 - .075
    box('en_plate', x - .022, -.03, .93, x + .022, -.0195, 1.17, b, r=.004)
    tube('en_lever', [(x, -.028, 1.09), (x, -.075, 1.09), (x - .015, -.083, 1.09), (x - .135, -.083, 1.09)], .0088, b)
    o = lathe('en_cyl', [(0, .006), (.008, .006), (.009, .004), (.009, 0)], F.steel(), 0, 0, 0, 32)
    o.matrix_world = Matrix.Translation(P(x, -.029, .975)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
    o = lathe('en_eye', [(0, .003), (.008, .004), (.013, .004), (.014, 0)], F.steel(), 0, 0, 0, 32)
    o.matrix_world = Matrix.Translation(P(0, -.0195, 1.52)) @ Matrix.Rotation(math.radians(-90), 4, 'X')


def shoe_cabinet(w, d, mirror=True, seed=0):
    """Плитко шкафче за чевли, огледало и ситници над него."""
    fr, oakm = greige(), F.oak_fine()
    n = 2 if w > .8 else 1
    box('shoe', -w / 2, -d + .018, .1, w / 2, 0, .86, oakm, grain='x')
    box('shoe_top', -w / 2 - .005, -d - .004, .8605, w / 2 + .005, 0, .884, oakm, r=.003, grain='x')
    for i in range(n):
        for k in range(2):
            a = -w / 2 + w * i / n
            box('shoe_f', a + .0025, -d, .1025 + .38 * k, a + w / n - .0025, -d + .0175, .4775 + .38 * k, fr)
            box('shoe_h', a + w / n / 2 - .06, -d - .012, .455 + .38 * k, a + w / n / 2 + .06, -d + .001, .463 + .38 * k, F.black(), r=.002)
    if mirror:
        rr = .33 if w > .8 else .27
        g = lathe('mirror', [(0, .012), (rr - .008, .012), (rr - .006, .010), (rr - .006, 0)], mirror_mat(), 0, 0, 0, 96)
        g.data.polygons.foreach_set('use_smooth', [False] * len(g.data.polygons))        # рамно стакло: со мазно сенчење се искривува како сообраќајно огледало
        g.matrix_world = Matrix.Translation(P(0, -.001, 1.56)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
        g = lathe('mirror_rim', [(rr - .006, .015), (rr, .015), (rr, 0)], F.black(), 0, 0, 0, 96)
        g.matrix_world = Matrix.Translation(P(0, 0, 1.56)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
    asset('ceramic_vase_04', -w / 2 + .13, -d / 2, .884, rot=30 + 40 * seed, scale=.7)
    F.branches(-w / 2 + .13, -d / 2, 1.02, n=6, seed=11 + seed, height=.36)
    # чинија со клучеви
    x = w / 2 - .15
    lathe('key_bowl', [(0, 0), (.05, 0), (.08, .022), (.086, .034), (.083, .035), (.076, .024), (.048, .006), (0, .005)], plain('stoneware', '#d9cfbf', .42, bump=.2, bump_scale=300), x, -d / 2, .884)
    st = F.steel()
    tube('key', [(x - .03, -d / 2 - .01, .8935), (x + .03, -d / 2 + .012, .8945)], .0032, st)
    tube('key_r', [(x + .012 * math.cos(a) - .035, -d / 2 + .012 * math.sin(a) - .015, .8955) for a in [i * math.pi / 5 for i in range(11)]], .0012, st, res=3)


def coat_rack(w=.6, seed=0):
    """Дабова летва со закачалки, шал и платнена торба."""
    b = F.black()
    box('rack', -w / 2, -.02, 1.62, w / 2, 0, 1.71, F.oak_fine(), r=.003, grain='x')
    n = max(3, round(w / .16))
    xs = [-w / 2 + w * (i + .5) / n for i in range(n)]
    for x in xs:
        tube('hook', [(x, -.018, 1.665), (x, -.05, 1.66), (x, -.066, 1.672), (x, -.07, 1.69)], .0052, b)
    t = F.curtain(xs[0] - .045, xs[0] + .045, -.062, .98, 1.672, F.linen('sage_linen', '#8b9479'), 2, 61 + seed, depth=.014)
    t.modifiers.new('t', 'SOLIDIFY').thickness = .006
    if n > 3 or w > .5:
        x = xs[-2] if n > 3 else xs[-1]
        c = F.linen('tote', '#e4dccb')
        o = K.soft_box('tote_bag', x - .17, -.105, 1.02, x + .17, -.035, 1.40, c, r=.02, puff=.012, seed=5 + seed)
        o.name = 'tote_bag'
        for y in (-.088, -.052):
            tube('tote_h', [(x - .08, y, 1.385), (x - .055, y * .95, 1.56), (x, -.066, 1.673), (x + .055, y * .95, 1.56), (x + .08, y, 1.385)], .0055, c)


def ceiling_lamp(x, y, z, watts=34, kelvin=3600, r=.165):
    lathe('ceil_lamp_b', [(r + .006, 0), (r + .006, .05), (r - .01, .058), (0, .058)], plain('lamp_rim', '#e9e6df', .4), x, y, z - .058)
    lathe('ceil_lamp', [(0, -.006), (r * .6, -.004), (r - .012, .003), (r + .001, .012)], K.emitter('lamp_glow', kelvin, 3.4), x, y, z - .058, 72)
    K.area('ceil_l', x, y, z - .075, .24, .24, watts, kelvin)


def spotlight(x, y, z, watts=6, kelvin=3000, name='spot'):
    lathe('spot_trim', [(.032, .004), (.036, 0), (.044, 0), (.046, .0035)], F.white_paint(), x, y, z - .0035, 48)
    lathe('spot_led', [(0, 0), (.032, 0)], K.emitter(name + str(kelvin), kelvin, 14), x, y, z - .0012, 48)
    K.area('spot_l', x, y, z - .008, .06, .06, watts, kelvin, spread=130)


# ------------------------------------------------------------------ спални

def bed(w, ln, duvet='#d9d2c4', throw='#8b9479', head=1.08, seed=31):
    """Кревет: глава на y = 0, нозе кон +y (се поставува со агол + 180)."""
    wood, white = F.oak(), F.linen('bed_white', '#ece8e0')
    two = w > 1.2
    soft_box('headboard', -w / 2 - (.05 if two else 0), .0, .25, w / 2 + (.05 if two else 0), .08, head, F.linen('sofa_linen', '#c9bdab', .42, normal=2.2, contrast=2.6), r=.035)
    box('bedframe', -w / 2, .082, .12, w / 2, ln, .3, wood, r=.008, grain='y')
    for lx in (-w / 2 + .08, w / 2 - .08):
        for ly in (.2, ln - .1):
            box('bedleg', lx - .025, ly - .025, .0006, lx + .025, ly + .025, .13, wood)
    soft_box('mattress', -w / 2 + .03, .09, .28, w / 2 - .03, ln - .02, .47, white, r=.05)
    top = .462
    d = K.cushion('duvet', w + .40, ln - .52, .085, F.linen('duvet' + duvet[1:], duvet), pressure=.22, res=.032, r=.035, seed=seed, shrink=-.07)
    up = drape(d, w / 2 - .035, ln - .03, ln + .13, .035, top, seed)
    t = K.cushion('bed_throw', w + .50, .52, .02, F.linen('throw' + throw[1:], throw), pressure=.08, res=.026, r=.009, seed=seed + 1, shrink=-.05)
    drape(t, w / 2 - .035, 99, ln - .22, .035, top, seed + 1, .006, lift=up)
    pw = .7 if two else .6
    for i, cx in enumerate((-w / 4, w / 4) if two else (0,)):
        p = K.cushion('bed_pillow', pw, .48, .07, white, pressure=.6, res=.024, r=.03, seed=seed + 2 + i, shrink=-.05)
        p.matrix_world = Matrix.Translation(P(cx, .32, .50)) @ Matrix.Rotation(math.radians(28), 4, 'X')
    if two:
        p = K.cushion('bed_deco', .5, .34, .07, F.linen('throw' + throw[1:], throw), pressure=.8, res=.022, r=.03, seed=seed + 5, shrink=-.05)
        p.matrix_world = Matrix.Translation(P(.02, .50, .60)) @ Matrix.Rotation(math.radians(44), 4, 'X')


def drape(ob, half, foot, front, rad, top, seed, amp=.022, lift=0.0):
    """Ја превиткува ткаенината преку страните (|x| > half) и преку ногата (y > foot) на душекот, со набори.
    front = каде завршува предниот раб пред превиткување, rad = радиус на превитокот, top = горна страна на душекот."""
    from mathutils import noise
    me = ob.data
    ylo = min(v.co.y for v in me.vertices)
    zmid = max(v.co.z for v in me.vertices) * .4

    def bend(e, t):                                        # лак околу работ, потоа право надолу
        q = rad * math.pi / 2
        if e <= 0:
            return 0.0, t
        if e < q:
            a = e / rad
            return (rad + t) * math.sin(a), (rad + t) * math.cos(a) - rad
        return rad + t, -(e - q) - rad
    for v in me.vertices:
        x, y, t = v.co.x, front - (v.co.y - ylo), v.co.z + lift    # y во план-насока, кон ногата
        p = Vector((x * 3.1 + seed, y * 2.3, 0))
        if t - lift > zmid:                                       # набори: широки бранови + ситни
            t += amp * (noise.noise(p) + .45 * noise.noise(p * 2.7) + .22 * noise.noise(p * 6.1))
        ex, ey = abs(x) - half, y - foot
        dx, z = bend(ex, t)
        if ey > 0 and ex > 0:
            ey *= .3
        dy, z2 = bend(ey, max(z, 0) if ex <= 0 else t)
        z = z2 if ex <= 0 else z
        flare = 1 + .012 * math.sin(y * 17 + seed) / max(half, .01) if ex > 0 else 1
        v.co = P(math.copysign(min(abs(x), half) + dx, x) * flare, min(y, foot) + (dy if ey > 0 else 0), z)
    me.update()
    ob.location = P(0, 0, top)
    hs = sorted(v.co.z for v in me.vertices if abs(v.co.x) < half * .9 and v.co.z > zmid + lift)
    return hs[int(len(hs) * .8)]                             # висина на горната страна: следниот слој оди врз неа


def nightstand(f, lamp=True, rot=0, book=False):
    cx, cy = f['x'] + f['w'] / 2, f['y'] + f['d'] / 2
    K.retone(asset('side_table_01', cx, cy, 0, rot=rot, scale=.8), 1.4, (.93, 1, .86), .6)
    z = .441
    if lamp:
        lathe('nl_base', [(0, 0), (.055, 0), (.06, .01), (.05, .1), (.02, .17), (.012, .2)], plain('ceramic', '#e7e0d4', .35, bump=.1, bump_scale=200), cx - .03, cy, z)
        lathe('nl_shade', [(.12, .2), (.09, .36)], plain('shade2', '#e9dcc4', .9), cx - .03, cy, z)
        K.bulb('nl', cx - .03, cy, z + .29, 5, 2700)
    if book:
        h = F.book(cx, cy, z, .17, .24, .022, '#7d8570', 94)
        F.book(cx + .005, cy, z + h, .15, .21, .016, '#d8d0c2', 82)


def wardrobe(w, d, n=4, h=2.4, mirror=None):
    """Плакар до таван (речиси): n врати, mirror = реден број на врата со огледало."""
    fr = greige()
    box('wardrobe', -w / 2, -d + .021, .001, w / 2, -.0008, h, plain('kitchen_body', '#d9d5cc', .5))
    box('wardrobe_p', -w / 2 + .002, -d + .03, .002, w / 2 - .002, -d + .019, .06, F.black(), r=0)
    for i in range(n):
        a = -w / 2 + w * i / n
        b = a + w / n
        box('wardrobe_f', a + .002, -d, .062, b - .002, -d + .02, h - .004, fr)
        if i == mirror:
            box('wardrobe_m', a + .02, -d - .0035, .08, b - .02, -d - .0005, h - .022, mirror_mat(), r=.0008)
        hx = b - .05 if i % 2 == 0 else a + .038
        box('wardrobe_h', hx, -d - .025, .95, hx + .012, -d - .012, 1.35, F.black(), r=.003)
        for z in (.98, 1.31):
            box('wardrobe_hp', hx + .002, -d - .014, z, hx + .010, -d + .002, z + .01, F.black(), r=.001)


def kids_shelf(w, d, h=1.2):
    m, q = F.white_paint(), random.Random(8)
    t = .018
    for s in (-1, 1):
        a, b = sorted((s * w / 2, s * (w / 2 - t)))
        box('kshelf', a, -d, .0006, b, -.0008, h, m, r=.002)
    zs = [.05, .43, .81, h - t]
    for z in zs:
        box('kshelf_b', -w / 2 + t, -d + .002, z, w / 2 - t, -.0012, z + t, m, r=.002)
    box('kshelf_back', -w / 2 + t - .001, -.008, .052, w / 2 - t + .001, -.002, h - t + .001, m, r=0)
    cols = ['#b5654a', '#d8a657', '#5f7a86', '#8b9479', '#e6ddcb', '#7c5a4a', '#c9b79c', '#40566b']
    for z, a, b in ((zs[1] + t, -w / 2 + .03, .02), (zs[2] + t, -.10, w / 2 - .03)):
        x = a
        while x < b - .045:
            tk, bh = q.uniform(.014, .036), q.uniform(.19, .29)
            box('kbook', x, -d + .04 + q.uniform(0, .02), z, x + tk, -.06, z + bh, plain('kb' + str(cols.index(c := q.choice(cols))), c, .6), r=.002)
            x += tk + .0012
    asset('wicker_basket_01', -w / 4, -d / 2, zs[0] + t, rot=5, scale=.62)
    asset('wicker_basket_01', w / 4, -d / 2, zs[0] + t, rot=-3, scale=.62)
    toy_blocks(.25, -d / 2, zs[1] + t)
    lathe('kball', [(0, 0)] + [(.075 * math.sin(math.pi * i / 24), .075 - .075 * math.cos(math.pi * i / 24)) for i in range(1, 24)] + [(0, .15)], plain('kball', '#d8a657', .5), -.27, -d / 2, zs[2] + t)
    asset('potted_plant_04', -w / 2 + .16, -d / 2, h, rot=0, scale=.8)
    toy_blocks(.2, -d / 2, h, 3)


def toy_blocks(x, y, z, seed=2):
    q = random.Random(seed)
    s = .05
    cols = ['#b5654a', '#d8a657', '#5f7a86', '#8b9479', '#d9b48a']
    for i, (dx, dz) in enumerate(((-.056, 0), (0, 0), (.056, 0), (-.026, 1), (.03, 1), (.002, 2))):
        o = box('block', -s / 2, -s / 2, 0, s / 2, s / 2, s, plain('kblock' + str(i % 5), cols[i % 5], .55), r=.004)
        o.matrix_world = Matrix.Translation(P(x + dx, y + q.uniform(-.006, .006), z + dz * (s + .0004) + s / 2)) @ Matrix.Rotation(q.uniform(-.12, .12), 4, 'Z')


def dresser(w, d, h=.8):
    m = F.white_paint()
    box('dresser', -w / 2, -d + .019, .08, w / 2, -.0008, h - .02, m)
    box('dresser_t', -w / 2 - .006, -d - .004, h - .0195, w / 2 + .006, 0, h, F.oak_fine(), r=.003, grain='x')
    for s in (-1, 1):
        for y in (-.05, -d + .07):
            box('dresser_l', s * (w / 2 - .06) - .02, y - .02, 0, s * (w / 2 - .06) + .02, y + .02, .08, F.oak())
    n = 3
    fh = (h - .02 - .08) / n
    for i in range(n):
        z = .08 + fh * i
        box('dresser_f', -w / 2 + .002, -d, z + .002, w / 2 - .002, -d + .0185, z + fh - .002, m)
        for s in (-1, 1):
            o = lathe('dresser_k', [(0, .022), (.012, .021), (.014, .016), (.007, .008), (.006, 0)], F.oak(), 0, 0, 0, 32)
            o.matrix_world = Matrix.Translation(P(s * w * .25, -d, z + fh / 2)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
