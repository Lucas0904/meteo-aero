// Orages observés par satellite (EUMETSAT, services publics) : cellules RDT toutes les 15 min, éclairs LI cumulés sur 5 min.
const GEO = 'https://view.eumetsat.int/geoserver', MIN = 60e3, R = 20037508.34;
const D = { s: 40, n: 53, o: -12, e: 12, w: 900 };
const mx = (lon) => lon / 180 * R, my = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI * R;
const B = [mx(D.o), my(D.s), mx(D.e), my(D.n)]; D.h = Math.round(D.w * (B[3] - B[1]) / (B[2] - B[0]));
export const BORNES = [[D.s, D.o], [D.n, D.e]];
/** pas : intervalle des images ; age : au-delà, l'image n'est plus montrée pour l'heure demandée. */
const SOURCES = { rdt: { couche: 'msg_fes/rdt', pas: 15 * MIN, age: 45 * MIN }, li: { couche: 'mtg_fd/li_afa', pas: 5 * MIN, age: 30 * MIN } };

/** Pression du sommet (hPa) en niveau de vol, atmosphère standard. */
export function niveau(hPa) {
  if (!(hPa > 50 && hPa < 1050)) return null;
  const m = hPa > 226.32 ? 44330.8 * (1 - (hPa / 1013.25) ** .190263) : 11000 + 6341.62 * Math.log(226.32 / hPa);
  return Math.round(m * 3.28084 / 1000) * 10;
}
const PHASES = { Triggering: 'NAISSANTE', Triggering_from_split: 'NAISSANTE', Growing: 'EN DÉVELOPPEMENT', Mature: 'MATURE', Decaying: 'EN DISSIPATION' };
/** Réponse du serveur → cellules. Vitesse en km/h et cap de destination : vérifié en suivant 78 cellules d'une image à l'autre. */
export function cellulesDe(geo) {
  return geo.features.map((f) => {
    const p = f.properties, kt = p.MvtSpeed >= 0 ? Math.round(p.MvtSpeed / 1.852) : null;
    return { id: f.id, polys: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, centre: p.point?.coordinates || null, fl: niveau(p.CTPressure), phase: PHASES[p.PhaseLife] || null, cap: kt && p.MvtDirecti >= 0 ? Math.round(p.MvtDirecti) % 360 || 360 : null, kt, duree: p.Duration >= 0 ? p.Duration : null };
  });
}
export function dansCellule(c, lon, lat) {
  return c.polys.some(([f]) => { let k = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) if (f[i][1] > lat !== f[j][1] > lat && lon < (f[j][0] - f[i][0]) * (lat - f[i][1]) / (f[j][1] - f[i][1]) + f[i][0]) k = !k; return k; });
}
// Vert de la légende → éclairs par 5 min
const VERT = [[255, 1], [241, 2.5], [230, 3.9], [214, 5.8], [199, 6.7], [178, 8], [151, 9.8], [125, 11], [97, 12.2], [71, 13.2], [48, 14.3], [23, 15.7], [3, 17.4], [0, 20]];
export function eclairsDe(r, v, b, a = 255) {
  if (a < 128) return 0;
  if (v === 0) return Math.max(18, Math.min(20, Math.round(18 + (187 - r) / 25)));
  const i = VERT.findIndex(([g]) => v >= g), [g1, n1] = VERT[i], [g0, n0] = VERT[Math.max(0, i - 1)];
  return Math.max(1, Math.round(i ? n1 + (n0 - n1) * (v - g1) / (g0 - g1) : 1));
}
/** Points les plus actifs, un par carreau de `c` pixels : [{ x, y, n }]. */
export function foyers(n, w, h, c = 14) {
  const m = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = n[y * w + x]; if (!v) continue; const k = (y / c | 0) * 9999 + (x / c | 0), o = m.get(k); if (!o || v > o.n) m.set(k, { x, y, n: v }); }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

const lire = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r; };
const iso = (t) => `${new Date(t).toISOString().slice(0, 19)}Z`;
const wfs = (filtre, plus = '') => `${GEO}/msg_fes/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=msg_fes:rdt&outputFormat=application/json${plus}&cql_filter=${encodeURIComponent(filtre)}`;
const PRENDRE = {
  async rdt(q) {
    const cellules = cellulesDe(await (await lire(wfs(`time='${iso(q)}' AND BBOX(the_geom,${D.s},${D.o},${D.n},${D.e})`))).json());
    // Aucune cellule ici : image vide, ou image manquante ? Sur le disque entier il y en a toujours.
    if (!cellules.length && !(await (await lire(wfs(`time='${iso(q)}'`, '&count=1&propertyName=time'))).json()).features.length) throw new Error('image absente');
    return { cellules };
  },
  async li(q) {
    const r = await lire(`${GEO}/ows?service=WMS&version=1.3.0&request=GetMap&layers=mtg_fd:li_afa&styles=&crs=EPSG:3857&bbox=${B.join()}&width=${D.w}&height=${D.h}&format=image/png&transparent=true&time=${iso(q)}`);
    if (!/image/.test(r.headers.get('content-type'))) throw new Error('éclairs');
    const b = await createImageBitmap(await r.blob()), k = document.createElement('canvas'); k.width = D.w; k.height = D.h;
    const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); const im = g.getImageData(0, 0, D.w, D.h), p = im.data, n = new Uint8Array(D.w * D.h);
    for (let i = 0; i < n.length; i++) { const v = n[i] = eclairsDe(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], p[i * 4 + 3]); if (!v) { p[i * 4 + 3] = 0; continue; } p[i * 4] = 255; p[i * 4 + 1] = 214 - v * 4; p[i * 4 + 2] = 20; p[i * 4 + 3] = 105 + v * 7; }
    g.putImageData(im, 0, 0);
    const geo = ({ x, y, n: v }) => ({ n: v, lon: D.o + (x + .5) / D.w * (D.e - D.o), lat: Math.atan(Math.sinh((B[3] - (y + .5) / D.h * (B[3] - B[1])) / R * Math.PI)) * 180 / Math.PI });
    const compte = (lon, lat, rayon = 0) => { const x = Math.floor((lon - D.o) / (D.e - D.o) * D.w), y = Math.floor((B[3] - my(lat)) / (B[3] - B[1]) * D.h); let m = 0; for (let j = y - rayon; j <= y + rayon; j++) for (let i = x - rayon; i <= x + rayon; i++) if (i >= 0 && j >= 0 && i < D.w && j < D.h) m = Math.max(m, n[j * D.w + i]); return m; };
    return { image: k, foyers: foyers(n, D.w, D.h).map(geo), tous: () => foyers(n, D.w, D.h, 1).map(geo), compte };
  },
};
const suivi = { rdt: { fin: 0, lu: 0, vues: new Map() }, li: { fin: 0, lu: 0, vues: new Map() } };
async function derniere(s, src) {
  s.enCours = true;
  try { s.fin = Date.parse((await (await lire(`${GEO}/${src.couche}/ows?service=WMS&version=1.3.0&request=GetCapabilities`)).text()).match(/<Dimension name="time" default="([^"]+)"/)[1]); s.lu = Date.now(); } catch { s.lu = Date.now() - 3 * MIN; s.rate = true; return; } finally { s.enCours = false; }
  s.rate = false;
}
/**
 * Observation valable à l'heure t : { rdt, li }, chacun null (à venir) ou { etat: 'ok' | 'attente' | 'indispo', quand, … }.
 * Rien n'est demandé tant que l'heure bouge ; `pret` est appelé à chaque arrivée.
 */
export function orages(t, maint, pret) {
  const un = (nom) => {
    if (t > maint + MIN) return null;
    const src = SOURCES[nom], s = suivi[nom];
    if (Date.now() - s.lu > 4 * MIN && !s.enCours) derniere(s, src).then(pret);
    if (!s.fin) return { etat: s.rate ? 'indispo' : 'attente' };
    const q = Math.min(s.fin, Math.floor(t / src.pas) * src.pas);
    if (t - q > src.age) return { etat: 'indispo' };
    const v = s.vues.get(q); if (v) return v;
    clearTimeout(s.repos); s.repos = setTimeout(() => {
      if (s.vues.has(q)) return;
      const n = { etat: 'attente', quand: q }; s.vues.set(q, n); if (s.vues.size > 40) s.vues.delete(s.vues.keys().next().value);
      PRENDRE[nom](q).then((o) => Object.assign(n, o, { etat: 'ok' }), () => { n.etat = 'indispo'; setTimeout(() => s.vues.delete(q), MIN); }).then(pret);
    }, 350);
    return { etat: 'attente', quand: q };
  };
  return { rdt: un('rdt'), li: un('li') };
}
/** Éclairs les plus nombreux dans une cellule (par 5 min), ou null si l'image manque. */
export const eclairsDans = (c, li) => (li?.etat === 'ok' ? li.tous().reduce((m, p) => (p.n > m && dansCellule(c, p.lon, p.lat) ? p.n : m), 0) : null);
/** Cellules et foyers d'éclairs le long d'une route : { cellules: [{ c, d0, d1 }], foyers: [{ d, n }] }. */
export function oragesRoute(o, trajet, n = 240) {
  const pts = Array.from({ length: n + 1 }, (_, i) => trajet.point(trajet.total * i / n)), cellules = [], ec = [];
  if (o?.rdt?.etat === 'ok') for (const c of o.rdt.cellules) { let a = null; pts.forEach((p, i) => { const k = dansCellule(c, p.lon, p.lat); if (k && a === null) a = i; if (a !== null && (!k || i === n)) { cellules.push({ c, d0: pts[a].d, d1: pts[k ? i : Math.max(a, i - 1)].d }); a = null; } }); }
  if (o?.li?.etat === 'ok') for (const p of pts) { const k = o.li.compte(p.lon, p.lat, 1); if (k) ec.push({ d: p.d, n: k }); }
  return { cellules, foyers: ec };
}
