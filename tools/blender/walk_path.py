"""Патеката на камерата од една соба во друга, низ вратата (иста како doorPath во pano.js): export_mesh.py проверува што се гледа од неа."""
import math

from camera import CAMERA

FPS = 60


def jerk(t):                                                    # мазно тргнување и застанување, без трзај
    t = max(0.0, min(1.0, t))
    return t * t * t * (10 - 15 * t + 6 * t * t)


def walk(typ, a, b, door):
    A, B = CAMERA[f'{typ}-{a}'], CAMERA[f'{typ}-{b}']
    P0, P1 = A['spot'], B['spot']
    D = (door['c'], door['mid']) if door['o'] == 'v' else (door['mid'], door['c'])
    k = 0 if door['o'] == 'v' else 1                            # оската низ вратата
    n = [0, 0]
    n[k] = 1 if P1[k] > D[k] else -1
    la, lb = abs(P0[k] - D[k]), abs(P1[k] - D[k])
    c1 = [D[i] - n[i] * la * .6 for i in (0, 1)]
    c2 = [D[i] + n[i] * lb * .6 for i in (0, 1)]
    bez = lambda p, c, q, t: [(1 - t) ** 2 * p[i] + 2 * t * (1 - t) * c[i] + t * t * q[i] for i in (0, 1)]
    pts = [bez(P0, c1, D, i / 60) for i in range(61)] + [bez(D, c2, P1, i / 60) for i in range(1, 61)]
    L = [0.0]
    for p, q in zip(pts, pts[1:]):
        L.append(L[-1] + math.dist(p, q))
    end = [pts[-1][i] - pts[-6][i] for i in (0, 1)]
    en = math.hypot(*end) or 1

    def at(s):
        if s >= L[-1]:
            return [pts[-1][i] + end[i] / en * (s - L[-1]) for i in (0, 1)]
        j = next(j for j in range(1, len(L)) if L[j] >= s)
        t = (s - L[j - 1]) / (L[j] - L[j - 1] or 1)
        return [pts[j - 1][i] + (pts[j][i] - pts[j - 1][i]) * t for i in (0, 1)]
    T = 1.15 + .36 * L[-1]
    N = round(T * FPS)
    pos = []
    for f in range(N + 1):
        s = jerk(f / N) * L[-1]
        pos.append(at(s))
    return [{'pos': p} for p in pos]
