"""Кеј Резиденс: мебел моделиран од нула, во вистински мерки (план-координати)."""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import kej as K
from kej import P, box, cushion, lathe, leg, plain, pbr, soft_box, srgb, tube


# ------------------------------------------------------------------ материјали на станот

def oak(name='oak', color='#c9a377', **kw):
    return pbr(name, 'oak_veneer_01', 1.4, color=color, tint_mix=0.85, rough=None, rough_mul=0.95, normal=0.5, vary=0.05, **kw)


def oak_fine():
    return pbr('oak_fine', 'oak_veneer_05', 1.0, color='#c9ab86', tint_mix=0.92, rot90=True, stretch=2.0, normal=0.4, vary=0.06)


def linen(name, color, size=0.27, **kw):
    kw.setdefault('sheen', 0.25)
    kw.setdefault('normal', 1.0)
    return pbr(name, 'rough_linen', size, color=color, contrast=kw.pop('contrast', 1.6), **kw)


def black():
    return plain('black_metal', '#161616', 0.42, 0.0, bump=0.15, bump_scale=900, smudge=0.06)


def steel():
    return plain('steel', '#c9c9c7', 0.27, 1.0, smudge=0.07)


def white_paint():
    return plain('white_lacquer', '#efece6', 0.38, bump=0.05, smudge=0.05)


# ------------------------------------------------------------------ дневна

def sofa(x0, y0, w, d, seed=3):
    """Софа покрај десниот ѕид, гледа налево (кон ТВ). w по x (длабочина), d по y (должина)."""
    f = linen('sofa_linen', '#c9bdab', .42, normal=2.2, contrast=2.6)
    x1, y1 = x0 + w, y0 + d
    wood = oak()
    for lx in (x0 + 0.09, x1 - 0.09):
        for ly in (y0 + 0.12, y1 - 0.12):
            leg('sofa_leg', (lx, ly, 0.13), (lx + (-0.015 if lx < x0 + .5 else 0.015), ly, 0.0), 0.021, 0.014, wood)
    arm = 0.17
    soft_box('sofa_base', x0 + 0.03, y0 + 0.02, 0.12, x1, y1 - 0.02, 0.29, f, r=0.03, puff=0.004)
    soft_box('sofa_arm', x0 + 0.01, y0, 0.125, x1, y0 + arm, 0.60, f, r=0.055, puff=0.012, seed=1)
    soft_box('sofa_arm', x0 + 0.01, y1 - arm, 0.125, x1, y1, 0.60, f, r=0.055, puff=0.012, seed=2)
    soft_box('sofa_back', x1 - 0.2, y0 + arm - 0.01, 0.2, x1, y1 - arm + 0.01, 0.74, f, r=0.06, puff=0.01)
    n, inner = 2, d - 2 * arm
    cw = inner / n
    for i in range(n):
        cy = y0 + arm + cw * (i + 0.5)
        sd = 0.72
        c = cushion('seat', sd, cw - 0.012, 0.14, f, pressure=0.33, r=0.045, seed=seed + i)
        c.location = P(x0 + sd / 2 + 0.0, cy, 0.285)
        b = cushion('backc', cw - 0.03, 0.44, 0.13, f, pressure=0.42, r=0.05, seed=seed + 10 + i)
        # исправи ја: долгата страна по y на планот, малку навалена наназад
        b.matrix_world = (Matrix.Translation(P(x1 - 0.23, cy + 0.004 * (i - .5), 0.45))
                          @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Rotation(math.radians(76 + 2 * i), 4, 'X')
                          @ Matrix.Translation((0, 0.2, 0)))
    # украсни перници: различни бои, наслонети и не совршено порамнети
    def throw(cx, cy, s, mat, lean, turn, seed_):
        t = cushion('throw', s, s, 0.05, mat, pressure=0.62, res=0.018, r=0.02, seed=seed_, shrink=-0.05)
        t.matrix_world = (Matrix.Translation(P(cx, cy, 0.455)) @ Matrix.Rotation(math.radians(90 + turn), 4, 'Z')
                          @ Matrix.Rotation(math.radians(lean), 4, 'X') @ Matrix.Translation((0, s / 2, 0)))
    throw(x1 - 0.42, y0 + arm + 0.25, 0.46, pbr('teddy_cushion', 'curly_teddy_natural', 0.33, color='#e4d8c6', sheen=0.4), 66, 14, 21)
    throw(x1 - 0.55, y0 + arm + 0.42, 0.40, linen('rust_linen', '#a5654a'), 60, -6, 22)
    throw(x1 - 0.42, y1 - arm - 0.25, 0.46, linen('sage_linen', '#8b9479'), 67, -12, 23)
    return x0, y0, x1, y1


def blanket(x_front, y_mid, z_top, colliders, mat):
    """Ќебе фрлено преку потпирачот: вистинска симулација на ткаенина."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=27, y_segments=60, size=0.5)
    me = bpy.data.meshes.new('blanket')
    bm.to_mesh(me)
    bm.free()
    uv = me.uv_layers.new(name='UVMap')
    for i, l in enumerate(me.loops):
        c = me.vertices[l.vertex_index].co
        uv.data[i].uv = (c.x * 1.1, c.y * 0.55)
    ob = K.new_object('blanket', me, mat)
    me.transform(Matrix.Diagonal((0.55, 1.25, 1, 1)))         # 0.55 × 1.25 m, преклопено
    q = random.Random(4)
    for v in me.vertices:
        v.co.z += 0.03 * math.sin(v.co.x * 19 + 1.3 * v.co.y * 5) + q.uniform(-.002, .002)
        v.co.x += 0.03 * math.sin(v.co.y * 7)
    ob.location = P(x_front, y_mid, z_top)
    ob.rotation_euler = (0, 0, math.radians(7))
    K.activate(ob)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    K.simulate(ob, 55, colliders=colliders, mass=0.35, tension_stiffness=12, compression_stiffness=12,
               shear_stiffness=5, bending_stiffness=0.6, air_damping=1.5, self_collision=True)
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = 0.007, 1
    ob.modifiers.new('sub', 'SUBSURF').render_levels = 1
    return K.smooth(ob, weighted=False)


def chair(cx, cy, rot, mat, seed=0):
    """Трпезариски стол: тапацирано седиште, заоблен потпирач, дабови ногарки. rot=0 гледа нагоре (кон прозорецот)."""
    wood = oak()
    made = []
    s = cushion('chair_seat', 0.46, 0.45, 0.055, mat, pressure=0.22, res=0.02, r=0.024, seed=seed)
    for v in s.data.vertices:                                  # заобли го седиштето во основа
        k = max(0, (abs(v.co.x) / .23) ** 3 * (abs(v.co.y) / .225) ** 3)
        v.co.x *= 1 - 0.12 * k
        v.co.y *= 1 - 0.12 * k
    s.location = (0, 0, 0.415)
    made.append(s)
    # потпирач: закривена плоча околу седиштето
    me = K.grid_box(0.62, 0.05, 0.27, 0.018, 0.024)
    K.box_uv(me)
    b = K.new_object('chair_back', me, mat)
    for v in me.vertices:
        a = v.co.x / 0.27
        rad = 0.245 + v.co.y + 0.012 * (1 - (2 * v.co.z / .27) ** 2) * (1 if v.co.y > 0 else -1) * .6
        drop = 0.05 * (abs(v.co.x) / .31) ** 2.2
        z = v.co.z * (1 - 0.35 * (abs(v.co.x) / .31) ** 2) - drop
        lean = (v.co.z + .135) * 0.16
        v.co = Vector((rad * math.sin(a), -(rad + lean) * math.cos(a) + 0.02, z))
    b.location = (0, 0, 0.66)
    b.modifiers.new('sub', 'SUBSURF').render_levels = 1
    K.smooth(b, weighted=False)
    made.append(b)
    for sx in (-1, 1):
        made.append(leg('chair_leg', (sx * .17, -.16, .425), (sx * .205, -.2, 0), .0165, .0105, wood))
        made.append(leg('chair_leg', (sx * .165, .16, .425), (sx * .20, .215, 0), .0165, .0105, wood))
        made.append(tube('chair_rod', [(sx * .15, .17, .425), (sx * .165, .215, .56), (sx * .17, .235, .66)], .009, wood))
    made.append(box('chair_rail', -.17, -.17, .392, .17, .17, .417, wood, r=.004, grain='x'))
    root = K.link(bpy.data.objects.new('chair', None))
    for o in made:
        o.parent = root
    root.location = P(cx, cy)
    root.rotation_euler = (0, 0, -math.radians(rot))
    return root


def dining_table(x0, y0, w, d, h=0.74):
    t = oak_fine()
    bm = bmesh.new()
    r, th = 0.05, 0.026
    pts = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(9):
            a = math.radians(a0 + i * 11.25)
            pts.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), 0)))
    f = bm.faces.new(pts)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, th))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if any(len(fc.verts) > 8 for fc in e.link_faces)], offset=0.005, segments=3, affect='EDGES')
    me = bpy.data.meshes.new('table_top')
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    K.box_uv(me, 'x')
    ob = K.new_object('table_top', me, t)
    ob.location = P(x0 + w / 2, y0 + d / 2, h - th)
    K.smooth(ob)
    wood = oak()
    for sx in (0, 1):
        for sy in (0, 1):
            tx, ty = x0 + (w - .16 if sx else .16), y0 + (d - .13 if sy else .13)
            leg('table_leg', (tx, ty, h - th), (tx + (.07 if sx else -.07), ty + (.05 if sy else -.05), 0), .027, .015, wood)
    box('table_apron', x0 + .14, y0 + .12, h - .085, x0 + w - .14, y0 + .14, h - th, wood, grain='x')
    box('table_apron', x0 + .14, y0 + d - .14, h - .085, x0 + w - .14, y0 + d - .12, h - th, wood, grain='x')


def curtain(x0, x1, y, z0, z1, mat, folds, seed, depth=0.045):
    """Проѕирна завеса со неправилни набори, малку пошироки при дното."""
    q = random.Random(seed)
    nx, nz = folds * 26, 40
    ph = [q.uniform(-.5, .5) for _ in range(folds + 2)]
    am = [q.uniform(.6, 1.15) for _ in range(folds + 2)]
    bm = bmesh.new()
    rows = []
    for k in range(nz + 1):
        t = k / nz                                            # 0 = горе
        row = []
        for i in range(nx + 1):
            u = i / nx * folds
            j = int(u)
            fr = u - j
            s = fr * fr * (3 - 2 * fr)
            a = am[j] * (1 - s) + am[j + 1] * s
            p = ph[j] * (1 - s) + ph[j + 1] * s
            wave = math.sin(2 * math.pi * u + p * (0.5 + t))
            wave = math.copysign(abs(wave) ** 0.8, wave)
            amp = depth * a * (0.55 + 0.45 * min(1, t * 3)) * (1 + .15 * math.sin(3 * t + j))
            x = x0 + (x1 - x0) * (i / nx) + 0.012 * math.sin(2 * math.pi * u * 2 + p) * t + 0.01 * math.sin(4 * t + p * 6)
            row.append(bm.verts.new(P(x, y + amp * wave + .006 * math.sin(9 * t + p * 9), z1 + (z0 - z1) * t)))
        rows.append(row)
    uvl = bm.loops.layers.uv.new('UVMap')
    for k in range(nz):
        for i in range(nx):
            f = bm.faces.new((rows[k][i], rows[k + 1][i], rows[k + 1][i + 1], rows[k][i + 1]))
            for lp, (uu, vv) in zip(f.loops, ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k))):
                lp[uvl].uv = (uu / 26 * .19, vv / nz * (z1 - z0))
    me = bpy.data.meshes.new('curtain')
    bm.to_mesh(me)
    bm.free()
    ob = K.new_object('curtain', me, mat)
    ob.modifiers.new('sub', 'SUBSURF').render_levels = 1
    return K.smooth(ob, weighted=False)


def sheer():
    """Тенок лен: дел од светлината минува директно, дел се расејува."""
    if 'sheer' in K._mats:
        return K._mats['sheer']
    n = K.Nodes('sheer')
    uv = n.add('ShaderNodeUVMap').outputs[0]
    mp = n.add('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / .27, 1 / .27, 1)
    n.link(uv, mp.inputs[0])
    t = n.add('ShaderNodeTexImage', image=K.load_img(K.tex_path('rough_linen', 'Diffuse')))
    n.link(mp.outputs[0], t.inputs[0])
    bw = n.add('ShaderNodeRGBToBW')
    n.link(t.outputs[0], bw.inputs[0])
    thread = n.math('DIVIDE', bw.outputs[0], K.img_mean(K.tex_path('rough_linen', 'Diffuse')))
    c = (.90, .885, .85, 1)
    df, tl, tp = n.add('ShaderNodeBsdfDiffuse'), n.add('ShaderNodeBsdfTranslucent'), n.add('ShaderNodeBsdfTransparent')
    df.inputs[0].default_value = tl.inputs[0].default_value = c
    a, b = n.add('ShaderNodeMixShader'), n.add('ShaderNodeMixShader')
    a.inputs[0].default_value = 0.55
    n.link(df.outputs[0], a.inputs[1])
    n.link(tl.outputs[0], a.inputs[2])
    # под агол ткаенината е погуста
    lw = n.add('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.35
    op = n.math('ADD', n.math('MULTIPLY', thread, 0.50), n.math('MULTIPLY', lw.outputs[1], 0.5), clamp=True)
    n.link(op, b.inputs[0])
    n.link(tp.outputs[0], b.inputs[1])
    n.link(a.outputs[0], b.inputs[2])
    n.link(b.outputs[0], n.out.inputs[0])
    K._mats['sheer'] = n.mat
    return n.mat


def rug(x0, y0, w, d):
    """Волнен тепих: нерамна површина + кратки влакна, за работ да не биде рамна линија."""
    mat = pbr('rug_wool', 'curly_teddy_natural', 0.5, color='#e9e0d1', contrast=1.1, normal=1.3, sheen=0.3)
    me = K.grid_box(w, d, 0.016, 0.02, 0.007)
    K.box_uv(me)
    ob = K.new_object('rug', me, mat)
    ob.location = P(x0 + w / 2, y0 + d / 2, 0.008)
    ob.rotation_euler = (0, 0, math.radians(0.6))
    K.smooth(ob, weighted=False)
    vg = ob.vertex_groups.new(name='top')
    vg.add([v.index for v in me.vertices if v.co.z > 0.003], 1.0, 'REPLACE')
    hair = plain('rug_hair', '#f0e9dd', 0.95, sheen=0.3)
    me.materials.append(hair)
    ps = ob.modifiers.new('pile', 'PARTICLE_SYSTEM').particle_system
    ps.vertex_group_density = 'top'
    s = ps.settings
    s.type, s.count, s.hair_length = 'HAIR', 26000, 0.011
    s.hair_step, s.render_step, s.display_step = 3, 3, 2
    s.child_type, s.rendered_child_count = 'INTERPOLATED', 13
    s.child_length = 1
    s.roughness_1, s.roughness_1_size = 0.004, 0.02
    s.roughness_2 = 0.006
    s.clump_factor = 0.55
    s.brownian_factor = 0.006
    s.material = 2
    s.root_radius, s.tip_radius, s.radius_scale = 0.09, 0.05, 0.0165
    return ob


def tv(x, yc, zc, w=1.45, h=0.83):
    scr = plain('screen', '#040405', 0.09, spec=0.6, smudge=0.025)
    box('tv_body', x + .02, yc - w / 2, zc - h / 2, x + .045, yc + w / 2, zc + h / 2, black(), r=.003)
    box('tv_screen', x + .044, yc - w / 2 + .006, zc - h / 2 + .012, x + .0465, yc + w / 2 - .006, zc + h / 2 - .006, scr, r=.0008)
    box('tv_mount', x, yc - .25, zc - .2, x + .025, yc + .25, zc + .2, black())


def frame(xw, yc, zc, w, h, image, side=-1, wood=None):
    """Врамена графика на ѕид x = xw (side = -1: гледа налево)."""
    wood = wood or oak()
    t, dp = .018, .024
    X = lambda a: xw + side * a
    lo, hi = sorted((X(0), X(dp)))
    for a in ((yc - w / 2, zc - h / 2, yc - w / 2 + t, zc + h / 2, 'z'), (yc + w / 2 - t, zc - h / 2, yc + w / 2, zc + h / 2, 'z'),
              (yc - w / 2 + t, zc - h / 2, yc + w / 2 - t, zc - h / 2 + t, 'y'), (yc - w / 2 + t, zc + h / 2 - t, yc + w / 2 - t, zc + h / 2, 'y')):
        box('frame', lo, a[0], a[1], hi, a[2], a[3], wood, r=.0015, grain=a[4])
    # хартија
    me = bpy.data.meshes.new('print')
    y0, y1, z0, z1 = yc - w / 2 + t, yc + w / 2 - t, zc - h / 2 + t, zc + h / 2 - t
    me.from_pydata([P(X(.012), y, z) for y, z in ((y0, z0), (y1, z0), (y1, z1), (y0, z1))], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    # гледано од собата кон десниот ѕид: y расте надесно
    for l, c in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1)) if side < 0 else ((1, 0), (0, 0), (0, 1), (1, 1))):
        l.uv = c
    n = K.Nodes('print')
    im = n.add('ShaderNodeTexImage', image=K.load_img(image))
    n.link(n.add('ShaderNodeUVMap').outputs[0], im.inputs[0])
    n.principled(**{'Base Color': im.outputs[0], 'Roughness': .85})
    K.new_object('print', me, n.mat)
    g = bpy.data.meshes.new('frame_glass')
    g.from_pydata([P(X(.018), y, z) for y, z in ((y0, z0), (y1, z0), (y1, z1), (y0, z1))], [], [(0, 1, 2, 3)])
    K.new_object('frame_glass', g, K.glass_pane())


def floor_lamp(cx, cy):
    b = black()
    lathe('lamp_base', [(0, 0), (.135, 0), (.14, .004), (.14, .014), (.134, .02), (.012, .022), (.009, .03)], b, cx, cy, 0)
    tube('lamp_pole', [(cx, cy, .02), (cx, cy, 1.42)], .008, b)
    sh = K.Nodes('lampshade')
    col = (.86, .78, .66, 1)
    d, t = sh.add('ShaderNodeBsdfDiffuse'), sh.add('ShaderNodeBsdfTranslucent')
    d.inputs[0].default_value = t.inputs[0].default_value = col
    m = sh.add('ShaderNodeMixShader')
    m.inputs[0].default_value = .5
    sh.link(d.outputs[0], m.inputs[1])
    sh.link(t.outputs[0], m.inputs[2])
    bp = sh.add('ShaderNodeBump')
    bp.inputs['Strength'].default_value = .4
    bp.inputs['Distance'].default_value = .001
    sh.link(sh.noise(380, 2), bp.inputs['Height'])
    sh.link(bp.outputs[0], d.inputs['Normal'])
    sh.link(m.outputs[0], sh.out.inputs[0])
    o = lathe('lamp_shade', [(.20, 1.30), (.165, 1.60)], sh.mat, cx, cy, 0)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = .0015
    for r, z in ((.2, 1.30), (.165, 1.60)):
        tube('shade_ring', [(cx + r * math.cos(a), cy + r * math.sin(a), z) for a in [i * math.pi / 12 for i in range(25)]], .0022, sh.mat, res=3)
    lathe('lamp_bulb', [(0, 1.40), (.02, 1.405), (.03, 1.43), (.028, 1.455), (.013, 1.485), (0, 1.49)], K.emitter('bulb_e', 2700, 30), cx, cy, 0)
    K.bulb('lamp_light', cx, cy, 1.45, 14, 2700, .035)


def mug(x, y, z, mat, r=.041, h=.092):
    lathe('mug', [(0, 0), (r * .8, 0), (r * .95, .006), (r, .02), (r, h - .002), (r - .0015, h), (r - .004, h - .003), (r - .004, .012), (0, .008)], mat, x, y, z)
    tube('mug_h', [(x + r - .003, y, z + h * .8), (x + r + .024, y, z + h * .72), (x + r + .024, y, z + h * .34), (x + r - .003, y, z + h * .22)], .0046, mat)
    lathe('coffee', [(0, 0), (r - .0045, 0)], plain('coffee', '#2a160b', .08), x, y, z + h * .8)


def book(x, y, z, w, d, h, color, rot=0):
    """Книга со корици и страници."""
    cov = plain('book_' + color, color, .55, bump=.3, bump_scale=1200)
    pg = plain('pages', '#e9e2d3', .9)
    root = K.link(bpy.data.objects.new('book', None))
    for a in ((-w / 2, -d / 2, 0, w / 2, d / 2, .0022, cov), (-w / 2, -d / 2, h - .0022, w / 2, d / 2, h, cov),
              (-w / 2, -d / 2, 0, -w / 2 + .0022, d / 2, h, cov), (-w / 2 + .002, -d / 2 + .003, .002, w / 2 - .003, d / 2 - .003, h - .002, pg)):
        o = box('book', *a, r=.0006)
        o.parent = root
    root.location = P(x, y, z)
    root.rotation_euler = (0, 0, -math.radians(rot))
    return h


def branches(x, y, z, n=9, seed=5, height=.55):
    """Гранчиња со лисја (еукалиптус) во вазна."""
    q = random.Random(seed)
    stem = plain('stem', '#5f5a41', .7)
    nl = K.Nodes('euc_leaf')
    base = nl.mix(nl.add('ShaderNodeObjectInfo').outputs['Random'], srgb('#6d7c66'), srgb('#93a087'))
    pr = nl.principled(**{'Base Color': base, 'Roughness': .55})
    tr = nl.add('ShaderNodeBsdfTranslucent')
    nl.link(base, tr.inputs[0])
    mx = nl.add('ShaderNodeMixShader')
    mx.inputs[0].default_value = .3
    nl.link(pr.outputs[0], mx.inputs[1])
    nl.link(tr.outputs[0], mx.inputs[2])
    nl.link(mx.outputs[0], nl.out.inputs[0])
    lm = bpy.data.meshes.new('leaf')
    vs, fs, N = [], [], 7
    for i in range(N + 1):
        t = i / N
        hw = .5 * math.sin(math.pi * min(1, t * .93 + .05)) ** .7
        bend = -.12 * t * t
        vs += [(-hw * .8, t, bend + .1 * hw), (0, t, bend), (hw * .8, t, bend + .1 * hw)]
        if i:
            a = 3 * (i - 1)
            fs += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
    lm.from_pydata(vs, [], fs)
    lm.materials.append(nl.mat)
    for k in range(n):
        az, out = q.uniform(0, 2 * math.pi), q.uniform(.08, .27)
        hgt = height * q.uniform(.75, 1.1)
        pts = []
        for i in range(6):
            t = i / 5
            pts.append((x + math.cos(az) * out * t ** 1.7 + q.uniform(-.008, .008), y + math.sin(az) * out * t ** 1.7 + q.uniform(-.008, .008), z + hgt * t))
        tube('stem', pts, .0019, stem, res=3, taper=[1, .95, .85, .7, .55, .3])
        for j in range(17):
            t = .3 + .7 * j / 17
            i = min(4, int(t * 5))
            f = t * 5 - i
            p = [pts[i][c] * (1 - f) + pts[i + 1][c] * f for c in range(3)]
            o = K.link(bpy.data.objects.new('leaf', lm))
            sz = q.uniform(.024, .042) * (1.15 - .4 * t)
            o.location = P(*p)
            o.scale = (sz, sz * 1.25, sz)
            o.rotation_euler = (q.uniform(.1, 1.0), q.uniform(-.5, .5), j * 2.4 + q.uniform(-.5, .5))


# ------------------------------------------------------------------ кујна

def kitchen(x0, y0, x1, y1, xt, ceil):
    """Кујна по долниот ѕид (y1): долни елементи x0..xt, високи xt..x1. Лицето гледа кон y0 (кон прозорецот)."""
    greige = plain('kitchen_front', '#b9b2a3', .46, bump=.06, bump_scale=700, smudge=.05)
    body = plain('kitchen_body', '#d9d5cc', .5)
    tall = oak_fine()
    blk = black()
    stone = K.Nodes('quartz')
    n1 = stone.noise(6, 8, .62)
    n2 = stone.noise(420, 2, .6)
    vein = stone.ramp(n1, [(.42, .74), (.5, .70), (.55, .76)])
    speck = stone.ramp(n2, [(.30, .66), (.42, 1.0)])
    c = stone.mix(1.0, vein, speck, 'MULTIPLY')
    stone.principled(**{'Base Color': stone.mix(1.0, c, (1, .975, .94), 'MULTIPLY'), 'Roughness': .24})
    stone = stone.mat
    F = y0 + .02                                              # лице на вратите
    gap = .0018
    # долни елементи
    box('plinth', x0 + .01, y0 + .07, .001, x1 - .003, y0 + .085, .1, blk)
    box('carcass', x0, F, .1, xt, y1, .855, body)
    box('end_panel', x0 - .018, y0, .001, x0, y1 - .003, .86, greige)

    def handle(xa, xb, z, vertical=False):
        """Тенка црна рачка на горниот раб на фронтот."""
        if vertical:
            box('handle', xa, y0 - .026, z, xa + .011, y0 - .016, z + xb, blk, r=.003)
            for zz in (z + .03, z + xb - .03):
                box('handle_p', xa + .001, y0 - .018, zz - .005, xa + .010, y0 + .002, zz + .005, blk, r=.001)
        else:
            m, l = (xa + xb) / 2, min(.32, (xb - xa) * .55)
            box('handle', m - l / 2, y0 - .026, z, m + l / 2, y0 - .016, z + .011, blk, r=.003)
            for xx in (m - l / 2 + .03, m + l / 2 - .03):
                box('handle_p', xx - .005, y0 - .018, z + .001, xx + .005, y0 + .002, z + .010, blk, r=.001)

    def front(xa, xb, za, zb, mat=greige, h=True, g='x'):
        box('front', xa + gap, y0, za + gap, xb - gap, F, zb - gap, mat, r=.0016, grain=g)
        if h:
            handle(xa, xb, zb - .055)
    X = x0
    for w, kind in ((.6, 'drawers'), (.6, 'door'), (.8, 'sink'), (.6, 'drawers'), (.6, 'oven'), (.4, 'door')):
        if kind == 'drawers':
            for za, zb in ((.1, .40), (.40, .68), (.68, .855)):
                front(X, X + w, za, zb)
        elif kind == 'door':
            front(X, X + w, .1, .855)
        elif kind == 'sink':
            front(X, X + w / 2, .1, .855)
            front(X + w / 2, X + w, .1, .855)
            sx = X + w / 2
        elif kind == 'oven':
            ox = X
        X += w
    # рерна
    og = plain('oven_glass', '#08080a', .06, spec=.6, smudge=.03)
    box('oven_panel', ox + gap, y0 - .002, .735, ox + .6 - gap, F, .853, og, r=.002)
    box('oven_door', ox + gap, y0 - .004, .262, ox + .6 - gap, F, .73, og, r=.004)
    box('oven_under', ox + gap, y0, .1, ox + .6 - gap, F, .258, greige)
    tube('oven_handle', [(ox + .06, y0 - .048, .69), (ox + .54, y0 - .048, .69)], .0085, steel())
    for a in (.09, .51):
        tube('oven_hp', [(ox + a, y0 - .048, .69), (ox + a, y0 + .002, .69)], .0055, steel())
    for a in (.13, .47):
        k = lathe('knob', [(0, .024), (.019, .024), (.021, .021), (.0215, .004), (.024, 0)], steel(), 0, 0, 0, 48)
        k.matrix_world = Matrix.Translation(P(ox + a, y0 - .002, .794)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
    box('oven_disp', ox + .24, y0 - .0026, .777, ox + .36, y0 - .0015, .811, K.emitter('disp', 6500, .25), r=0)
    # работна плоча со отвор за мијалник
    top = box('worktop', x0 - .02, y0 - .018, .86, xt, y1, .9, stone, r=.0025, seg=3)
    cut = box('cut', sx - .25, y0 + .09, .8, sx + .25, y0 + .49, 1, stone, r=.03, seg=5)
    bo = top.modifiers.new('b', 'BOOLEAN')
    bo.object, bo.operation, bo.solver = cut, 'DIFFERENCE', 'EXACT'
    top.modifiers.move(1, 0)
    K.apply_modifiers(top)
    top.data.polygons.foreach_set('use_smooth', [False] * len(top.data.polygons))
    bpy.data.objects.remove(cut)
    st = steel()
    basin = box('sink', sx - .262, y0 + .078, .67, sx + .262, y0 + .502, .872, st, r=.035, seg=6)
    bm = bmesh.new()
    bm.from_mesh(basin.data)
    zt = max(v.co.z for v in bm.verts)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > zt - .036], context='FACES')
    bm.to_mesh(basin.data)
    bm.free()
    basin.modifiers.clear()
    so = basin.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = .0015, -1
    lathe('drain', [(0, .002), (.02, .0025), (.038, .004), (.042, .001)], st, sx, y0 + .3, .6725)
    tap = plain('tap_black', '#1b1b1b', .33, smudge=.05)
    lathe('tap_base', [(0, 0), (.026, 0), (.026, .006), (.02, .01), (.018, .06), (0, .06)], tap, sx, y0 + .53, .9)
    tube('tap', [(sx, y0 + .53, .95), (sx, y0 + .53, 1.18), (sx, y0 + .505, 1.25), (sx, y0 + .44, 1.285), (sx, y0 + .37, 1.25), (sx, y0 + .345, 1.18), (sx, y0 + .343, 1.13)], .0115, tap)
    tube('tap_lever', [(sx + .015, y0 + .53, .945), (sx + .075, y0 + .525, .965)], .005, tap)
    # плоча за готвење
    hob = box('hob', ox + .01, y0 + .05, .9, ox + .59, y0 + .55, .906, og, r=.002)
    ring = plain('hob_ring', '#4a4a4c', .3)
    for hx, hy, r in ((.16, .15, .09), (.16, .38, .075), (.43, .15, .075), (.43, .38, .1)):
        lathe('ring', [(r, 0), (r + .0015, 0)], ring, ox + hx, y0 + .05 + hy, .9063, 96)
    # плочки меѓу елементите: секоја малку поинаку навалена, како рачно редени
    grout = plain('grout', '#cfc8bb', .9)
    box('grout', x0, y1 - .004, .899, xt - .019, y1, 1.46, grout, r=0)
    tl = K.Nodes('tile')
    rnd = tl.add('ShaderNodeAttribute', attribute_name='tone').outputs['Fac']
    tb = tl.add('ShaderNodeBump')
    tb.inputs['Strength'].default_value, tb.inputs['Distance'].default_value = .35, .002
    tl.link(tl.noise(16, 2), tb.inputs['Height'])
    pt = tl.principled(**{'Base Color': tl.mix(rnd, srgb('#e6dfd2'), srgb('#f1ece2')), 'Roughness': .13})
    tl.link(tb.outputs[0], pt.inputs['Normal'])
    q = random.Random(11)
    bm = bmesh.new()
    lay = bm.faces.layers.float.new('tone')
    tw, th, g = .065, .2, .0022
    nx = int((xt - x0) / tw) + 1
    for row in range(3):
        for i in range(nx):
            a, b = x0 + i * tw + g / 2, min(xt, x0 + (i + 1) * tw - g / 2)
            z0, z1 = .9 + row * th + g / 2, min(1.46, .9 + (row + 1) * th - g / 2)
            if b - a < .008 or z1 - z0 < .01:
                continue
            nb = len(bm.faces)
            r = bmesh.ops.create_cube(bm, size=1)
            bmesh.ops.scale(bm, vec=(b - a, .008, z1 - z0), verts=r['verts'])
            es = list({e for v in r['verts'] for e in v.link_edges})
            bv = bmesh.ops.bevel(bm, geom=es, offset=.0016, segments=2, affect='EDGES')
            vs = {v for f in bv['faces'] for v in f.verts}
            rot = Matrix.Rotation(q.gauss(0, .0055), 4, 'Z') @ Matrix.Rotation(q.gauss(0, .0035), 4, 'X')
            bmesh.ops.transform(bm, matrix=Matrix.Translation(P((a + b) / 2, y1 - .0075, (z0 + z1) / 2)) @ rot, verts=list(vs))
            tn = q.random()
            for f in {f for v in vs for f in v.link_faces}:
                f[lay] = tn
    me = bpy.data.meshes.new('tiles')
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    K.smooth(K.new_object('tiles', me, tl.mat))
    # горни елементи + вграден аспиратор
    zu0, zu1, uf = 1.46, 2.3, y1 - .36
    box('upper_carcass', x0, uf + .02, zu0, xt - .019, y1, zu1, body)
    X = x0
    for w in (.6, .6, .4, .4, .6, .6, .4):
        box('upper', X + gap, uf, zu0 - .012 + gap, X + w - gap, uf + .02, zu1 - gap, greige, r=.0016)
        X += w
    box('upper_side', x0 - .018, uf, zu0 - .012, x0, y1, zu1, greige)
    box('hood', ox + .04, uf + .05, zu0 - .008, ox + .56, y1 - .05, zu0 + .002, st, r=.001)
    box('led_profile', x0 + .05, uf + .06, zu0 - .006, xt - .05, uf + .075, zu0 + .001, K.emitter('led', 3900, 3.2), r=0)
    K.area('led_light', (x0 + xt) / 2, uf + .07, zu0 - .012, xt - x0 - .1, .012, 9, 3000)
    # високи елементи: фрижидер и остава
    box('tall_carcass', xt, F, .1, x1, y1, zu1, body)
    box('tall_side', xt - .018, y0, .9, xt, y1, zu1, tall)
    mid = (xt + x1) / 2
    for a, b, hx in ((xt, mid, mid - .045), (mid, x1 - .02, mid + .034)):
        for za, zb in ((.1, .86), (.86, zu1)):
            box('tall_front', a + gap, y0, za + gap, b - gap, F, zb - gap, tall, r=.0016)
        handle(hx, .42, 1.0, vertical=True)
        handle(hx, .22, .60, vertical=True)
    box('tall_filler', x1 - .02, y0 + .003, .1, x1, F, zu1, tall)
    box('filler_top', x0 - .018, uf + .012, zu1, xt - .018, y1, ceil, plain('wall_filler', '#ece7de', .85))
    box('filler_top2', xt - .018, y0 + .012, zu1, x1, y1, ceil, plain('wall_filler', '#ece7de', .85))
    return dict(sx=sx, ox=ox, ztop=.9)
