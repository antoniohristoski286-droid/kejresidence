"""Кеј Резиденс: заеднички алатки за рендер во Blender (материјали, геометрија, модели).

Координати: планот (data.js) е во метри, x надесно, y надолу (кон дното на планот).
Во Blender: X = x, Y = -y, Z = висина. Сите функции овде примаат план-координати.
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, 'assets')
BUILD = os.path.join(HERE, 'build')
rng = random.Random(7)


def P(x, y, z=0.0):
    """План -> Blender."""
    return Vector((x, -y, z))


# ------------------------------------------------------------------ сцена

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    _lib.clear()


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def new_object(name, me, mat=None):
    ob = bpy.data.objects.new(name, me)
    if mat:
        me.materials.append(mat)
    return link(ob)


def activate(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply_modifiers(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return ob


def smooth(ob, weighted=True):
    ob.data.polygons.foreach_set('use_smooth', [True] * len(ob.data.polygons))
    if weighted:
        m = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        m.weight = 80
        m.keep_sharp = True
    return ob


# ------------------------------------------------------------------ материјали

_mats = {}
_means = {}


def tex_path(tid, m):
    d = os.path.join(ASSETS, 'textures', tid)
    for f in os.listdir(d):
        if os.path.splitext(f)[0] == m:
            return os.path.join(d, f)
    return None


def load_img(path, data=False):
    img = bpy.data.images.load(path, check_existing=True)
    if data:
        img.colorspace_settings.name = 'Non-Color'
    return img


def img_mean(path):
    """Просечна осветленост (линеарна) на текстура, за да може да се обои точно."""
    if path not in _means:
        im = bpy.data.images.load(path, check_existing=False)
        im.scale(48, 48)
        px = list(im.pixels)
        bpy.data.images.remove(im)
        lin = lambda c: ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92
        n = len(px) // 4
        _means[path] = sum(0.2126 * lin(px[i * 4]) + 0.7152 * lin(px[i * 4 + 1]) + 0.0722 * lin(px[i * 4 + 2]) for i in range(n)) / n
    return _means[path]


def srgb(h):
    """'#rrggbb' -> линеарна боја."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


class Nodes:
    """Кратенки за градење на материјал."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()
        self.out = self.add('ShaderNodeOutputMaterial')

    def add(self, kind, **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.add('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        n = self.add('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        for sock, v in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            elif isinstance(v, (tuple, list)):
                sock.default_value = (*v[:3], 1)
            else:
                self.link(v, sock)
        return n.outputs[2]

    def ramp(self, fac, stops):
        n = self.add('ShaderNodeValToRGB')
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (p, c) in zip(e, stops):
            el.position = p
            el.color = (c, c, c, 1) if isinstance(c, (int, float)) else (*c, 1)
        self.link(fac, n.inputs[0])
        return n.outputs[0]

    def noise(self, scale, detail=3, rough=0.5, vec=None, w=None):
        n = self.add('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        if vec is None:
            vec = self.add('ShaderNodeTexCoord').outputs['Object']
        self.link(vec, n.inputs['Vector'])
        return n.outputs[0]

    def principled(self, **kw):
        n = self.add('ShaderNodeBsdfPrincipled')
        for k, v in kw.items():
            s = n.inputs[k]
            if isinstance(v, (int, float)):
                s.default_value = v
            elif isinstance(v, (tuple, list)):
                s.default_value = (*v[:3], 1) if s.type == 'RGBA' else v
            else:
                self.link(v, s)
        self.link(n.outputs[0], self.out.inputs[0])
        return n


def plain(name, color, rough=0.5, metal=0.0, bump=0.0, bump_scale=400, coat=0.0, spec=0.5, smudge=0.0, sheen=0.0):
    """Еднобоен материјал, со фина нерамност и дамки во сјајот за да не изгледа стерилно."""
    if name in _mats:
        return _mats[name]
    n = Nodes(name)
    c = srgb(color) if isinstance(color, str) else color
    p = n.principled(**{'Base Color': c, 'Roughness': rough, 'Metallic': metal, 'Specular IOR Level': spec})
    if coat:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = 0.05
    if sheen:
        p.inputs['Sheen Weight'].default_value = sheen
    if smudge:
        f = n.noise(7, 6, 0.65)
        n.link(n.ramp(f, [(0.3, max(rough - smudge, 0.02)), (0.7, rough + smudge)]), p.inputs['Roughness'])
    if bump:
        b = n.add('ShaderNodeBump')
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = 0.0006
        n.link(n.noise(bump_scale, 2), b.inputs['Height'])
        n.link(b.outputs[0], p.inputs['Normal'])
    _mats[name] = n.mat
    return n.mat


def pbr(name, tid, size, color=None, tint_mix=1.0, contrast=1.0, rough=None, rough_mul=1.0, normal=1.0,
        rot90=False, stretch=1.0, per_object=True, sheen=0.0, coat=0.0, vary=0.0, attr=None, bump=0.0, translucent=0.0):
    """Фотографиран материјал. size = колку метри покрива текстурата (UV се во метри).

    color    – обој ја текстурата во оваа боја, но задржи ја шарата
    rot90    – текстурата има хоризонтални годови: заврти ги по V
    stretch  – издолжи по V (годови на долги штици)
    vary     – разлика во тон меѓу предмети (или штици, преку attr)
    """
    if name in _mats:
        return _mats[name]
    n = Nodes(name)
    uv = n.add('ShaderNodeUVMap').outputs[0]
    m = n.add('ShaderNodeMapping')
    su, sv = 1 / size, 1 / (size * stretch)
    if rot90:
        m.inputs['Rotation'].default_value = (0, 0, math.pi / 2)
        # прво скала, потоа ротација (Mapping: scale -> rotate -> translate)
    m.inputs['Scale'].default_value = (su, sv, 1)
    n.link(uv, m.inputs['Vector'])
    rnd = None
    if per_object:
        rnd = n.add('ShaderNodeObjectInfo').outputs['Random']
        cmb = n.add('ShaderNodeCombineXYZ')
        n.link(n.math('MULTIPLY', rnd, 7.31), cmb.inputs[0])
        n.link(n.math('MULTIPLY', rnd, 13.77), cmb.inputs[1])
        n.link(cmb.outputs[0], m.inputs['Location'])
    if attr:
        rnd = n.add('ShaderNodeAttribute', attribute_name=attr).outputs['Fac']

    def img(kind, data):
        p = tex_path(tid, kind)
        if not p:
            return None
        t = n.add('ShaderNodeTexImage', image=load_img(p, data))
        t.interpolation = 'Cubic'
        n.link(m.outputs[0], t.inputs[0])
        return t.outputs[0]

    col = img('Diffuse', False)
    if color is not None:
        c = srgb(color) if isinstance(color, str) else color
        mean = img_mean(tex_path(tid, 'Diffuse'))
        bw = n.add('ShaderNodeRGBToBW')
        n.link(col, bw.inputs[0])
        f = n.math('POWER', n.math('DIVIDE', bw.outputs[0], mean), contrast)
        v = n.add('ShaderNodeVectorMath', operation='SCALE')
        v.inputs[0].default_value = c
        n.link(f, v.inputs['Scale'])
        col = n.mix(tint_mix, col, v.outputs[0])
    if vary and rnd:
        hsv = n.add('ShaderNodeHueSaturation')
        n.link(n.math('MULTIPLY_ADD', rnd, 2 * vary, 1 - vary), hsv.inputs['Value'])
        n.link(n.math('MULTIPLY_ADD', rnd, -vary * 0.5, 1 + vary * 0.25), hsv.inputs['Saturation'])
        n.link(col, hsv.inputs['Color'])
        col = hsv.outputs[0]
    r = img('Rough', True) if rough is None else None
    p = n.principled(**{'Base Color': col, 'Roughness': n.math('MULTIPLY', r, rough_mul, clamp=True) if r else rough,
                        'Sheen Weight': sheen})
    if sheen:
        p.inputs['Sheen Roughness'].default_value = 0.4
    if coat:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = 0.25
    if normal:
        nm = n.add('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal
        n.link(img('nor_gl', True), nm.inputs['Color'])
        last = nm.outputs[0]
        if bump:
            b = n.add('ShaderNodeBump')
            b.inputs['Strength'].default_value = bump
            b.inputs['Distance'].default_value = 0.004
            n.link(n.noise(9, 4), b.inputs['Height'])
            n.link(last, b.inputs['Normal'])
            last = b.outputs[0]
        n.link(last, p.inputs['Normal'])
    if translucent:
        tr = n.add('ShaderNodeBsdfTranslucent')
        n.link(col, tr.inputs[0])
        mx = n.add('ShaderNodeMixShader')
        mx.inputs[0].default_value = translucent
        n.link(p.outputs[0], mx.inputs[1])
        n.link(tr.outputs[0], mx.inputs[2])
        n.link(mx.outputs[0], n.out.inputs[0])
    _mats[name] = n.mat
    return n.mat


def glass_pane(name='glass_pane', tint=(0.985, 0.995, 0.99)):
    """Стакло за прозорец: пропушта светлина без каустики, со одраз под агол."""
    if name in _mats:
        return _mats[name]
    n = Nodes(name)
    fr = n.add('ShaderNodeFresnel')
    # тенка плоча: од двете страни ист одраз (инаку од внатре има целосна рефлексија)
    back = n.add('ShaderNodeNewGeometry').outputs['Backfacing']
    n.link(n.math('MULTIPLY_ADD', back, 1 / 1.45 - 1.45, 1.45), fr.inputs[0])
    tr = n.add('ShaderNodeBsdfTransparent')
    tr.inputs[0].default_value = (*tint, 1)
    gl = n.add('ShaderNodeBsdfGlossy')
    gl.inputs['Roughness'].default_value = 0.0
    mx = n.add('ShaderNodeMixShader')
    n.link(fr.outputs[0], mx.inputs[0])
    n.link(tr.outputs[0], mx.inputs[1])
    n.link(gl.outputs[0], mx.inputs[2])
    n.link(mx.outputs[0], n.out.inputs[0])
    _mats[name] = n.mat
    return n.mat


def emitter(name, kelvin, strength):
    if name in _mats:
        return _mats[name]
    n = Nodes(name)
    bb = n.add('ShaderNodeBlackbody')
    bb.inputs[0].default_value = kelvin
    e = n.add('ShaderNodeEmission')
    e.inputs[1].default_value = strength
    n.link(bb.outputs[0], e.inputs[0])
    n.link(e.outputs[0], n.out.inputs[0])
    _mats[name] = n.mat
    return n.mat


# ------------------------------------------------------------------ геометрија

def box_uv(me, grain='z', off=(0, 0, 0)):
    """UV во метри според насоката на секоја страна; V оди по годот на дрвото."""
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    g = 'xyz'.index(grain)
    for f in me.polygons:
        n = f.normal
        a = max(range(3), key=lambda i: abs(n[i]))
        rest = [i for i in range(3) if i != a]
        if g in rest:
            v = g
            u = rest[0] if rest[1] == g else rest[1]
        else:
            u, v = rest
        for li in f.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co[u] + off[u], co[v] + off[v])


def box(name, x0, y0, z0, x1, y1, z1, mat, r=0.002, seg=2, grain='z'):
    """Кутија во план-координати со заоблени рабови (вистинските предмети немаат остри рабови)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    sx, sy, sz = abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    r = min(r, 0.45 * min(sx, sy, sz))
    if r > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5, affect='EDGES')
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    box_uv(me, grain)
    ob = new_object(name, me, mat)
    ob.location = P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    if r <= 0:                                                 # остри рабови: рамно сенчење, инаку светлината „минува“ низ големи плочи
        return ob
    return smooth(ob)


def lathe(name, prof, mat, x, y, z, steps=64, sub=0):
    """Ротационо тело (чаша, вазна, ламба): prof = [(радиус, висина), ...]."""
    bm = bmesh.new()
    rings = []
    for r, h in prof:
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), h)) for a in [2 * math.pi * i / steps for i in range(steps)]]
                     if r > 1e-5 else [bm.verts.new((0, 0, h))])
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    box_uv(me)
    ob = new_object(name, me, mat)
    ob.location = P(x, y, z)
    smooth(ob, weighted=False)
    if sub:
        ob.modifiers.new('s', 'SUBSURF').render_levels = sub
    return ob


def tube(name, pts, radius, mat, res=8, taper=None):
    """Цевка/жица низ точки (план-координати)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    s = cu.splines.new('BEZIER' if len(pts) > 2 else 'POLY')
    if s.type == 'BEZIER':
        s.bezier_points.add(len(pts) - 1)
        for i, (bp, p) in enumerate(zip(s.bezier_points, pts)):
            bp.co = P(*p)
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
            if taper:
                bp.radius = taper[i]
    else:
        s.points.add(len(pts) - 1)
        for i, (sp, p) in enumerate(zip(s.points, pts)):
            sp.co = (*P(*p), 1)
            if taper:
                sp.radius = taper[i]
    ob = bpy.data.objects.new(name, cu)
    cu.materials.append(mat)
    cu.resolution_u = 12
    return link(ob)


def leg(name, top, bottom, r_top, r_bot, mat):
    """Коничен крак од дрво, може накосен."""
    a, b = P(*top), P(*bottom)
    d = a - b
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=r_bot, radius2=r_top, depth=d.length)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if any(len(f.verts) > 4 for f in e.link_faces)], offset=0.002, segments=2, affect='EDGES')
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    box_uv(me)
    ob = new_object(name, me, mat)
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
    ob.location = (a + b) / 2
    return smooth(ob)


def grid_box(w, d, h, res, r):
    """Густо поделена заоблена кутија (за ткаенини). Центрирана, z од -h/2."""
    nx, ny, nz = (max(3, round(s / res)) for s in (w, d, h))
    bm = bmesh.new()
    vs = {}

    def v(i, j, k):
        if (i, j, k) not in vs:
            p = Vector(((i / nx - .5) * w, (j / ny - .5) * d, (k / nz - .5) * h))
            # заоблување: најблиската точка од внатрешната кутија + r
            q = Vector([max(-s / 2 + r, min(s / 2 - r, c)) for c, s in zip(p, (w, d, h))])
            dlt = p - q
            if dlt.length > 1e-9:
                p = q + dlt.normalized() * r
            vs[(i, j, k)] = bm.verts.new(p)
        return vs[(i, j, k)]
    for a, b, f in ((nx, ny, lambda i, j, s: (i, j, nz * s)), (nx, nz, lambda i, j, s: (i, ny * s, j)), (ny, nz, lambda i, j, s: (nx * s, i, j))):
        for i in range(a):
            for j in range(b):
                for s in (0, 1):
                    bm.faces.new([v(*f(*c, s)) for c in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('gridbox')
    bm.to_mesh(me)
    bm.free()
    return me


def simulate(ob, frames, colliders=(), **kw):
    """Пушти cloth симулација и замрзни го резултатот."""
    sc = bpy.context.scene
    for c in colliders:
        if not c.modifiers.get('col'):
            c.modifiers.new('col', 'COLLISION')
            c.collision.thickness_outer = 0.004
            c.collision.cloth_friction = 25
    m = ob.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = kw.pop('quality', 7)
    self_col = kw.pop('self_collision', False)
    for k, v in kw.items():
        setattr(s, k, v)
    m.collision_settings.use_collision = bool(colliders)
    m.collision_settings.distance_min = 0.004
    m.collision_settings.use_self_collision = self_col
    m.collision_settings.self_distance_min = 0.006
    m.collision_settings.friction = 45
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    apply_modifiers(ob)
    sc.frame_set(1)
    return ob


def cushion(name, w, d, h, mat, pressure=2.5, res=0.022, r=0.035, seed=0, shrink=-0.03, piping=True):
    """Перница: надуена ткаенина со набори кај рабовите. Почеток во центарот на дното."""
    me = grid_box(w, d, h, res, min(r, h * 0.45))
    box_uv(me, 'y')
    ob = new_object(name, me, mat)
    q = random.Random(seed)
    for vtx in me.vertices:                                  # мала нерамност: наборите не се симетрични
        vtx.co += Vector([q.uniform(-1, 1) * 0.0025 for _ in range(3)])
    ob.modifiers.new('cloth_guard', 'SMOOTH').iterations = 1
    apply_modifiers(ob)
    ob_field = bpy.context.scene.use_gravity
    bpy.context.scene.use_gravity = False
    simulate(ob, 26, mass=0.25, tension_stiffness=12, compression_stiffness=12, shear_stiffness=4, bending_stiffness=0.25,
             use_pressure=True, uniform_pressure_force=pressure, shrink_min=shrink, air_damping=2)
    bpy.context.scene.use_gravity = ob_field
    bb = [Vector(c) for c in ob.bound_box]
    c = sum(bb, Vector()) / 8
    zmin = min(v.z for v in bb)
    ob.data.transform(Matrix.Translation((-c.x, -c.y, -zmin)))
    ob.modifiers.new('sub', 'SUBSURF').render_levels = 1
    ob.modifiers['sub'].levels = 1
    smooth(ob, weighted=False)
    return ob


def soft_box(name, x0, y0, z0, x1, y1, z1, mat, r=0.04, res=0.03, puff=0.008, seed=1):
    """Тапациран дел (основа, потпирач): заоблен, малку надуен и нерамен."""
    w, d, h = x1 - x0, y1 - y0, z1 - z0
    me = grid_box(w, d, h, res, min(r, 0.45 * min(w, d, h)))
    box_uv(me)
    ob = new_object(name, me, mat)
    ob.location = P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    for v in me.vertices:
        c = v.co
        fx, fy, fz = (1 - min(1, abs(2 * t / s)) ** 4 for t, s in ((c.x, w), (c.y, d), (c.z, h)))
        amt = puff * (fx * fy + fy * fz + fx * fz) / 1.5
        v.co += v.normal * amt
    tex = bpy.data.textures.new(name, 'CLOUDS')
    tex.noise_scale = 0.16
    dm = ob.modifiers.new('n', 'DISPLACE')
    dm.texture, dm.strength, dm.texture_coords, dm.mid_level = tex, 0.007, 'GLOBAL', 0.5
    ob.modifiers.new('sub', 'SUBSURF').render_levels = 1
    return smooth(ob, weighted=False)


# ------------------------------------------------------------------ модели од Poly Haven

_lib = {}


def asset(aid, x, y, z=0.0, rot=0.0, scale=1.0, only=None, center=True):
    """Постави модел: основа на висина z, центар на (x, y), ротација во степени (надесно на планот)."""
    if (aid, only) not in _lib:
        f = os.path.join(ASSETS, 'models', aid, aid + '.blend')
        with bpy.data.libraries.load(f, link=False) as (src, dst):
            dst.objects = list(src.objects)
        obs = [o for o in dst.objects if o and o.type in {'MESH', 'CURVE'} and (only is None or only in o.name)]
        # само LOD0, ако моделот има повеќе нивоа
        if any('LOD0' in o.name for o in obs):
            obs = [o for o in obs if 'LOD0' in o.name]
        _lib[(aid, only)] = obs
    src = _lib[(aid, only)]
    root = link(bpy.data.objects.new(aid, None))
    copies = []
    for o in src:
        c = o.copy()
        link(c)
        copies.append(c)
    bpy.context.view_layer.update()
    pts = [c.matrix_world @ Vector(v) for c in copies for v in c.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    base = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)) if center else Vector((0, 0, lo.z))
    for c in copies:
        mw = c.matrix_world.copy()
        c.parent = None
        c.matrix_world = Matrix.Translation(-base) @ mw
        mb = c.matrix_world.copy()
        c.parent = root
        c.matrix_parent_inverse = Matrix.Identity(4)
        c.matrix_basis = mb
    root.location = P(x, y, z)
    root.rotation_euler = (0, 0, -math.radians(rot))
    root.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    root['size'] = list(hi - lo)
    return root


def children(root):
    return [o for o in bpy.data.objects if o.parent == root]


def retone(root, gain=1.0, tint=(1, 1, 1), sat=1.0):
    """Посветли / обој модел од библиотеката, без да се изгуби неговата текстура."""
    done = set()
    for o in children(root):
        for sl in o.material_slots:
            if not sl.material or sl.material.name in done:
                continue
            m = sl.material.copy()
            sl.link = 'OBJECT'
            sl.material = m
            done.add(m.name)
            t = m.node_tree
            for b in [n for n in t.nodes if n.type == 'BSDF_PRINCIPLED']:
                s = b.inputs['Base Color']
                if not s.links:
                    continue
                src = s.links[0].from_socket
                h = t.nodes.new('ShaderNodeHueSaturation')
                h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = sat, gain
                mx = t.nodes.new('ShaderNodeMix')
                mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
                mx.inputs[0].default_value = 1
                mx.inputs[7].default_value = (*tint, 1)
                t.links.new(src, h.inputs['Color'])
                t.links.new(h.outputs[0], mx.inputs[6])
                t.links.new(mx.outputs[2], s)
    return root


# ------------------------------------------------------------------ светла

def area(name, x, y, z, sx, sy, watts, kelvin=3000, rot=(0, 0, 0), portal=False, spread=180):
    li = bpy.data.lights.new(name, 'AREA')
    li.shape, li.size, li.size_y = 'RECTANGLE', sx, sy
    li.energy = watts
    li.spread = math.radians(spread)
    if not portal:
        li.use_temperature = True
        li.temperature = kelvin
    ob = link(bpy.data.objects.new(name, li))
    ob.location = P(x, y, z)
    ob.rotation_euler = rot
    if portal:
        li.cycles.is_portal = True
    ob.visible_camera = False
    return ob


def bulb(name, x, y, z, watts, kelvin=2800, radius=0.03):
    li = bpy.data.lights.new(name, 'POINT')
    li.energy, li.shadow_soft_size = watts, radius
    li.use_temperature = True
    li.temperature = kelvin
    ob = link(bpy.data.objects.new(name, li))
    ob.location = P(x, y, z)
    ob.visible_camera = False
    return ob


def load_plan(t):
    with open(os.path.join(BUILD, f'plan-{t}.json')) as f:
        return json.load(f)
