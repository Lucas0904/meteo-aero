// Altitude du sol. France et abords : tuiles du site (scripts/construire-relief.py). Ailleurs : Terrain Tiles en direct.
const RAD = Math.PI / 180, Z = 8, N = 2 ** Z, FT = 3.28084, tuiles = new Map();
const ici = (x, y) => x >= 123 && x <= 135 && y >= 84 && y <= 95;
const X = (lon) => (lon + 180) / 360 * N, Y = (lat) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * N;
function charger(k) {
  if (tuiles.has(k)) return tuiles.get(k).p;
  const [x, y] = k.split('_').map(Number), local = ici(x, y), t = { a: null };
  t.p = new Promise((ok, non) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, 256, 256).data, a = t.a = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) a[i] = FT * (local ? 4810 * (d[i * 4] / 255) ** 2 : Math.max(0, d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768));
      ok();
    };
    im.onerror = () => { tuiles.delete(k); non(new Error('relief')); };
    im.src = local ? `fixe/relief/${k}.png` : `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;
  });
  tuiles.set(k, t);
  return t.p;
}
/** Charge les tuiles qui couvrent ces points [{lon, lat}]. */
export const preparer = (points) => Promise.all([...new Set(points.map((p) => `${Math.floor(X(p.lon))}_${Math.floor(Y(p.lat))}`))].map(charger));
/** Altitude du sol en ft ; null si la tuile manque. */
export function altitude(lon, lat) {
  const x = X(lon), y = Y(lat), a = tuiles.get(`${Math.floor(x)}_${Math.floor(y)}`)?.a;
  if (!a) return null;
  const u = x % 1 * 256 - .5, v = y % 1 * 256 - .5, i = Math.max(0, Math.min(254, Math.floor(u))), j = Math.max(0, Math.min(254, Math.floor(v))), f = Math.max(0, Math.min(1, u - i)), g = Math.max(0, Math.min(1, v - j)), k = j * 256 + i;
  return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + 256] * (1 - f) + a[k + 257] * f) * g;
}
/** Point à d km dans l'azimut az. */
export const vers = (lon, lat, az, d) => ({ lon: lon + d * Math.sin(az * RAD) / (111.2 * Math.cos(lat * RAD)), lat: lat + d * Math.cos(az * RAD) / 111.2 });

export const TRANCHES = [[1.5, 4], [4, 8], [8, 15], [15, 28], [28, 60]];
/**
 * Horizon vu d'un terrain : { az, tranches: [{ d, h: [hauteur angulaire (rad) par azimut] }] }, du plus loin au plus près.
 * L'azimut regardé est celui du relief le plus haut sur l'horizon.
 */
export async function panorama(t, champ = 100, n = 160) {
  const tour = Array.from({ length: 24 }, (_, i) => i * 15), loin = [3, 6, 10, 16, 24, 34, 46, 58];
  await preparer(tour.flatMap((a) => [0, ...loin, 60].map((d) => vers(t.lon, t.lat, a, d))));
  const sol = t.altitude ?? altitude(t.lon, t.lat) ?? 0;
  const angle = (az, d) => { const p = vers(t.lon, t.lat, az, d), h = altitude(p.lon, p.lat); return h === null ? 0 : ((h - sol) / FT / 1000 - d * d / 12742 * .87) / d; };
  let mieux = [-1, 0];
  for (const a of tour) { let s = 0; for (let k = -30; k <= 30; k += 6) s += Math.max(0, ...loin.map((d) => angle(a + k, d))); if (s > mieux[0]) mieux = [s, a]; }
  const az = mieux[1];
  return { az, champ, tranches: TRANCHES.map(([d0, d1]) => ({ d: [d0, d1], h: Array.from({ length: n }, (_, i) => { let m = -1; for (let k = 0; k < 14; k++) m = Math.max(m, angle(az - champ / 2 + champ * i / (n - 1), d0 + (d1 - d0) * k / 13)); return m; }) })).reverse() };
}
