#!/usr/bin/env python3
"""Construit les fichiers fixes de l'appli (à relancer seulement pour les mettre à jour).

  python3 scripts/construire-fond.py DOSSIER_SOURCES

DOSSIER_SOURCES contient :
  - les fichiers Natural Earth 1:10m (domaine public), renommés admin_0_countries.json, etc.,
    pris dans https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
  - airports.csv de OurAirports (domaine public),
    pris dans https://github.com/davidmegginson/ourairports-data
Résultat : site/fixe/fond.json (fond de carte) et site/fixe/terrains.json (aérodromes).
"""
import csv, json, pathlib, sys

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(__file__).resolve().parent.parent / 'site' / 'fixe'
O, S, E, N = -34.0, 30.0, 44.0, 64.0  # plus large que l'appli ne peut montrer : aucun bord visible
DETAIL = (-13.0, 38.0, 18.0, 56.0)  # tracé fin ici, simplifié au-delà


def charger(nom):
    return json.loads((SRC / f'{nom}.json').read_text())['features']


def simplifier(pts, tol):
    """Douglas-Peucker itératif, longitude réduite à la latitude moyenne."""
    if len(pts) < 3:
        return pts
    garde = [False] * len(pts)
    garde[0] = garde[-1] = True
    pile = [(0, len(pts) - 1)]
    k = 0.68
    while pile:
        a, b = pile.pop()
        ax, ay = pts[a][0] * k, pts[a][1]
        dx, dy = pts[b][0] * k - ax, pts[b][1] - ay
        L = dx * dx + dy * dy
        dmax, im = 0, None
        for i in range(a + 1, b):
            px, py = pts[i][0] * k - ax, pts[i][1] - ay
            if L:
                t = max(0, min(1, (px * dx + py * dy) / L))
                px, py = px - t * dx, py - t * dy
            d = px * px + py * py
            if d > dmax:
                dmax, im = d, i
        large = im is not None and loin([pts[im]]) and tol < .02
        if im is not None and dmax > (tol * (5 if large else 1)) ** 2:
            garde[im] = True
            pile += [(a, im), (im, b)]
    return [p for p, g in zip(pts, garde) if g]


def decouper_anneau(pts):
    """Sutherland-Hodgman sur l'emprise."""
    def coupe(pts, dedans, inter):
        out = []
        for i, p in enumerate(pts):
            q = pts[i - 1]
            if dedans(p):
                if not dedans(q):
                    out.append(inter(q, p))
                out.append(p)
            elif dedans(q):
                out.append(inter(q, p))
        return out

    def ix(x):
        return lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))

    def iy(y):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y)

    for d, f in ((lambda p: p[0] >= O, ix(O)), (lambda p: p[0] <= E, ix(E)),
                 (lambda p: p[1] >= S, iy(S)), (lambda p: p[1] <= N, iy(N))):
        pts = coupe(pts, d, f)
        if not pts:
            return []
    return pts


def decouper_ligne(pts):
    morceaux, cur = [], []
    for p in pts:
        if O <= p[0] <= E and S <= p[1] <= N:
            cur.append(p)
        elif cur:
            morceaux.append(cur)
            cur = []
    if cur:
        morceaux.append(cur)
    return [m for m in morceaux if len(m) > 1]


def loin(pts):
    o, s, e, n = DETAIL
    return not any(o <= p[0] <= e and s <= p[1] <= n for p in pts)


def plat(pts):
    return [round(v, 3) for p in pts for v in (p[0], p[1])]


def aire(pts):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2


def anneaux(geom):
    polys = [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']
    return [r for p in polys for r in p[:1]]


def lignes(geom):
    if not geom:
        return []
    return [geom['coordinates']] if geom['type'] == 'LineString' else geom['coordinates']


def couche_poly(nom, tol, amin, filtre=lambda p: True):
    out = []
    for f in charger(nom):
        if not filtre(f['properties']):
            continue
        for r in anneaux(f['geometry']):
            r = decouper_anneau([tuple(p[:2]) for p in r])
            if len(r) < 4 or aire(r) < amin:
                continue
            if loin(r):
                if aire(r) < .02:
                    continue
                r = simplifier(r, tol * 7)
            else:
                r = simplifier(r, tol)
            if len(r) >= 4:
                out.append(plat(r))
    return out


def couche_ligne(nom, tol, filtre=lambda p: True):
    out = []
    for f in charger(nom):
        if not filtre(f['properties']):
            continue
        for l in lignes(f['geometry']):
            for m in decouper_ligne([tuple(p[:2]) for p in l]):
                out.append(plat(simplifier(m, tol * (7 if loin(m) else 1))))
    return out


def rang(p):
    v = p.get('scalerank')
    return 99 if v is None else v


FRANCAIS = {'Geneva': 'Genève', 'London': 'Londres', 'Brussels': 'Bruxelles', 'Turin': 'Turin', 'Barcelona': 'Barcelone',
            'Genoa': 'Gênes', 'Zürich': 'Zurich', 'Frankfurt': 'Francfort', 'Antwerpen': 'Anvers', 'Zaragoza': 'Saragosse'}
villes = []
for f in charger('populated_places_simple'):
    p = f['properties']
    x, y = p['longitude'], p['latitude']
    if O <= x <= E and S <= y <= N and rang(p) <= (8 if p['adm0name'] == 'France' else 1 if loin([(x, y)]) else 4):
        villes.append([FRANCAIS.get(p['name'], p['name']), round(x, 3), round(y, 3), rang(p)])

fond = {
    'source': 'Natural Earth 1:10m (domaine public)',
    'terres': couche_poly('admin_0_countries', 0.006, 0.0008),
    'frontieres': couche_ligne('admin_0_boundary_lines_land', 0.006),
    'fleuves': couche_ligne('rivers_lake_centerlines', 0.008, lambda p: rang(p) <= 7),
    'lacs': couche_poly('lakes', 0.006, 0.002, lambda p: rang(p) <= 6),
    'villes': sorted(villes, key=lambda v: v[3]),
}
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'fond.json').write_text(json.dumps(fond, ensure_ascii=False, separators=(',', ':')))

VOISINS = {'BE': (49, 51.6, 2, 6.5), 'LU': (49, 51, 5, 7), 'CH': (45, 48, 5, 10.6), 'GB': (49.8, 52.6, -6.5, 2),
           'JE': (49, 50, -3, -1), 'GG': (49, 50, -3, -1), 'ES': (40.4, 44, -9.5, 4.5), 'IT': (39, 46.6, 6.5, 10.9),
           'DE': (47, 51.6, 5.5, 10), 'NL': (50.5, 52.6, 3, 7.3), 'MC': (43, 44, 7, 8), 'AD': (42, 43, 1, 2)}
terrains = {}
with open(SRC / 'airports.csv', encoding='utf-8') as fd:
    for r in csv.DictReader(fd):
        code = r['icao_code'] or r['ident']
        if len(code) != 4 or not code.isalpha() or r['type'] in ('closed', 'heliport', 'balloonport', 'seaplane_base'):
            continue
        la, lo, pays = float(r['latitude_deg']), float(r['longitude_deg']), r['iso_country']
        if not (pays == 'FR' and code.startswith('LF')):
            b = VOISINS.get(pays)
            if not b or r['type'] == 'small_airport' or not (b[0] <= la <= b[1] and b[2] <= lo <= b[3]):
                continue
        taille = {'large_airport': 1, 'medium_airport': 2}.get(r['type'], 3)
        terrains[code] = [code, r['name'], round(la, 4), round(lo, 4), int(float(r['elevation_ft'] or 0)), taille]
(OUT / 'terrains.json').write_text(json.dumps(
    {'source': 'OurAirports (domaine public)', 'colonnes': ['oaci', 'nom', 'lat', 'lon', 'altitude_ft', 'taille'],
     'terrains': sorted(terrains.values())}, ensure_ascii=False, separators=(',', ':')))
for k, v in fond.items():
    print(k, len(v))
print('terrains', len(terrains), 'dont France', sum(c.startswith('LF') for c in terrains))
