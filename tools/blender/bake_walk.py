"""build/mesh-<тип>.npz + панорамите → img/walk/<тип>.bin, img/walk/<тип>-<a>-<b>.webp (+ -2k) и img/walk/walk-data.js.

  ~/.local/share/content-tools/venv/bin/python bake_walk.py A B C
"""
import gzip
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT, EYE = os.path.join(ROOT, 'img/walk'), 1.6
os.makedirs(OUT, exist_ok=True)
DATA = os.path.join(OUT, 'walk-data.js')
data = json.loads(open(DATA).read().split('=', 1)[1].rstrip('; \n')) if os.path.exists(DATA) else {}


def pack(a, planes):                                   # разлики + одвоени бајти: gzip ги собира многу подобро
    a = np.asarray(a, np.int64)
    d = np.diff(a, prepend=0)
    z = np.where(d >= 0, d * 2, -d * 2 - 1).astype(np.uint32)
    return b''.join(((z >> (8 * i)) & 255).astype(np.uint8).tobytes() for i in range(planes))


for typ in sys.argv[1:]:
    m = np.load(f'{HERE}/build/mesh-{typ}.npz')
    V, T, O, see, keys, spots = m['V'], m['T'], m['O'], m['see'].copy(), [str(k) for k in m['keys']], m['spots']
    W = np.stack([V[:, 0], V[:, 2] - EYE, -V[:, 1]], 1)     # простор на прегледувачот: x и y од планот, висина од очите
    solid = int(m['solid'])
    leafv = np.zeros(len(W), bool)
    leafv[np.unique(T[solid:])] = True
    col, ok = np.zeros((len(keys), len(W), 3)), np.zeros(len(keys), bool)
    for i, k in enumerate(keys):
        p = f'{HERE}/build/doors/{typ}-{k}.png' if '-' in k else f'{ROOT}/img/pano/{typ}-{k}-4k.webp'
        if not os.path.exists(p):
            print('НЕМА', p)
            continue
        im = Image.open(p).convert('RGB')
        if '-' in k:
            im.save(f'{OUT}/{typ}-{k}.webp', quality=82, method=4)
            im.resize((2048, 1024), Image.LANCZOS).save(f'{OUT}/{typ}-{k}-2k.webp', quality=80, method=4)
            if 'bath' in k:
                see[i, leafv] = False
        a = np.asarray(im.resize((512, 256), Image.BOX).resize((2048, 1024), Image.BICUBIC), np.float32)
        d = W - np.array([spots[i][0], 0, spots[i][1]])
        L = np.linalg.norm(d, axis=1)
        u = ((np.arctan2(d[:, 0], -d[:, 2]) / (2 * np.pi) + .5) * 2048).astype(int) % 2048
        v = np.clip(((.5 - np.arcsin(np.clip(d[:, 1] / L, -1, 1)) / np.pi) * 1024).astype(int), 0, 1023)
        col[i], ok[i] = a[v, u], True
    see[~ok] = False
    # колку е посветла секоја панорама од другите (различна експозиција): од точките што ги гледаат двете
    n = len(keys)
    # одделно за темни и за светли бои: тонската крива ги менува различно
    G = np.zeros((2, n, 3))
    for t, c in ((t, c) for t in (0, 1) for c in range(3)):
        rows, rhs = [np.eye(n)[0] * 1e-3], [0.0]
        for i in range(n):
            for j in range(i):
                b = see[i] & see[j] & (col[i][:, c] > 25) & (col[j][:, c] > 25) & (col[i][:, c] < 240) & (col[j][:, c] < 240)
                m2 = (col[i].mean(1) + col[j].mean(1)) / 2
                part = b & ((m2 > 175) if t else (m2 < 150))
                b = part if part.sum() > 150 else b
                if b.sum() > 150:
                    r = np.zeros(n)
                    r[i], r[j] = 1, -1
                    rows.append(r)
                    rhs.append(np.median(np.log(col[i][b, c] / col[j][b, c])))
        G[t, :, c] = np.linalg.lstsq(np.array(rows), np.array(rhs), rcond=None)[0]
    G -= G[:, ok].mean(1, keepdims=True)
    gain = np.exp(G)

    def level(i, v):                                       # колку е посветла панорамата i кај боја v
        k = np.clip((v.mean(1, keepdims=True) / 255 - .5) / .25, 0, 1)            # по осветленост, за да не се смени бојата на дрвото
        k = k * k * (3 - 2 * k)
        return gain[0][i] * (1 - k) + gain[1][i] * k
    flat = np.stack([col[i] / level(i, col[i]) for i in range(n)])
    # боја на точка што ниедна панорама не ја гледа: од соседните точки на истиот предмет
    w = see.astype(float)
    tot = w.sum(0)
    C = (flat * w[..., None]).sum(0) / np.maximum(tot, 1)[:, None]
    has = tot > 0
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    for _ in range(40):
        s, q = np.zeros((len(W), 3)), np.zeros(len(W))
        for a, b in ((0, 1), (1, 0)):
            e = E[has[E[:, a]] & ~has[E[:, b]]]
            np.add.at(s, e[:, b], C[e[:, a]])
            np.add.at(q, e[:, b], 1)
        new = q > 0
        if not new.any():
            break
        C[new] = s[new] / q[new][:, None]
        has |= new
    mid = np.median(C[has], 0)
    for o in np.unique(O[~has]):
        b = O == o
        C[b & ~has] = C[b & has].mean(0) * .9 if (b & has).any() else mid * .7
    ever = m['ever'].copy()
    for _ in range(2):                                     # и соседите на она што се гледа, за да нема дупки
        ever[T[ever[T].any(1)].ravel()] = True
    keep = ever[T].any(1)
    keep |= np.linalg.norm(W[T] - W[np.roll(T, 1, 1)], axis=2).max(1) > .3      # голем ѕид: темињата му се скриени, а средината се гледа
    leaf0 = int(keep[:solid].sum())
    keep[solid:] = True
    T = T[keep]
    used, inv = np.unique(T, return_inverse=True)
    T = inv.reshape(-1, 3)
    W, C = W[used], np.clip(C[used] + .5, 0, 255).astype(np.uint8)
    lo, sc = W.min(0), (W.max(0) - W.min(0)).max()
    Q = np.round((W - lo) / sc * 65535).astype(int)
    raw = b''.join(pack(Q[:, c], 3) for c in range(3)) + b''.join(pack(C[:, c], 2) for c in range(3)) + pack(T.ravel(), 3)
    open(f'{OUT}/{typ}.bin', 'wb').write(gzip.compress(raw, 9))
    data[typ] = {'v': len(W), 'n': T.size, 'leaf': leaf0 * 3, 'min': lo.round(5).tolist(), 'size': round(float(sc), 5), 'hinge': m['hinge'].round(4).tolist(), 'rot': round(float(m['rot']), 2),
                 'spots': {k: {'at': spots[i].round(4).tolist(), 'gain': gain[0][i].round(3).tolist(), 'light': gain[1][i].round(3).tolist()} for i, k in enumerate(keys) if ok[i]}}
    print(typ, len(W), 'точки', len(T), 'триаголници', os.path.getsize(f'{OUT}/{typ}.bin') // 1024, 'KB', {k: gain[:, i].round(2).tolist() for i, k in enumerate(keys)})
open(DATA, 'w').write('window.WALK_DATA = ' + json.dumps(data) + ';\n')
