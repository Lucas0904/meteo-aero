// Mini-scènes de la carte : le ciel d'un terrain dans un disque. Quelques petits nuages communs, assemblés en 2D.
import { COUVERTURE, nuage } from './nuages.js';
import { ciel, echelle, force, orage, precipitation } from './dessin.js';
import { couches } from './donnees.js';
import { palette, soleil } from './lumiere.js';
import { visMin } from './terrain.js';

const EP = { FEW: 8, SCT: 9, BKN: 12, OVC: 13, VV: 13 }, disques = new Map();
/** Disque de rayon R pour l'état e ; null tant que ses nuages ne sont pas prêts. */
export function disque(e, a, t, R) {
  const r = Math.min(2, devicePixelRatio || 1), h = Math.round(soleil(t, a.lat, a.lon).h / 4) * 4, l = couches(e.etat), p = precipitation(e.etat.temps), v = visMin(e.etat), ts = orage(e.etat);
  const lum = palette(h), cle = [lum.cle, R, r, l.map((c) => c.code).join('+'), p?.code, v, ts].join();
  const deja = disques.get(cle); if (deja) return deja;
  const k = document.createElement('canvas'), D = 2 * R; k.width = k.height = D * r; const g = k.getContext('2d'); g.scale(r, r);
  g.beginPath(); g.arc(R, R, R, 0, 7); g.clip(); ciel(g, 0, D, 0, D, lum);
  const sol = D * .84, y = echelle(D * .1, sol, 12000); let pret = true;
  const poser = (o, x, yb) => { const n = nuage(o, lum, r); if (!n || n.y + n.h === undefined) { pret = false; return; } g.drawImage(n.c, x + n.x, yb + n.y, n.w, n.h); };
  for (const c of [...l].reverse()) {
    if (c.ft === null) continue;
    if (c.genre) poser({ genre: c.genre, w: c.genre === 'CB' ? 40 : 24, ep: c.genre === 'CB' ? 32 : 24, graine: 6 }, R - (c.genre === 'CB' ? 20 : 12), y(c.ft));
    const plein = COUVERTURE[c.couv] === 1, w = plein ? 64 : 48; poser({ couv: c.couv, w, ep: EP[c.couv] || 10, graine: 2 }, R - w / 2, Math.max(D * .3, y(c.ft)));
  }
  g.fillStyle = lum.relief[2]; g.fillRect(0, sol, D, D);
  const bas = l.filter((c) => c.ft !== null).map((c) => c.ft), y0 = Math.max(D * .3, y(bas.length ? Math.min(...bas) : 4000));
  if (p?.genre) {
    g.strokeStyle = g.fillStyle = '#eaf4fb'; g.lineWidth = 1.1; g.lineCap = 'round'; const n = p.force > 1.5 ? 11 : p.force > .8 ? 8 : 5;
    for (let i = 0; i < n; i++) { const x = 5 + (D - 10) * (i + .5) / n, yy = y0 + 1 + (sol - y0 - 4) * ((i * .618) % 1); g.globalAlpha = .9; g.beginPath(); if (['SN', 'SG', 'IC', 'GR', 'GS', 'PL'].includes(p.genre)) { g.arc(x, yy, 1.2, 0, 7); g.fill(); } else { g.moveTo(x, yy); g.lineTo(x - 1.3, yy + (p.genre === 'DZ' ? 2 : 5)); g.stroke(); } } g.globalAlpha = 1;
  }
  const f = force(v); if (f) { const d = g.createLinearGradient(0, D * .3, 0, D); const c = lum.nuit > .5 ? '150,166,182' : '232,238,241'; d.addColorStop(0, `rgba(${c},${f > .7 ? f * .45 : 0})`); d.addColorStop(.55, `rgba(${c},${f * .9})`); d.addColorStop(1, `rgba(${c},${f})`); g.fillStyle = d; g.fillRect(0, 0, D, D); }
  if (ts) { g.fillStyle = '#ffe14d'; g.beginPath(); for (const [x, yy] of [[2, -9], [-6, 3], [-1, 3], [-3, 11], [6, -2], [1, -2]]) g.lineTo(R + x, sol - 9 + yy * .9); g.closePath(); g.fill(); }
  if (!pret) return null;
  disques.set(cle, k); if (disques.size > 500) disques.delete(disques.keys().next().value);
  return k;
}
/** Couche qui fait le plafond, sinon la plus basse, en code. */
export function codePlafond(e) {
  const l = couches(e.etat), q = l.filter((c) => COUVERTURE[c.couv] > .6)[0] || l[0];
  return q ? q.code : e.etat.cavok ? 'CAVOK' : e.etat.ciel || '';
}
