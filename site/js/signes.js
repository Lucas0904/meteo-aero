// Signes des cartes TEMSI dessinés sur un canevas : fronts et dangers.
export const COULEUR_TEMSI = '#8a1538';
const FRONT = { chaud: '#d8232a', froid: '#1f4fd8', occlus: '#a52ac4', stationnaire: '#d8232a' };

/** Courbe lissée passant par les points [x, y] (px). */
function lisser(l, n = 5) {
  if (l.length < 3) return l;
  const out = [];
  for (let i = 0; i < l.length - 1; i++) {
    const [a, b, c, d] = [l[Math.max(0, i - 1)], l[i], l[i + 1], l[Math.min(l.length - 1, i + 2)]];
    for (let k = 0; k < n; k++) { const t = k / n; out.push([0, 1].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  }
  out.push(l.at(-1)); return out;
}
/**
 * Front : ligne et symboles du côté du déplacement. leger : position interpolée ou d'une autre heure.
 * Renvoie le milieu de la ligne { x, y, nx, ny } (normale du côté des symboles).
 */
export function front(g, points, { sous_type: genre, symboles_a_droite: droite }, leger, taille = 7, fin = false) {
  const l = lisser(points), cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
  const L = cum.at(-1), en = (d) => { let i = 1; while (i < l.length - 1 && cum[i] < d) i++; const k = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), u = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) || 1; return { x: l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k, y: l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k, ux: (l[i][0] - l[i - 1][0]) / u, uy: (l[i][1] - l[i - 1][1]) / u }; };
  if (L < 4) return null;
  const c = FRONT[genre] || '#444', s = droite ? 1 : -1;
  const tracer = () => { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  if (!fin) { tracer(); g.strokeStyle = '#fbfcfad0'; g.lineWidth = leger ? 4.5 : 6; g.stroke(); }
  tracer(); g.strokeStyle = c; g.lineWidth = leger || fin ? 1.6 : 2.8; if (leger) g.setLineDash([9, 5]); g.stroke(); g.setLineDash([]);
  const pas = taille * 4.2, n = Math.max(1, Math.floor((L - taille) / pas)), d0 = (L - (n - 1) * pas) / 2;
  for (let i = 0; i < n; i++) {
    const p = en(d0 + i * pas), rond = genre === 'chaud' || (genre !== 'froid' && i % 2 === 0), r = taille;
    g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.uy, p.ux)); g.scale(1, s); g.beginPath();
    if (rond) g.arc(0, 0, r * .92, 0, Math.PI); else { g.moveTo(-r, 0); g.lineTo(0, r * 1.45); g.lineTo(r, 0); }
    g.closePath(); g.fillStyle = leger ? '#fbfcfa' : c; g.strokeStyle = c; g.lineWidth = leger ? 1.5 : 1; g.fill(); g.stroke(); g.restore();
  }
  g.restore();
  const m = en(L / 2); return { x: m.x, y: m.y, nx: -m.uy * s, ny: m.ux * s };
}
/** Flèche de déplacement ; cap en degrés vrais, nord en haut. Renvoie la boîte occupée et la place de la vitesse. */
export function fleche(g, x, y, cap, texte, leger, long = 34) {
  const a = cap * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), X = x + dx * long, Y = y + dy * long;
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [c, e] of [['#fbfcfae0', 6], ['#13263a', leger ? 1.5 : 2.4]]) {
    g.strokeStyle = c; g.lineWidth = e; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y);
    for (const s of [-1, 1]) { g.moveTo(X, Y); g.lineTo(X - dx * 9 + s * dy * 5.5, Y - dy * 9 - s * dx * 5.5); } g.stroke();
  }
  g.font = '700 12px B612'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(texte).width, tx = X + dx * (w / 2 + 6), ty = Y + dy * 13;
  g.restore();
  const boite = [Math.min(x, X, tx - w / 2) - 3, Math.min(y, Y, ty - 7) - 3, Math.max(x, X, tx + w / 2) - Math.min(x, X, tx - w / 2) + 6, Math.max(y, Y, ty + 7) - Math.min(y, Y, ty - 7) + 6];
  return { boite, texte, x: tx, y: ty };
}
/** Éclair, centré. */
export function foudre(g, x, y, k = 1) {
  g.save(); g.translate(x, y); g.scale(k, k); g.beginPath(); [[1.5, -8], [-4.5, 1], [-.6, 1], [-2, 8], [4.5, -2], [.6, -2]].forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 2.6; g.strokeStyle = '#3a2a00'; g.stroke(); g.fillStyle = '#ffd21f'; g.fill(); g.restore();
}
export function vitesse(g, { texte, x, y }) {
  g.save(); g.font = '700 12px B612'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#fbfcfaf0'; g.strokeText(texte, x, y); g.fillStyle = '#13263a'; g.fillText(texte, x, y); g.restore();
}

const TEXTE = { CB: 'CB', TCU: 'TCU', inconnu: '?' };
export const largeurSigne = (z) => (TEXTE[z.genre] ? TEXTE[z.genre].length * 8 + 10 : z.genre === 'montagnes' ? 30 : 24);
/** Signe d'un danger dans une pastille blanche de 22 px de haut, centrée en x, y. Fort : pastille pleine. */
export function signe(g, z, x, y, vif, ech = 1) {
  const w = largeurSigne(z), h = 22, c = COULEUR_TEMSI, plein = z.fort, enc = plein ? '#fff' : c;
  g.save(); g.translate(x, y); g.scale(ech, ech); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 5); g.fillStyle = plein ? c : '#fbfcfaf0'; g.fill(); g.strokeStyle = c; g.lineWidth = vif ? 3 : 1.4; g.stroke();
  g.strokeStyle = enc; g.fillStyle = enc; g.lineWidth = 1.9; g.lineCap = 'butt'; g.lineJoin = 'miter'; g.beginPath();
  if (TEXTE[z.genre]) { g.font = '700 11.5px B612'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(TEXTE[z.genre], 0, .8); }
  else if (z.genre === 'givrage') { g.arc(0, -6.5, 7, 0, Math.PI); for (const b of z.fort ? [-3.6, 0, 3.6] : [-2, 2]) { g.moveTo(b, -7.5); g.lineTo(b, 7.5); } g.stroke(); }
  else if (z.genre === 'turbulence') { const b = z.fort ? 1.8 : 0; g.moveTo(-9, 6 + b); g.lineTo(-5, 6 + b); g.lineTo(0, -6 + b); g.lineTo(5, 6 + b); g.lineTo(9, 6 + b); if (z.fort) { g.moveTo(-4, -4.4); g.lineTo(0, -8.4); g.lineTo(4, -4.4); } g.stroke(); }
  else if (z.genre === 'ondes') { g.moveTo(-9, 0); g.quadraticCurveTo(0, -9.5, 9, 0); g.quadraticCurveTo(0, 9.5, -9, 0); g.stroke(); }
  else if (z.genre === 'montagnes') { g.moveTo(-12, 6); g.lineTo(-6, -6); g.lineTo(0, 6); g.lineTo(6, -6); g.lineTo(12, 6); g.closePath(); g.fill(); }
  g.restore();
}
/** Même signe dans une page. */
export function image(z) {
  const r = 2, w = largeurSigne(z) + 4, k = document.createElement('canvas'); k.width = w * r; k.height = 26 * r; const g = k.getContext('2d'); g.scale(r, r); signe(g, z, w / 2, 13);
  return `<img src="${k.toDataURL()}" width="${w}" height="26" alt="">`;
}
