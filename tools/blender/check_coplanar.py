"""Бара површини на различни предмети што лежат во иста рамнина и се преклопуваат (z-fighting):
тоа е причината за треперење кога моделот се врти. Пуштање:
  Blender -b build/A.blend --factory-startup --disable-autoexec -P check_coplanar.py      (и B.blend, C.blend)
Последниот ред COPLANAR_TOTAL мора да е 0."""
from collections import defaultdict

import bpy
from mathutils import Vector

TOL = 0.00005                                         # 0.05 mm
dg = bpy.context.evaluated_depsgraph_get()
planes = defaultdict(list)
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH' or ob.name.startswith(('leaf', 'stem', 'curtain')):
        continue
    me, mw = ob.evaluated_get(dg).data, ob.matrix_world
    nm = mw.to_3x3().inverted_safe().transposed()
    for f in me.polygons:
        if f.area < 2e-4:
            continue
        n = (nm @ f.normal).normalized()
        ax = max(range(3), key=lambda i: abs(n[i]))
        if abs(n[ax]) < .99999:                       # само рамни страни по оските (ѕидови, елементи, под)
            continue
        vs = [mw @ me.vertices[v].co for v in f.vertices]
        a, b = [i for i in range(3) if i != ax]
        r = (min(v[a] for v in vs), max(v[a] for v in vs), min(v[b] for v in vs), max(v[b] for v in vs))
        planes[(ax, n[ax] > 0, round(vs[0][ax] / TOL / 4))].append((ob.name, r, f.material_index, ob))
bad = defaultdict(float)
for key, fs in planes.items():
    by = defaultdict(list)
    for x in fs:
        by[x[0]].append(x)
    names = list(by)
    for i, p in enumerate(names):
        for q in names[i + 1:]:
            if by[p][0][3].active_material == by[q][0][3].active_material and p.split('.')[0] == q.split('.')[0]:
                continue                              # ист материјал и ист вид (спој на ѕидови): не се гледа
            for _, r, *_x in by[p]:
                for _, s, *_y in by[q]:
                    w, h = min(r[1], s[1]) - max(r[0], s[0]), min(r[3], s[3]) - max(r[2], s[2])
                    if w > .001 and h > .001:
                        bad[(p, q, 'XYZ'[key[0]], round(key[2] * TOL * 4, 4))] += w * h
for k, v in sorted(bad.items(), key=lambda x: -x[1])[:40]:
    print('COPLANAR', k, f'{v * 1e4:.1f} cm2')
print('COPLANAR_TOTAL', len(bad))
