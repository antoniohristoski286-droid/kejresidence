"""Обликот на станот за одењето низ вратите (walk.js): сите предмети, поедноставени, и која точка од кое место се гледа.

  Blender -b build/A.blend --factory-startup --disable-autoexec -P export_mesh.py      (само процесор)
Прави build/mesh-<тип>.npz; потоа bake_walk.py ги додава боите и ги прави датотеките за сајтот.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from camera import CAMERA, EYE  # noqa: E402

typ = os.path.splitext(os.path.basename(bpy.data.filepath))[0]
plan = json.load(open(f'{HERE}/build/plan-{typ}.json'))
sc, t0 = bpy.context.scene, time.time()
bath = next(d for d in plan['doors'] if 'bath' in (d['a'], d['b']))
bx, by = (bath['c'], bath['mid']) if bath['o'] == 'v' else (bath['mid'], bath['c'])
root = min((o for o in sc.objects if o.type == 'EMPTY' and o.name.split('.')[0] == 'door'), key=lambda o: math.hypot(o.location.x - bx, -o.location.y - by))
leaf = {o.name for o in root.children_recursive}
dg = bpy.context.evaluated_depsgraph_get()
items = []
for inst in dg.object_instances:
    ob = inst.object
    if ob.type not in ('MESH', 'CURVE', 'SURFACE', 'META', 'FONT') or ob.hide_render or 'glass' in ob.name:
        continue
    items.append((ob.original.name, ob.data.name if ob.data else '', inst.matrix_world.copy(), inst.is_instance))
print('ITEMS', len(items), flush=True)
lib = {}


def simple(name):
    if name in lib:
        return lib[name]
    src = bpy.data.objects[name]
    me = bpy.data.meshes.new_from_object(src.evaluated_get(dg))
    n = sum(len(p.vertices) - 2 for p in me.polygons)
    if not n:
        lib[name] = (np.zeros((0, 3)), np.zeros((0, 3), int), 0)
        return lib[name]
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    size = float(np.linalg.norm((co.max(0) - co.min(0)) * np.array(src.matrix_world.to_scale())))
    goal = 60 + 1100 * size
    if n > goal:
        o2 = bpy.data.objects.new('tmp', me)
        sc.collection.objects.link(o2)
        m = o2.modifiers.new('w', 'WELD')
        m.merge_threshold = .0004
        m = o2.modifiers.new('d', 'DECIMATE')
        m.ratio, m.use_collapse_triangulate = max(goal / n, .004), True
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o2.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o2)
    me.calc_loop_triangles()
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    tr = np.zeros(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', tr)
    lib[name] = (co.reshape(-1, 3), tr.reshape(-1, 3), n)
    return lib[name]


V, T, O, count, k = [], [], [], [], 0
for part in (False, True):                             # крилото на бањата е на крајот, за да може да се врти
    for name, _, mw, _i in items:
        if (name in leaf) != part:
            continue
        co, tr, n = simple(name)
        if not len(tr):
            continue
        M = np.array(mw)
        w = co @ M[:3, :3].T + M[:3, 3]
        V.append(w)
        T.append(tr + k)
        O.append(np.full(len(w), len(count)))
        count.append((name, n, len(tr)))
        k += len(w)
    if not part:
        solid = sum(len(t) for t in T)
V, T, O = np.concatenate(V), np.concatenate(T), np.concatenate(O)


def split(V, T, O, big=.55):                           # големи ѕидови и подови на парчиња до 55 cm: за боја и видливост на секое место
    V, O = V.tolist(), O.tolist()
    out, todo, mids = [], T.tolist(), {}

    def mid(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in mids:
            p, q = V[a], V[b]
            mids[k] = len(V) if math.dist(p, q) > big else -1
            if mids[k] >= 0:
                V.append([(p[i] + q[i]) / 2 for i in range(3)])
                O.append(O[a])
        return mids[k]
    while todo:
        a, b, c = todo.pop()
        x, y, z = mid(a, b), mid(b, c), mid(c, a)
        n = (x >= 0) + (y >= 0) + (z >= 0)
        if n == 0:
            out.append((a, b, c))
        elif n == 3:
            todo += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
        else:
            while not (x >= 0 and (n == 1 or y >= 0)):
                a, b, c, x, y, z = b, c, a, y, z, x
            todo += [(a, x, c), (x, b, c)] if n == 1 else [(x, b, y), (a, x, y), (a, y, c)]
    return np.array(V), np.array(out), np.array(O)


V1, T1, O1 = split(V, T[:solid], O)
T, V, O, solid = np.concatenate([T1, T[solid:]]), V1, O1, len(T1)
print('TRIS', len(T), 'VERTS', len(V), 'leaf tris', len(T) - solid, f'{time.time() - t0:.0f}s', flush=True)
for c in sorted(count, key=lambda c: -c[2])[:12]:
    print('  ', c)
# која точка од кое место се гледа
spots = {key.split('-')[1]: (*c['spot'], True) for key, c in CAMERA.items() if key.startswith(typ + '-')}
for d in plan['doors']:
    x, y = (d['c'], d['mid']) if d['o'] == 'v' else (d['mid'], d['c'])
    spots[f"{d['a']}-{d['b']}"] = (x, y, 'bath' not in (d['a'], d['b']))
full, open_ = BVHTree.FromPolygons(V.tolist(), T.tolist()), BVHTree.FromPolygons(V.tolist(), T[:solid].tolist())
see = np.zeros((len(spots), len(V)), bool)
for i, (key, (x, y, shut)) in enumerate(spots.items()):
    o, tree = Vector((x, -y, EYE)), full if shut else open_
    for j, v in enumerate(V):
        d = Vector(v) - o
        L = d.length
        hit = tree.ray_cast(o, d / L, L - .012 - .004 * L)
        see[i, j] = hit[0] is None
    print('SEE', key, round(see[i].mean(), 2), f'{time.time() - t0:.0f}s', flush=True)
# и она што се гледа само од патот меѓу собите; другото (под кревет, зад плакар) не оди во датотеката
from walk_path import walk  # noqa: E402
ever = see.any(0)
for d in plan['doors']:
    for a, b in ((d['a'], d['b']), (d['b'], d['a'])):
        w = walk(typ, a, b, d)
        for f in range(12, len(w) - 8, 20):
            o = Vector((w[f]['pos'][0], -w[f]['pos'][1], EYE))
            for j in np.nonzero(~ever)[0]:
                v = Vector(V[j]) - o
                L = v.length
                if open_.ray_cast(o, v / L, L - .012 - .004 * L)[0] is None:
                    ever[j] = True
print('EVER', round(ever.mean(), 2), f'{time.time() - t0:.0f}s', flush=True)
np.savez(f'{HERE}/build/mesh-{typ}.npz', V=V, T=T, O=O, solid=solid, see=see, ever=ever, keys=list(spots), spots=np.array([s[:2] for s in spots.values()]),
         hinge=np.array([root.matrix_world.translation.x, -root.matrix_world.translation.y]), rot=math.degrees(root.matrix_world.to_euler().z))
print('MESH_DONE', typ)
