// TEMSI lus : cartes officielles à heures fixes, fronts interpolés entre deux échéances, zones de l'échéance la plus proche.
// Les cartes viennent d'un dépôt privé (jeton gardé sur l'appareil) ou d'un fichier importé. Rien n'est publié ici.
const H = 3600e3, RAD = Math.PI / 180;
export const PORTEE = 1.5 * H;  // une échéance vaut au plus 1 h 30 de part et d'autre
const API = 'https://api.github.com';

/** Cartes connues : [{ t, origine, geo, image, recuperee, motif }] ; image() → Blob. */
export const etat = { cartes: [], auto: { etat: 'arret', essai: null, serveur: null }, exemple: false };
export const lues = (l = etat.cartes) => l.filter((c) => c.geo).sort((a, b) => a.t - b.t);

const nm = ([lo1, la1], [lo2, la2]) => 60 * Math.hypot((lo2 - lo1) * Math.cos((la1 + la2) / 2 * RAD), la2 - la1);
/** Ligne ramenée à n points régulièrement espacés. */
export function repartir(l, n = 25) {
  const d = [0]; for (let i = 1; i < l.length; i++) d.push(d[i - 1] + nm(l[i - 1], l[i]));
  return Array.from({ length: n }, (_, k) => {
    const v = d.at(-1) * k / (n - 1); let i = 1; while (i < d.length - 1 && d[i] < v) i++;
    const f = (v - d[i - 1]) / (d[i] - d[i - 1] || 1); return [0, 1].map((j) => l[i - 1][j] + (l[i][j] - l[i - 1][j]) * f);
  });
}
const ecart = (a, b) => a.reduce((s, p, i) => s + nm(p, b[i]), 0) / a.length;
const frontsDe = (c) => c.geo.features.filter((f) => f.properties.genre === 'front' && f.geometry.type === 'LineString').map((f) => ({ ligne: f.geometry.coordinates, ...f.properties }));

/** Même front sur deux cartes : même genre, et un déplacement moyen possible (au plus 45 kt, 1,6 fois la vitesse écrite). */
export function apparier(A, B, heures) {
  const couples = [];
  for (const a of A) for (const b of B) {
    if (a.sous_type !== b.sous_type) continue;
    const p = repartir(a.ligne), q = repartir(b.ligne), r = [...q].reverse(), d1 = ecart(p, q), d2 = ecart(p, r), d = Math.min(d1, d2);
    const v = Math.max(a.vitesse_kt ?? 0, b.vitesse_kt ?? 0), max = heures * (a.lent || b.lent ? 20 : v ? Math.min(45, v * 1.6) : 30) + 40;
    if (d <= max) couples.push({ a, b, d, p, q: d2 < d1 ? r : q, cote: d2 < d1 ? !b.symboles_a_droite : b.symboles_a_droite });
  }
  const out = []; for (const c of couples.sort((x, y) => x.d - y.d)) if (c.cote === c.a.symboles_a_droite && !out.some((o) => o.a === c.a || o.b === c.b)) out.push(c);
  return out;
}
/**
 * Fronts à montrer à l'heure t : { mode: 'EXACT' | 'INTERP' | 'PROCHE', heures: [ms], fronts } ou null.
 * Entre deux cartes, un front vu sur une seule n'est montré qu'à moins de 1 h 30 de sa carte, à sa place. Rien après la dernière.
 */
export function frontsA(t, cartes = lues()) {
  const pres = cartes.find((c) => Math.abs(c.t - t) <= 5 * 60e3);
  if (pres) return { mode: 'EXACT', heures: [pres.t], fronts: frontsDe(pres) };
  const a = cartes.findLast((c) => c.t < t), b = cartes.find((c) => c.t > t);
  if (a && b && b.t - a.t <= 6 * H) {
    const A = frontsDe(a), B = frontsDe(b), k = (t - a.t) / (b.t - a.t), l = apparier(A, B, (b.t - a.t) / H), fronts = l.map((c) => ({
      ...(k < .5 ? c.a : c.b), symboles_a_droite: c.a.symboles_a_droite, interp: true, ligne: c.p.map((p, i) => [0, 1].map((j) => p[j] + (c.q[i][j] - p[j]) * k)),
      fleche: c.a.fleche && c.b.fleche ? c.a.fleche.map((v, j) => v + (c.b.fleche[j] - v) * k) : null,
    }));
    for (const f of A) if (!l.some((c) => c.a === f) && t - a.t <= PORTEE) fronts.push({ ...f, fixe: a.t });
    for (const f of B) if (!l.some((c) => c.b === f) && b.t - t < PORTEE) fronts.push({ ...f, fixe: b.t });
    return { mode: 'INTERP', heures: [a.t, b.t], fronts };
  }
  const c = b && b.t - t <= PORTEE ? b : a && !b && t - a.t <= PORTEE ? a : null;
  return c ? { mode: 'PROCHE', heures: [c.t], fronts: frontsDe(c).map((f) => ({ ...f, fixe: c.t })) } : null;
}

/** Carte dont les zones valent à l'heure t : la plus proche, à 1 h 30 au plus. */
export function carteA(t, cartes = lues()) {
  const c = cartes.reduce((m, x) => (!m || Math.abs(x.t - t) < Math.abs(m.t - t) ? x : m), null);
  return c && Math.abs(c.t - t) <= PORTEE ? c : null;
}
const memo = new WeakMap();
/** Dangers d'une carte : [{ genre, fort, base, sommet, nl, contour, trace, polys, repere, … }]. */
export function dangersDe(c) {
  if (!c) return [];
  if (!memo.has(c.geo)) memo.set(c.geo, c.geo.features.filter((f) => ['danger', 'montagnes'].includes(f.properties.genre)).map((f) => {
    const p = f.properties, zone = f.geometry.type === 'MultiPolygon';
    return { id: f.id, genre: p.genre === 'montagnes' ? 'montagnes' : p.sous_type, fort: p.force === 'fort', force: p.force ?? null, lieu: p.lieu?.[0] || '', quantite: p.quantite || '', base: p.base ?? null, sommet: p.sommet ?? null, vent: p.vent_surface_kt ?? null,
      nl: !!p.douteux, contour: zone && !p.contour_douteux, trace: p.trace || [], polys: zone ? f.geometry.coordinates : [], repere: p.repere || (zone ? null : f.geometry.coordinates), extrait: p.extrait, renvoi: p.renvoi || '' };
  }));
  return memo.get(c.geo);
}
const dansAnneau = (f, x, y) => { let k = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) if (f[i][1] > y !== f[j][1] > y && x < (f[j][0] - f[i][0]) * (y - f[i][1]) / (f[j][1] - f[i][1]) + f[i][0]) k = !k; return k; };
/** Le point est dans la zone, dont le contour est sûr. */
export const dansZone = (z, lon, lat) => z.contour && z.polys.some((p) => dansAnneau(p[0], lon, lat) && !p.slice(1).some((n) => dansAnneau(n, lon, lat)));

export const NOMS = { givrage: 'ICE', turbulence: 'TURB', ondes: 'MTW', CB: 'CB', TCU: 'TCU', montagnes: 'MT OBSC', inconnu: 'NON LU' };
export const nomDanger = (z) => [NOMS[z.genre], ['givrage', 'turbulence'].includes(z.genre) && z.force ? (z.fort ? 'SEV' : 'MOD') : '', z.quantite, z.lieu].filter(Boolean).join(' ');
const alt = (v) => (v === null ? '///' : typeof v === 'number' ? String(v).padStart(3, '0') : v);
/** Tranche telle qu'écrite sur la carte (centaines de ft, XXX au-dessus de 150). */
export const trancheDanger = (z) => (['ondes', 'montagnes'].includes(z.genre) ? '' : z.base === null && z.sommet === null ? 'NON LU' : `${alt(z.base)} – ${alt(z.sommet)}`);
export const enPieds = (v) => (v === 'SFC' ? 0 : v === 'XXX' ? Infinity : v * 100);

/** Isotherme 0 °C écrit au plus près d'un point : { ft, d (NM), t } (120 NM au plus) ; SFC → 0. */
export function iso0A(lon, lat, t, cartes = lues()) {
  const c = carteA(t, cartes); if (!c) return null;
  const l = points0(c).map((p) => ({ ft: p.ft, d: nm([lon, lat], p.ou), t: c.t })).sort((a, b) => a.d - b.d);
  return l[0]?.d <= 120 ? l[0] : null;
}
const points0 = (c) => c.geo.features.filter((f) => f.properties.genre === 'isotherme' && f.properties.zero !== null && f.properties.zero !== undefined).map((f) => ({ ft: enPieds(f.properties.zero), ou: f.geometry.coordinates }));
/** Isotherme 0 °C le long d'une route, pondéré par la distance aux valeurs écrites : [ft|null]. */
export function iso0Route(points, t, cartes = lues()) {
  const c = carteA(t, cartes); if (!c) return null;
  const P = points0(c);
  return points.map((q) => { const l = P.map((p) => ({ ft: p.ft, d: nm([q.lon, q.lat], p.ou) })).filter((x) => x.d <= 160); if (!l.length) return null; let s = 0, w = 0; for (const x of l) { const k = ((1.02 - x.d / 160) / (x.d + 25)) ** 2; s += k * x.ft; w += k; } return s / w; });
}

/* ---------- Appareil : cartes et réglage ---------- */
let bdd = null;
const ouvrir = () => (bdd ??= new Promise((ok, non) => { const r = indexedDB.open('temsi', 1); r.onupgradeneeded = () => r.result.createObjectStore('cartes', { keyPath: 'cle' }); r.onsuccess = () => ok(r.result); r.onerror = () => { bdd = null; non(r.error); }; }));
const faire = async (mode, f) => { const s = (await ouvrir()).transaction('cartes', mode).objectStore('cartes'); return new Promise((ok, non) => { const r = f(s); r.onsuccess = () => ok(r.result); r.onerror = () => non(r.error); }); };
const depuis = (o) => ({ t: o.t, origine: o.origine, geo: o.geo || null, recuperee: o.recuperee, motif: o.motif || null, cle: o.cle, image: o.image ? async () => o.image : null });
/** Cartes gardées sur l'appareil ; celles de plus de 48 h sont effacées. */
export async function relire() {
  if (etat.exemple) return;
  try {
    const l = await faire('readonly', (s) => s.getAll());
    for (const o of l.filter((o) => Date.now() - o.t > 48 * H)) await faire('readwrite', (s) => s.delete(o.cle));
    etat.cartes = l.filter((o) => Date.now() - o.t <= 48 * H).map(depuis).sort((a, b) => a.t - b.t);
  } catch { /* stockage refusé : cartes en mémoire seulement */ }
}
async function garder(o) {
  const c = depuis(o); etat.cartes = [...etat.cartes.filter((x) => x.cle !== o.cle), c].sort((a, b) => a.t - b.t);
  try { await faire('readwrite', (s) => s.put(o)); } catch { /* idem */ }
}
export async function importer(blob, t) { await garder({ cle: `M${t}`, t, origine: 'IMPORT', geo: null, image: blob, recuperee: Date.now() }); }
export async function effacer(cle) {
  etat.cartes = etat.cartes.filter((c) => c.cle !== cle);
  try { await faire('readwrite', (s) => s.delete(cle)); } catch { /* idem */ }
}

const CLE = 'temsi-acces';
export function acces() { try { const a = JSON.parse(localStorage.getItem(CLE)); return a?.depot && a?.jeton ? a : null; } catch { return null; } }
export const depotValide = (d) => /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(d);
export function regler(depot, jeton) { localStorage.setItem(CLE, JSON.stringify({ depot, jeton })); }
/** Efface le jeton et les cartes venues du dépôt. */
export async function oublier() {
  try { localStorage.removeItem(CLE); } catch { /* sans importance */ }
  for (const c of etat.cartes.filter((x) => x.origine === 'AUTO')) await effacer(c.cle);
  etat.auto = { etat: 'arret', essai: null, serveur: null };
}
class Refus extends Error {}
/** Le jeton part seulement vers api.github.com, dans l'en-tête, jamais dans une adresse. */
async function demander(a, fichier) {
  const r = await fetch(`${API}/repos/${a.depot}/contents/${encodeURIComponent(fichier)}?ref=donnees`, { headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${a.jeton}` }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (r.ok) return r;
  throw new Refus(r.status === 401 ? 'JETON REFUSÉ' : r.status === 404 ? 'DÉPÔT OU DONNÉES INTROUVABLES' : r.status === 403 || r.status === 429 ? 'ACCÈS REFUSÉ' : 'INDISPO');
}
let cours = null;
/** Reprend l'index et les cartes nouvelles. Appels simultanés réunis. */
export function synchroniser() {
  const a = acces();
  if (!a || etat.exemple) return Promise.resolve();
  return (cours ??= (async () => {
    try {
      const i = await (await demander(a, 'index.json')).json();
      if (i?.version !== 1 || !Array.isArray(i.cartes)) throw new Refus('INDEX NON LU');
      for (const c of i.cartes) {
        const t = Date.parse(c.validite), cle = `A${t}`, deja = etat.cartes.find((x) => x.cle === cle);
        if (!Number.isFinite(t) || Date.now() - t > 48 * H || (deja && deja.recuperee === Date.parse(c.recuperee))) continue;
        const geo = c.lecture ? await (await demander(a, c.lecture)).json() : null, image = await (await demander(a, c.carte)).blob();
        if (acces()?.jeton !== a.jeton) return;  // jeton effacé pendant la reprise
        await garder({ cle, t, origine: 'AUTO', geo, image, motif: c.motif, recuperee: Date.parse(c.recuperee) });
      }
      etat.auto = { etat: 'ok', essai: Date.now(), serveur: i.etat || null };
    } catch (e) { etat.auto = { ...etat.auto, etat: e instanceof Refus ? e.message : 'INDISPO', essai: Date.now() }; } finally { cours = null; }
  })());
}

/** TEMSI le long d'une route : zones traversées [{ z, d0, d1 }], fronts coupés [{ d, front, interp }], isotherme [ft]. */
export function surRoute(trajet, t, cartes = lues(), n = 160) {
  const c = carteA(t, cartes), f = frontsA(t, cartes), pts = Array.from({ length: n + 1 }, (_, i) => trajet.point(trajet.total * i / n)), zones = [], fronts = [];
  for (const z of dangersDe(c)) {
    if (!z.contour) continue; let a = null;
    pts.forEach((p, i) => { const o = dansZone(z, p.lon, p.lat); if (o && a === null) a = i; if (a !== null && (!o || i === n)) { const d0 = pts[a].d, d1 = pts[o ? i : i - 1].d; if (d1 - d0 > trajet.total * .03) zones.push({ z, d0, d1 }); a = null; } });
  }
  for (const u of f?.fronts || []) for (let i = 1; i < pts.length; i++) for (let j = 1; j < u.ligne.length; j++) {
    const [p, q, [ax, ay], [bx, by]] = [pts[i - 1], pts[i], u.ligne[j - 1], u.ligne[j]], rx = q.lon - p.lon, ry = q.lat - p.lat, sx = bx - ax, sy = by - ay, D = rx * sy - ry * sx; if (!D) continue;
    const k = ((ax - p.lon) * sy - (ay - p.lat) * sx) / D, v = ((ax - p.lon) * ry - (ay - p.lat) * rx) / D;
    // Côté vers lequel il avance le long de la route : signe du produit de la route et de la normale des symboles
    if (k >= 0 && k < 1 && v >= 0 && v < 1) fronts.push({ d: p.d + (q.d - p.d) * k, front: u, leger: !!(u.interp || u.fixe), avant: (rx * sy - ry * sx) * (u.symboles_a_droite ? 1 : -1) > 0 });
  }
  return { heure: c?.t ?? null, zones, fronts, iso: iso0Route(pts, t, cartes) };
}
