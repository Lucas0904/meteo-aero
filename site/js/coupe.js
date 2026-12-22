// Coupe verticale entre terrains : dessin à partir du modèle, du relief et des METAR/TAF.
import { barbe } from './barbe.js';
import { couches } from './donnees.js';
import { isotherme, octas, profils, valeur } from './modele.js';

const M = { g: 44, d: 44, h: 10, b: 24 };
const GRIS = { FEW: '#e3e9ed', SCT: '#d0d9df', BKN: '#b3c0c9', OVC: '#93a3af' };
export function repere(w, h, plafond, total) {
  const W = w - M.g - M.d, H = h - M.h - M.b;
  return { x: (d) => M.g + d / total * W, y: (ft) => M.h + H * (1 - ft / plafond), d: (x) => (x - M.g) / W * total, ft: (y) => (1 - (y - M.h) / H) * plafond, W, H };
}
export function dessinerCoupe(canvas, { trajet, modele, sol, t, plafond, etats }) {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = devicePixelRatio || 1;
  canvas.width = w * r; canvas.height = h * r;
  const g = canvas.getContext('2d'); g.scale(r, r);
  const q = repere(w, h, plafond, trajet.total), cols = modele ? profils(modele, t) : [], plein = cols.length > 1 && cols.every((c) => c.length > 1);
  g.fillStyle = '#eef4f8'; g.fillRect(M.g, M.h, q.W, q.H);
  g.save(); g.beginPath(); g.rect(M.g, M.h, q.W, q.H); g.clip();
  if (plein) {
    const pas = 4;
    for (let x = M.g; x < w - M.d; x += pas) for (let y = M.h; y < h - M.b; y += pas) {
      const v = valeur(cols, modele.points, q.d(x + pas / 2), q.ft(y + pas / 2));
      if (!v) continue;
      const c = octas(v.nuage);
      if (c) { g.fillStyle = GRIS[c]; g.fillRect(x, y, pas, pas); }
      if (v.givrage && (x + y - M.g - M.h) / pas % 3 === 0) { g.fillStyle = '#5b3fb5aa'; g.fillRect(x, y, 2, 2); }
    }
    g.textBaseline = 'alphabetic';
    for (const [cible, tirets] of [[0, []], [-10, [5, 5]]]) {
      const iso = isotherme(cols, cible); let etiq = null;
      g.strokeStyle = '#1c6fb8'; g.lineWidth = cible ? 1.2 : 2; g.setLineDash(tirets);
      for (let i = 1; i < iso.length; i++) for (const a of iso[i - 1]) {
        const b = [...iso[i]].sort((m, n) => Math.abs(m - a) - Math.abs(n - a))[0];
        if (b === undefined || Math.abs(b - a) > 3500) continue;
        g.beginPath(); g.moveTo(q.x(modele.points[i - 1]), q.y(a)); g.lineTo(q.x(modele.points[i]), q.y(b)); g.stroke();
        if (etiq === null && a < plafond * .97) etiq = q.y(a) - 6;
      }
      g.setLineDash([]);
      if (etiq !== null) { const s = cible ? '−10 °C' : '0 °C'; g.font = '700 11px B612'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(s, M.g + 6, etiq); g.fillStyle = '#1c6fb8'; g.fillText(s, M.g + 6, etiq); }
    }
    const n = Math.max(3, Math.floor(q.W / 90));
    for (let i = 0; i < n; i++) for (let ft = plafond / 10; ft < plafond; ft += plafond / 5) {
      const d = trajet.total * (i + .5) / n, v = valeur(cols, modele.points, d, ft);
      if (v) barbe(g, q.x(d), q.y(ft), v.dir, v.kt, 18, '#13263ab0');
    }
  }
  if (sol) {
    g.beginPath(); g.moveTo(M.g, h);
    sol.forEach((ft, i) => g.lineTo(q.x(trajet.points[i].d), q.y(ft)));
    g.lineTo(w - M.d, h); g.closePath(); g.fillStyle = '#6f7c70'; g.fill();
  }
  etats.forEach(({ terrain, etat }, i) => {
    const x = Math.max(M.g + 28, Math.min(w - M.d - 28, q.x(trajet.etapes[i])));
    for (const c of couches(etat?.etat)) {
      if (c.ft === null) continue;
      const y = q.y(terrain.altitude + c.ft);
      g.lineWidth = { FEW: 2, SCT: 3, BKN: 5, OVC: 7, VV: 7 }[c.couv] || 2; g.strokeStyle = '#13263a';
      g.beginPath(); g.moveTo(x - 24, y); g.lineTo(x + 24, y); g.stroke();
      g.font = '11px "B612 Mono"'; g.textAlign = 'center'; g.fillStyle = '#13263a'; g.fillText(c.code, x, y - 7); g.textAlign = 'left';
    }
  });
  g.restore();
  g.font = '11px B612'; g.fillStyle = '#5a6b7a'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.strokeStyle = '#13263a1a'; g.lineWidth = 1;
  const pasFt = plafond > 12000 ? 3000 : 2000;
  for (let ft = 0; ft <= plafond; ft += pasFt) { const y = q.y(ft); g.fillText(ft, M.g - 5, Math.max(M.h + 5, y)); g.beginPath(); g.moveTo(M.g, y); g.lineTo(w - M.d, y); g.stroke(); }
  g.textAlign = 'left';
  if (plein) for (let fl = 50; fl <= plafond / 100; fl += 25) {
    let ft = fl * 100;
    for (let i = 0; i < 6; i++) { const v = valeur(cols, modele.points, trajet.total, ft); if (v) ft += (fl - v.fl) * 100; }
    if (ft < plafond) g.fillText(`FL${String(fl).padStart(3, '0')}`, w - M.d + 5, q.y(ft));
  }
  g.fillStyle = '#13263a'; g.font = '700 12px B612'; let fin = -1;
  etats.forEach(({ terrain }, i) => { const l = g.measureText(terrain.oaci).width, x = Math.max(M.g - 10, Math.min(w - M.d - l + 10, q.x(trajet.etapes[i]) - l / 2)); if (x > fin) { g.fillText(terrain.oaci, x, h - 9); fin = x + l + 6; } });
  return { q, cols: plein ? cols : null };
}
