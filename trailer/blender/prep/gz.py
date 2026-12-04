"""Print ground height (Blender m) at lon/lat or X/Y pairs: python3 prep/gz.py lon,lat ... | xy:X,Y"""
import json, sys, os
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'relief')
R = json.load(open(os.path.join(D, 'relief.json'))); h = np.load(os.path.join(D, 'height.npy'))
W, S_, E, N = R['bbox']; cx, cy = (W + E) / 2, (S_ + N) / 2; U = R['unitsPerDegree']; C = R['cosRef']; S = 1 / 80
BW, BD = R['widthM'], R['depthM']
def gz(x, y):
    rows, cols = h.shape
    u = min(max((x + BW / 2) / BW, 0), 1) * (cols - 1); v = min(max((BD / 2 - y) / BD, 0), 1) * (rows - 1)
    x0, y0 = int(u), int(v); x1, y1 = min(x0 + 1, cols - 1), min(y0 + 1, rows - 1); fx, fy = u - x0, v - y0
    return (h[y0, x0] * (1 - fx) + h[y0, x1] * fx) * (1 - fy) + (h[y1, x0] * (1 - fx) + h[y1, x1] * fx) * fy
for a in sys.argv[1:]:
    if a.startswith('xy:'):
        x, y = map(float, a[3:].split(','))
    else:
        lo, la = map(float, a.split(',')); x, y = (lo - cx) * C * U * S, (la - cy) * U * S
    print(a, 'X %.5f Y %.5f Z %.5f' % (x, y, gz(x, y)))
