#!/usr/bin/env python3
"""Construit site/fixe/relief/ : altitude du sol sur la France et ses abords, à partir des Terrain Tiles
(https://registry.opendata.aws/terrain-tiles/). À lancer une seule fois : le relief ne change pas.

  python scripts/construire-relief.py <dossier de cache>

Tuiles Web Mercator de zoom 8 (environ 430 m par point). Chaque point garde l'altitude LA PLUS HAUTE des quatre
points du zoom 9, pour ne pas raboter les sommets. Codage sur 8 bits : altitude en m = 4810 x (v / 255)².
"""
import io, math, os, sys
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

O, E, S, N = -6.0, 11.0, 41.0, 51.8
Z = 8
SORTIE = os.path.join(os.path.dirname(__file__), '..', 'site', 'fixe', 'relief')


def xy(lon, lat, z):
    n = 2 ** z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def lire(cache, x, y):
    f = os.path.join(cache, f'9_{x}_{y}.png')
    if not os.path.exists(f):
        u = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/{x}/{y}.png'
        with urlopen(Request(u, headers={'User-Agent': 'meteo-web/1.0'}), timeout=60) as r:
            open(f, 'wb').write(r.read())
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    return np.maximum(0, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)


def main(cache):
    os.makedirs(cache, exist_ok=True)
    os.makedirs(SORTIE, exist_ok=True)
    (x0, y0), (x1, y1) = xy(O, N, Z), xy(E, S, Z)
    total = 0
    with ThreadPoolExecutor(6) as ex:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                t = list(ex.map(lambda q: lire(cache, *q), [(2 * x, 2 * y), (2 * x + 1, 2 * y), (2 * x, 2 * y + 1), (2 * x + 1, 2 * y + 1)]))
                g = np.block([[t[0], t[1]], [t[2], t[3]]])
                m = g.reshape(256, 2, 256, 2).max((1, 3))
                v = np.clip(np.round(np.sqrt(np.minimum(m, 4810) / 4810) * 255), 0, 255).astype('uint8')
                b = io.BytesIO()
                Image.fromarray(v, 'L').save(b, 'PNG', optimize=True)
                open(os.path.join(SORTIE, f'{x}_{y}.png'), 'wb').write(b.getvalue())
                total += len(b.getvalue())
    print(f'x {x0} à {x1}, y {y0} à {y1}, {total / 1e6:.1f} Mo')


if __name__ == '__main__':
    main(sys.argv[1])
