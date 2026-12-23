// Éléments de dessin communs aux scènes : ciel, relief, pluie, brume, manche à air, codes.
import { alea, nuage } from './nuages.js';

export const POLICE = 'B612, system-ui, sans-serif';
/** Prépare un canvas à la taille affichée. */
export function toile(k, max = 2) {
  const w = k.clientWidth, h = k.clientHeight, r = Math.min(max, devicePixelRatio || 1), g = k.getContext('2d');
  if (k.width !== Math.round(w * r) || k.height !== Math.round(h * r)) { k.width = Math.round(w * r); k.height = Math.round(h * r); }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
  return { g, w, h, r };
}
/** Échelle d'altitude resserrée vers le haut : les basses couches prennent la place. */
export const echelle = (haut, sol, max, e = .52) => (ft) => sol - (sol - haut) * Math.max(0, Math.min(ft, max * 1.4) / max) ** e;
export function ciel(g, x, w, y, h, lum) { const d = g.createLinearGradient(0, y, 0, y + h); lum.ciel.forEach((c, i) => d.addColorStop(i / 2, c)); g.fillStyle = d; g.fillRect(x, y, w, h); }
export function etoiles(g, w, h, nuit, graine = 3) {
  if (nuit < .5) return;
  const r = alea(graine); g.save(); g.fillStyle = '#dfe9f2';
  for (let i = 0; i < w * h / 2600; i++) { const x = r() * w, y = r() ** 1.6 * h, s = r(); g.globalAlpha = (nuit - .4) * (.15 + .6 * s * s) * (1 - y / h); g.beginPath(); g.arc(x, y, .4 + .7 * s * s, 0, 7); g.fill(); }
  g.restore();
}
export const encre = (lum) => ({ clair: '#f3f8fb', ombre: lum.nuit > .5 ? '#08121cb0' : '#17324a80', surNuage: lum.nuit > .6 ? '#07121d' : '#16293a' });

/** Pose l'image d'un nuage. Renvoie false si elle n'est pas encore calculée. */
export function poser(g, o, x0, base, lum, ech, alpha = 1) {
  const im = nuage(o, lum, ech); if (!im) return false;
  g.save(); g.globalAlpha *= alpha; g.drawImage(im.c, x0 + im.x, base + im.y, im.w, im.h); g.restore();
  return true;
}
/** Comme poser, les bords latéraux et la base estompés : nuage vu par satellite, sans limite nette. */
export function poserFondu(g, o, x0, base, lum, ech, alpha = 1) {
  const im = nuage(o, lum, ech); if (!im) return false;
  const k = document.createElement('canvas'), W = k.width = im.c.width, H = k.height = im.c.height, u = k.getContext('2d'); u.drawImage(im.c, 0, 0);
  u.globalCompositeOperation = 'destination-in';
  for (const [d, arrets] of [[u.createLinearGradient(0, 0, W, 0), [[0, 0], [.12, .12], [.32, 1], [.68, 1], [.88, .12], [1, 0]]], [u.createLinearGradient(0, 0, 0, H), [[0, 1], [.5, 1], [.85, .3], [1, 0]]]]) { for (const [p, a] of arrets) d.addColorStop(p, `rgba(0,0,0,${a})`); u.fillStyle = d; u.fillRect(0, 0, W, H); }
  g.save(); g.globalAlpha *= alpha; g.drawImage(k, x0 + im.x, base + im.y, im.w, im.h); g.restore();
  return true;
}
/** Précipitations d'un groupe de temps : { genre, force, averse, code } ou null. */
export function precipitation(temps) {
  for (const w of temps || []) {
    if (w.voisinage) continue;
    const genre = w.phen.find((p) => ['RA', 'DZ', 'SN', 'SG', 'PL', 'GR', 'GS', 'UP', 'IC'].includes(p));
    if (genre || /^[+-]?(SH|TS)$/.test(w.code)) return { genre: genre || (w.desc.includes('SH') ? 'RA' : null), force: { '-': .55, '+': 1.9 }[w.intensite] || 1.05, averse: w.desc.includes('SH') || w.desc.includes('TS'), code: w.code };
  }
  return null;
}
export const orage = (e) => (e?.temps || []).some((w) => w.desc.includes('TS') && !w.voisinage);

/** Voile de pluie entre un nuage et le sol. */
export function voile(g, x0, x1, y0, y1, p, lum, uni = false) {
  if (!p?.genre) return;
  const d = g.createLinearGradient(x0, 0, x1, 0), c = lum.nuit > .5 ? '150,175,196' : '88,112,134', a = Math.min(.55, .16 + .16 * p.force);
  if (uni) d.addColorStop(0, `rgba(${c},${a})`);
  else if (p.averse) for (let i = 0; i <= 12; i++) d.addColorStop(i / 12, `rgba(${c},${i === 0 || i === 12 ? 0 : a * (.55 + .75 * Math.abs(Math.sin(i * 2.4)))})`);
  else { d.addColorStop(0, `rgba(${c},0)`); d.addColorStop(.14, `rgba(${c},${a})`); d.addColorStop(.86, `rgba(${c},${a})`); d.addColorStop(1, `rgba(${c},0)`); }
  const L = Math.ceil(x1 - x0), H = Math.ceil(y1 - y0); if (L < 1 || H < 1) return;
  const k = document.createElement('canvas'); k.width = L; k.height = H; const o = k.getContext('2d'), f = o.createLinearGradient(0, 0, 0, Math.min(H, 34));  // naît dans le nuage
  o.translate(-x0, 0); o.fillStyle = d; o.fillRect(x0, 0, L, H); o.globalCompositeOperation = 'destination-in'; f.addColorStop(0, '#0000'); f.addColorStop(1, '#000'); o.fillStyle = f; o.fillRect(x0, 0, L, H);
  g.drawImage(k, x0, y0);
}
/** Gouttes ou flocons à l'instant s (secondes) ; `sol(x)` donne la hauteur du sol. */
export function gouttes(g, x0, x1, y0, sol, p, s, lum, penche = .2, graine = 1) {
  if (!p?.genre) return;
  const r = alea(graine * 71 + 9), neige = ['SN', 'SG', 'IC'].includes(p.genre), dur = ['GR', 'GS', 'PL'].includes(p.genre), fine = p.genre === 'DZ', bas = Math.max(sol(x0), sol(x1), sol((x0 + x1) / 2)), H = bas - y0;
  if (H < 4) return;
  const n = Math.min(520, (x1 - x0) * H / (neige ? 260 : fine ? 210 : 300) * p.force), v = neige ? 26 : fine ? 90 : dur ? 420 : 330;
  g.save(); g.lineCap = 'round'; g.strokeStyle = g.fillStyle = lum.nuit > .5 ? '#c4d8e8' : '#eaf3f9';
  for (let i = 0; i < n; i++) {
    const u = r(), k = r(), t = (r() + s * v * (.8 + .4 * k) / H) % 1, y = y0 + t * H; let x = x0 + u * (x1 - x0) - (y - y0) * penche;
    if (neige) x += Math.sin(s * 1.3 + i) * 5;
    if (x < x0 || x > x1 || y > sol(x) - 1) continue;
    g.globalAlpha = (.28 + .5 * k) * Math.min(1, 6 * t) * Math.min(1, 5 * Math.min(u, 1 - u) + .15);
    if (neige || dur) { g.beginPath(); g.arc(x, y, neige ? .9 + 1.1 * k : 1.3, 0, 7); g.fill(); } else { const L = fine ? 3 : 8 + 9 * k; g.lineWidth = fine ? .9 : 1.1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - L * penche, y + L); g.stroke(); }
  }
  g.restore();
}
export function eclair(g, x, y0, y1, graine = 1) {
  const r = alea(graine * 53), n = 9; g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y0); let u = x;
  for (let i = 1; i <= n; i++) { u += (r() - .5) * 15; g.lineTo(u, y0 + (y1 - y0) * i / n); }
  g.shadowColor = '#cfe0ff'; g.shadowBlur = 12; g.strokeStyle = '#fffbe6'; g.lineWidth = 2; g.stroke(); g.restore();
}
/** Épaisseur de la brume : 0 (rien) à 1 (opaque) d'après la visibilité en m. */
export const force = (vis) => (vis === null || vis === undefined || vis >= 9000 ? 0 : Math.min(.96, 1 - .72 * (vis / 9000) ** .55));
const blanc = (lum, a) => { const c = lum.haut.map((v, i) => Math.round(255 * Math.min(1, v * .95 + lum.soleil[i] * .42 + .04))); return `rgba(${c.join()},${a})`; };
export function brume(g, x0, x1, haut, bas, f, lum, fondu = 0) {
  if (f <= 0 || x1 <= x0) return;
  const k = document.createElement('canvas'); k.width = 64; k.height = 64; const c = k.getContext('2d'), v = c.createLinearGradient(0, 0, 0, 64);
  v.addColorStop(0, blanc(lum, 0)); v.addColorStop(.45, blanc(lum, f * .62)); v.addColorStop(1, blanc(lum, f)); c.fillStyle = v; c.fillRect(0, 0, 64, 64);
  if (fondu) { c.globalCompositeOperation = 'destination-in'; const m = c.createLinearGradient(0, 0, 64, 0), q = Math.min(.45, fondu / (x1 - x0)); m.addColorStop(0, '#0000'); m.addColorStop(q, '#000'); m.addColorStop(1 - q, '#000'); m.addColorStop(1, '#0000'); c.fillStyle = m; c.fillRect(0, 0, 64, 64); }
  g.drawImage(k, x0, haut, x1 - x0, bas - haut);
}
/** Manche à air vue de côté. cote : -1 à 1, sens vers lequel le vent souffle à l'écran ; plus horizontale quand il forcit. */
export function manche(g, x, y, cote, kt, L = 40, s = 0) {
  const e = L / 40, a = kt === null ? 1.45 : (1 - Math.min(kt, 15) / 15) * 1.35 + .04 * Math.sin(s * 5) * Math.min(1, kt / 8), sens = cote < 0 ? -1 : 1, raccourci = .55 + .45 * Math.abs(cote);
  g.save(); g.translate(x, y); g.strokeStyle = '#dfe8ed'; g.lineWidth = 2 * e; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
  g.translate(0, -L + 5 * e); g.scale(sens, 1); g.rotate(a);
  for (let i = 0; i < 5; i++) { const p = i * 8 * e * raccourci, q = p + 8 * e * raccourci, h = (k) => (6 - k * .75) * e, o = Math.sin(s * 7 - i * 1.1) * i * .28 * e * Math.min(1, (kt || 0) / 6); g.fillStyle = i % 2 ? '#f4f6f6' : '#e4572e'; g.beginPath(); g.moveTo(p, -h(i) + o); g.lineTo(q, -h(i + 1) + o); g.lineTo(q, h(i + 1) + o); g.lineTo(p, h(i) + o); g.fill(); }
  g.restore();
}
/** Étiquettes sans chevauchement : essaie les places proposées dans l'ordre. */
export class Placeur {
  constructor(g, w, h) { this.g = g; this.w = w; this.h = h; this.pris = []; this.souples = []; }
  bloquer(x, y, w, h) { this.pris.push([x, y, w, h]); }
  /** Place qu'une étiquette importante peut prendre faute de mieux. */
  reserver(x, y, w, h) { this.souples.push([x, y, w, h]); }
  touche(x, y, w, h, l = this.pris) { return l.some((b) => x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h); }
  libre(x, y, w, h) { return x >= 1 && y >= 1 && x + w <= this.w - 1 && y + h <= this.h - 1 && !this.touche(x, y, w, h); }
  /** Rend la place prise, ou null. places : [[xCentre, yCentre]]. o : { t taille, gras, c couleur, halo, muet : réserve sans écrire }. */
  ecrire(s, places, o = {}) {
    const g = this.g, t = o.t || 12; g.save(); g.font = `${o.gras ? 700 : 400} ${t}px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(s).width;
    const ici = ([x, y]) => [x - w / 2 - 3, y - t / 2 - 2, w + 6, t + 4], ok = places.filter((q) => this.libre(...ici(q))), p = ok.find((q) => !this.touche(...ici(q), this.souples)) || ok[0];
    if (p) {
      this.bloquer(p[0] - w / 2 - 3, p[1] - t / 2 - 2, w + 6, t + 4);
      if (!o.muet) this.tracer(s, p, o);
    }
    g.restore(); return p || null;
  }
  tracer(s, p, o = {}) {
    const g = this.g; g.save(); g.font = `${o.gras ? 700 : 400} ${o.t || 12}px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (o.halo) { g.strokeStyle = o.halo; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeText(s, ...p); }
    g.fillStyle = o.c || '#f3f8fb'; g.fillText(s, ...p);
    g.restore();
  }
}
export function graduations(g, w, y, x, niveaux, lum, traits = true, codes = true, P = null) {
  g.save(); g.font = `11px ${POLICE}`; g.textBaseline = 'middle'; g.textAlign = 'left'; const e = encre(lum);
  // Échelle basse : les cotes trop serrées sont omises, les plus utiles d'abord
  const cotes = []; for (const a of [1000, 3000, 10000, 5000, 2000, 7000]) if (niveaux.includes(a) && cotes.every((b) => Math.abs(y(a) - y(b)) >= 13)) cotes.push(a);
  for (const a of niveaux) { if (traits) { g.fillStyle = '#ffffff1f'; g.fillRect(x + 38, y(a), w - x - 38, 1); } if (!codes || !cotes.includes(a) || P?.touche(x - 2, y(a) - 6, 36, 12)) continue; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = e.ombre; g.strokeText(a, x, y(a)); g.fillStyle = '#e6eff5'; g.fillText(a, x, y(a)); }
  g.restore();
}
