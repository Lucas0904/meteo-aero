// Lumière du lieu à l'heure du curseur : palettes jour, couchant et nuit, mélangées selon la hauteur du soleil.
const RAD = Math.PI / 180;
/** Position du soleil : { h : hauteur (°), az : azimut (°) }. */
export function soleil(t, lat, lon) {
  const j = t / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * j) * RAD, L = (280.459 + .98564736 * j + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, o = 23.439 * RAD;
  const dec = Math.asin(Math.sin(o) * Math.sin(L)), H = (280.46061837 + 360.98564736629 * j + lon) * RAD - Math.atan2(Math.cos(o) * Math.sin(L), Math.cos(L));
  const h = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(H));
  return { h: h / RAD, az: (Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat * RAD) - Math.sin(lat * RAD) * Math.cos(H)) / RAD + 360) % 360 };
}
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
// h : hauteur du soleil. ciel du zénith à l'horizon ; relief du plus loin au plus près.
const ETAPES = [
  { h: -12, soleil: [.30, .37, .47], haut: [.20, .27, .36], bas: [.085, .12, .17], ciel: ['#070f18', '#13253a', '#2f465a'], relief: ['#33485a', '#1d2e3b', '#0d1719'], nuit: 1 },
  { h: -5, soleil: [.42, .38, .46], haut: [.26, .31, .43], bas: [.15, .17, .25], ciel: ['#0f2036', '#35496a', '#a07f86'], relief: ['#5b5f74', '#343f4f', '#141e23'], nuit: .55 },
  { h: 0, soleil: [.98, .56, .34], haut: [.38, .38, .50], bas: [.25, .23, .32], ciel: ['#22456e', '#7c86a0', '#efb283'], relief: ['#a48f8f', '#5f6070', '#27332f'], nuit: .12 },
  { h: 7, soleil: [.92, .74, .56], haut: [.40, .46, .58], bas: [.29, .31, .39], ciel: ['#2c6297', '#7ba5c4', '#ecd6bd'], relief: ['#a9b0b3', '#657a80', '#33483b'], nuit: 0 },
  { h: 18, soleil: [.80, .77, .72], haut: [.40, .48, .58], bas: [.33, .39, .47], ciel: ['#2f6ea6', '#7fb0d3', '#d6e5ec'], relief: ['#a9c0cd', '#6b8b93', '#3c5a49'], nuit: 0 },
];
const mel = (a, b, f) => a + (b - a) * f;
const mc = (a, b, f) => { const x = hex(a), y = hex(b); return `rgb(${x.map((v, i) => Math.round(mel(v, y[i], f))).join()})`; };
/** Palette pour une hauteur du soleil (°) ; cote : côté éclairé, de -1 (gauche) à 1 (droite). */
export function palette(h, cote = -.5) {
  h = Math.max(-12, Math.min(18, h));
  let i = 0; while (i < ETAPES.length - 2 && h >= ETAPES[i + 1].h) i++;
  const a = ETAPES[i], b = ETAPES[i + 1], f = (h - a.h) / (b.h - a.h), m = (c) => a[c].map((v, k) => mel(v, b[c][k], f)), cc = (c) => a[c].map((v, k) => mc(v, b[c][k], f));
  const nuit = mel(a.nuit, b.nuit, f); if (nuit > .6) cote = -.5;
  const haut = nuit > .6 ? 48 : Math.max(9, Math.min(58, h * 1.2 + 9)), y = Math.sin(haut * RAD), x = cote * Math.cos(haut * RAD), n = Math.hypot(x, y, .55);
  return { cle: `${h}/${cote}`, h, nuit, soleil: m('soleil'), haut: m('haut'), bas: m('bas'), ciel: cc('ciel'), relief: cc('relief'), S: [x / n, y / n, .55 / n] };
}
export const REPERES = ETAPES.map((e) => e.h);
/** vers : azimut (°) regardé par l'observateur ; décide du côté éclairé. Pas de 1,5° : les images de nuages resservent. */
export function lumiere(t, lat, lon, vers = 0) {
  const s = soleil(t, lat, lon);
  return palette(Math.round(s.h / 1.5) * 1.5, Math.round(Math.sin((s.az - vers) * RAD) * 2) / 2 || -.25);
}
