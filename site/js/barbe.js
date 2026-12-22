/** Barbule de vent : dir = d'où vient le vent (°), 5, 10 et 50 kt. */
export function barbe(g, x, y, dir, kt, L = 20, couleur = '#13263a') {
  if (kt === null || dir === null || dir === undefined) return;
  g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = couleur; g.lineWidth = 1.3; g.lineCap = 'round';
  let n = Math.round(kt / 5) * 5;
  if (n < 5) { g.beginPath(); g.arc(0, 0, 2.5, 0, 7); g.stroke(); g.restore(); return; }
  g.rotate(dir * Math.PI / 180);  // la hampe pointe vers l'origine du vent
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
  let p = -L; const w = L * .45, pas = L * .17;
  for (; n >= 50; n -= 50) { g.beginPath(); g.moveTo(0, p); g.lineTo(w, p - pas * .4); g.lineTo(0, p + pas * 1.3); g.fill(); p += pas * 1.7; }
  for (; n >= 10; n -= 10) { g.beginPath(); g.moveTo(0, p); g.lineTo(w, p - pas); g.stroke(); p += pas; }
  if (n >= 5) { if (p === -L) p += pas; g.beginPath(); g.moveTo(0, p); g.lineTo(w * .55, p - pas * .55); g.stroke(); }
  g.restore();
}
