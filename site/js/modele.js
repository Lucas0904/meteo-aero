// Modèle (Open-Meteo) et relief : récupération, puis valeurs en un point d'une coupe.
const API = 'https://api.open-meteo.com/v1/forecast';
export const NIVEAUX_HPA = [1000, 950, 925, 900, 850, 800, 700, 600, 500];
const CHAMPS = ['temperature', 'cloud_cover', 'wind_speed', 'wind_direction', 'geopotential_height'];
const FT = 3.28084, RAD = Math.PI / 180, NM = 1852;

/* ---------- Géométrie ---------- */
export function distance([lo1, la1], [lo2, la2]) {  // en NM
  const a = Math.sin((la2 - la1) * RAD / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin((lo2 - lo1) * RAD / 2) ** 2;
  return 2 * 6371000 / NM * Math.asin(Math.min(1, Math.sqrt(a)));
}
/** Route découpée en n points réguliers : { total, points:[{d, lon, lat}], etapes:[d] } (d en NM). */
export function route(terrains, n) {
  const p = terrains.map((t) => [t.lon, t.lat]), etapes = [0];
  for (let i = 1; i < p.length; i++) etapes.push(etapes[i - 1] + distance(p[i - 1], p[i]));
  const total = etapes.at(-1), points = [];
  for (let k = 0; k < n; k++) {
    const d = total * k / (n - 1);
    let i = 1;
    while (i < p.length - 1 && d > etapes[i]) i++;
    const f = etapes[i] > etapes[i - 1] ? (d - etapes[i - 1]) / (etapes[i] - etapes[i - 1]) : 0;
    points.push({ d, lon: p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, lat: p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f });
  }
  return { total, points, etapes };
}

/* ---------- Modèle ---------- */
export class Quota extends Error {}
const stock = 'modele-1';
async function appel(params) {
  const url = `${API}?${new URLSearchParams({ ...params, timeformat: 'unixtime', timezone: 'GMT', wind_speed_unit: 'kn' })}`;
  const boite = await globalThis.caches?.open(stock).catch(() => null);
  const garde = await boite?.match(url);
  if (garde && Date.now() - +garde.headers.get('x-recu') < 3600e3) return { recu: +garde.headers.get('x-recu'), donnees: await garde.json() };
  const vieux = async () => (garde ? { recu: +garde.headers.get('x-recu'), donnees: await garde.json() } : null);
  let r;
  try { r = await fetch(url); } catch (e) { const v = await vieux(); if (v) return v; throw e; }
  if (!r.ok) { const v = await vieux(); if (v) return v; throw r.status === 429 ? new Quota('QUOTA') : new Error(`${r.status}`); }
  const texte = await r.text(), recu = Date.now();
  if (boite) {
    for (const k of await boite.keys()) { const x = await boite.match(k); if (recu - +x.headers.get('x-recu') > 12 * 3600e3) boite.delete(k); }
    await boite.put(url, new Response(texte, { headers: { 'x-recu': String(recu), 'content-type': 'application/json' } })).catch(() => {});
  }
  return { recu, donnees: JSON.parse(texte) };
}
const pos = (v) => (Math.round(v * 100) / 100).toFixed(2);

/** Colonnes du modèle le long d'une route : une requête, de −6 h à +24 h. */
export async function colonnes(points) {
  const hourly = [...CHAMPS.flatMap((c) => NIVEAUX_HPA.map((p) => `${c}_${p}hPa`)), 'freezing_level_height'].join(',');
  const { recu, donnees } = await appel({ latitude: points.map((p) => pos(p.lat)).join(','), longitude: points.map((p) => pos(p.lon)).join(','), hourly, past_hours: 7, forecast_hours: 26 });
  return { recu, points: points.map((p) => p.d), series: [donnees].flat() };
}
/** Isotherme 0 °C (ft AMSL) au-dessus d'un terrain, heure par heure. */
export async function isotherme0(t) {
  const { recu, donnees } = await appel({ latitude: pos(t.lat), longitude: pos(t.lon), hourly: 'freezing_level_height', past_hours: 7, forecast_hours: 26 });
  return { recu, heures: donnees.hourly.time, valeurs: donnees.hourly.freezing_level_height.map((v) => (v === null ? null : v * FT)) };
}

const mel = (a, b, f) => (a === null || a === undefined || b === null || b === undefined ? null : a + (b - a) * f);
/** Colonnes à l'heure t : pour chaque point, niveaux triés [{ft, hpa, temp, nuage, u, v}]. */
export function profils(m, t) {
  const s = t / 1000;
  return m.series.map((serie) => {
    const h = serie.hourly, k = h.time.findIndex((x) => x > s);
    const i = k > 0 ? k - 1 : s === h.time.at(-1) ? h.time.length - 1 : -1;
    if (i < 0) return [];
    const j = Math.min(i + 1, h.time.length - 1), f = j > i ? (s - h.time[i]) / (h.time[j] - h.time[i]) : 0;
    return NIVEAUX_HPA.map((hpa) => {
      const v = (c) => mel(h[`${c}_${hpa}hPa`]?.[i], h[`${c}_${hpa}hPa`]?.[j], f);
      const uv = (q) => { const a = h[`wind_speed_${hpa}hPa`]?.[q], d = h[`wind_direction_${hpa}hPa`]?.[q]; return a === null || a === undefined ? [null, null] : [-a * Math.sin(d * RAD), -a * Math.cos(d * RAD)]; };
      const [u1, v1] = uv(i), [u2, v2] = uv(j), z = v('geopotential_height');
      return { ft: z === null ? null : z * FT, hpa, temp: v('temperature'), nuage: v('cloud_cover'), u: mel(u1, u2, f), v: mel(v1, v2, f) };
    }).filter((n) => n.ft !== null).sort((a, b) => a.ft - b.ft);
  });
}
function dansColonne(col, ft) {
  if (!col?.length || ft > col.at(-1).ft) return null;
  let i = 1;
  while (i < col.length - 1 && col[i].ft < ft) i++;
  if (col.length < 2) return null;
  const a = col[i - 1], b = col[i], f = Math.max(0, (ft - a.ft) / (b.ft - a.ft)), o = {};
  for (const c of ['temp', 'nuage', 'u', 'v']) o[c] = mel(a[c], b[c], f);
  o.hpa = Math.exp(Math.log(a.hpa) + (Math.log(b.hpa) - Math.log(a.hpa)) * (ft - a.ft) / (b.ft - a.ft));
  return o;
}
/** Valeurs du modèle à la distance d (NM) et à l'altitude ft (AMSL) ; null hors du domaine. */
export function valeur(cols, dists, d, ft) {
  let i = dists.findIndex((x) => x >= d);
  if (i < 0) i = dists.length - 1;
  if (i === 0) i = 1;
  const a = dansColonne(cols[i - 1], ft), b = dansColonne(cols[i], ft);
  if (!a || !b) return null;
  const f = (d - dists[i - 1]) / (dists[i] - dists[i - 1]), o = {};
  for (const c of ['temp', 'nuage', 'u', 'v', 'hpa']) o[c] = mel(a[c], b[c], f);
  o.kt = o.u === null ? null : Math.hypot(o.u, o.v);
  o.dir = o.u === null ? null : (Math.atan2(-o.u, -o.v) / RAD + 360) % 360;
  o.givrage = o.temp !== null && o.nuage !== null && o.temp <= 0 && o.temp >= -20 && o.nuage >= 50;
  o.fl = Math.round((1 - (o.hpa / 1013.25) ** 0.190284) * 145366.45 / 100);
  return o;
}
export const octas = (n) => (n === null ? null : n >= 87 ? 'OVC' : n >= 56 ? 'BKN' : n >= 32 ? 'SCT' : n >= 12 ? 'FEW' : '');
/** Altitudes où la température vaut `cible`, colonne par colonne : [[ft, …], …]. */
export function isotherme(cols, cible) {
  return cols.map((c) => {
    const out = [];
    for (let i = 1; i < c.length; i++) {
      const a = c[i - 1], b = c[i];
      if (a.temp === null || b.temp === null || (a.temp - cible) * (b.temp - cible) > 0 || a.temp === b.temp) continue;
      out.push(a.ft + (b.ft - a.ft) * (cible - a.temp) / (b.temp - a.temp));
    }
    return out;
  });
}

/* ---------- Relief ---------- */
const TUILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium', Z = 8, tuiles = new Map();
function tuile(x, y) {
  const k = `${x}/${y}`;
  if (!tuiles.has(k)) {
    const p = new Promise((ok, non) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); ok(g.getImageData(0, 0, 256, 256).data); };
      im.onerror = () => { tuiles.delete(k); non(new Error('relief')); };
      im.src = `${TUILES}/${Z}/${k}.png`;
    });
    tuiles.set(k, p);
  }
  return tuiles.get(k);
}
/** Altitude du sol (ft) en chaque point ; la mer vaut 0. */
export function relief(points) {
  const n = 2 ** Z;
  return Promise.all(points.map(async ({ lon, lat }) => {
    const x = (lon + 180) / 360 * n, y = (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n;
    const d = await tuile(Math.floor(x), Math.floor(y)), i = (Math.floor(y % 1 * 256) * 256 + Math.floor(x % 1 * 256)) * 4;
    return Math.max(0, (d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768) * FT);
  }));
}
