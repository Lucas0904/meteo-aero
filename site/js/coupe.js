// Coupe verticale entre terrains : relief réel, nuages des METAR et TAF, satellite entre les terrains, isotherme du modèle.
import { COUVERTURE, amasDe } from './nuages.js';
import { POLICE, Placeur, brume, ciel, echelle, eclair, encre, etoiles, force, gouttes, graduations, manche, orage, poser, poserFondu, precipitation, toile, voile } from './dessin.js';
import { couches, km } from './donnees.js';
import { lumiere } from './lumiere.js';
import { isotherme, octas, profils, valeur } from './modele.js';
import { visMin } from './terrain.js';
import { barbe } from './barbe.js';
import { foudre, front as dessinerFront, largeurSigne, signe } from './signes.js';
import { enPieds, trancheDanger } from './temsi.js';

const RAD = Math.PI / 180, MAX = 12000, EP = { FEW: 24, SCT: 32, BKN: 42, OVC: 48, VV: 48 };
/** Repère de la coupe : distance (NM) et altitude (ft) en pixels, et retour. */
export function repere(w, h, trajet) {
  const marge = Math.max(46, Math.min(90, w * .07)), bas = h < 320, PIED = bas ? 38 : 58, HAUT = bas ? 38 : 50, sol = h - PIED - (bas ? 14 : 26), y = echelle(HAUT, sol, MAX), L = w - 2 * marge;
  return { marge, sol, y, PIED, HAUT, x: (d) => marge + d / trajet.total * L, d: (x) => (x - marge) / L * trajet.total, ft: (v) => MAX * Math.max(0, (sol - v) / (sol - HAUT)) ** (1 / .52), px: L / trajet.total };
}
/** Bornes en px où les nuages d'un METAR sont dessinés : 8 NM autour du terrain, au moins 56 px, sans dépasser la mi-chemin. */
export function zones(q, trajet, w) {
  const x = trajet.etapes.map(q.x), r = Math.max(56, 8 * q.px);
  return x.map((v, i) => [Math.max(i ? (x[i - 1] + v) / 2 : -40, v - r), Math.min(i < x.length - 1 ? (x[i + 1] + v) / 2 : w + 40, v + r)]);
}
/** Étendues nuageuses vues par le satellite : [{ d0, d1, sommet }] (sommet médian, ft, ou null). */
export function etendues(vue, trajet, d0, d1, pas = 1.5) {
  const out = []; let c = null;
  for (let d = d0; d <= d1 + pas / 2; d += pas) {
    const p = trajet.point(d), v = vue.lire(p.lon, p.lat);
    if (!v.nuage) { c = null; continue; }
    // Une étendue change quand le sommet saute de plus de 5000 ft
    if (!c || (v.sommet !== null && c.s.length && Math.abs(v.sommet - c.s.at(-1)) > 5000)) out.push(c = { d0: c ? d : d - pas / 2, d1: d, s: [] });
    c.d1 = d + pas / 2; if (v.sommet !== null) c.s.push(v.sommet);
  }
  return out.filter((e) => e.d1 - e.d0 >= pas).map((e) => ({ d0: e.d0, d1: e.d1, sommet: e.s.length ? e.s.sort((a, b) => a - b)[e.s.length >> 1] : null }));
}
const groupeVent = (v) => (!v ? '' : v.calme ? '00000KT' : `${v.dir === 'VRB' ? 'VRB' : v.dir === null ? '///' : String(v.dir).padStart(3, '0')}${String(v.kt).padStart(2, '0')}${v.rafale ? `G${v.rafale}` : ''}KT`);

export function dessinerCoupe(k, { trajet, sol: S, etats, t, sat, modele, futur, temsi, orages }, ech) {
  const { g, w, h } = toile(k), q = repere(w, h, trajet), { y, sol, PIED, HAUT } = q, m = trajet.point(trajet.total / 2), a = trajet.points[0], b = trajet.points.at(-1);
  const cap = Math.atan2((b.lon - a.lon) * Math.cos(m.lat * RAD), b.lat - a.lat) / RAD, lum = lumiere(t, m.lat, m.lon, cap - 90), enc = encre(lum), P = new Placeur(g, w, h), Z = zones(q, trajet, w);
  let pret = true; const nuit = lum.nuit > .5, d0 = q.d(0), d1 = q.d(w);
  ciel(g, 0, w, 0, sol + 20, lum);
  if (!etats.some((e) => couches(e.etat?.etat).some((c) => COUVERTURE[c.couv] > .6))) etoiles(g, w, sol * .7, lum.nuit);
  const G = [1000, 2000, 3000, 5000, 7000, 10000]; graduations(g, w, y, 10, G, lum, true, false); for (const f of G) P.reserver(6, y(f) - 7, 42, 14);
  P.bloquer(0, 0, w, 4);
  const altSol = (x) => { if (!S) return 0; const i = Math.max(0, Math.min(S.length - 1, x / w * (S.length - 1))); return S[Math.floor(i)] + (S[Math.ceil(i)] - S[Math.floor(i)]) * (i % 1); }, ySol = (x) => y(altSol(x));
  // Isotherme et vents du modèle
  let iso0 = []; const modHaut = [], temsiHaut = [], BORD = MAX * .985;
  const cols = modele ? profils(modele, t) : [], plein = cols.length > 1 && cols.every((c) => c.length > 1);
  if (plein) {
    const iso = isotherme(cols, 0); g.save(); g.strokeStyle = nuit ? '#8fd0ff' : '#0b4f9e'; g.lineWidth = 1.5; g.setLineDash([9, 5]); 
    for (let i = 1; i < iso.length; i++) for (const f of iso[i - 1]) { if (f >= BORD) { modHaut.push([q.x(modele.points[i - 1]), f]); continue; } const n = [...iso[i]].sort((u, v) => Math.abs(u - f) - Math.abs(v - f))[0]; if (n === undefined || n >= BORD || Math.abs(n - f) > 3500) continue; g.beginPath(); const a0 = q.x(modele.points[i - 1]), a1 = q.x(modele.points[i]); g.moveTo(a0, y(f)); g.lineTo(a1, y(n)); g.stroke(); for (let x = a0; x < a1; x += 12) P.bloquer(x, y(f) + (y(n) - y(f)) * (x - a0) / (a1 - a0) - 3, 12, 6); if (f < MAX) for (const k of [.1, .5, .9]) iso0.push([a0 + (a1 - a0) * k, y(f) + (y(n) - y(f)) * k - 14]); }
    g.restore();
  }
  // Satellite : entre les terrains seulement pour les couches basses, partout pour les couches hautes
  const notes = [];
  if (sat?.etat === 'ok') {
    const groupes = [];
    for (const e of etendues(sat, trajet, d0, d1)) {
      const xa = Math.max(-30, q.x(e.d0)), xb = Math.min(w + 30, q.x(e.d1)), mil = (e.d0 + e.d1) / 2; if (xb <= xa) continue;
      const pres = etats.map((s, n) => ({ s, d: Math.abs(trajet.etapes[n] - mil) })).filter((s) => s.s.etat && !s.s.etat.perime && s.d < 45).sort((u, v) => u.d - v.d)[0];
      const c = pres && couches(pres.s.etat.etat).filter((n) => n.ft !== null && !n.genre).sort((u, v) => COUVERTURE[v.couv] - COUVERTURE[u.couv] || u.ft - v.ft)[0], bs = c ? pres.s.terrain.altitude + c.ft : null;
      const haut = e.sommet !== null && (bs === null || e.sommet > bs + 6000); if (!haut && bs === null) continue;
      const u = groupes.findLast((n) => n.haut === haut && (haut || n.bs === bs)), m = { xa, xb, top: haut || e.sommet > bs + 300 ? e.sommet : null };
      const saut = u && haut && Math.abs(y(Math.min(e.sommet, MAX * 1.12)) - y(Math.min(u.m.at(-1).top, MAX * 1.12))) > 30;  // sommet qui change nettement : autre nappe
      if (u && !saut && xa - u.xb < 22) { u.xb = xb; u.m.push(m); } else groupes.push({ haut, bs, xa, xb, m: [m] });
    }
    // Morceaux voisins réunis en une couche, sommet lissé
    const note = (tops, p, r, v) => { const l = tops.filter((n) => n !== null); if (!l.length || r - p < 50) return; const a = Math.min(...l), b = Math.max(...l), n = notes.findLast((o) => o.sat && Math.abs((o[1] + o[2]) / 2 - (p + r) / 2) < 170 && Math.abs(o[3] - v) < 60); if (n) { n.sat[0] = Math.min(n.sat[0], a); n.sat[1] = Math.max(n.sat[1], b); n[2] = r; } else notes.push(Object.assign([null, p, r, v], { sat: [a, b] })); };
    for (const [i, e] of groupes.entries()) {
      const L = Math.round(e.xb - e.xa); if (L < 14) continue;
      if (e.haut) {  // base inconnue : fondue vers le bas
        const ep = 34, R = Math.min(2, devicePixelRatio || 1), o = document.createElement('canvas'); o.width = Math.ceil((L + 40) * R); o.height = 96 * R; const u = o.getContext('2d'); u.scale(R, R);
        if (!poser(u, { couv: 'OVC', w: L, ep, graine: 60 + i }, 20, 60, lum, ech)) { pret = false; continue; }
        u.globalCompositeOperation = 'destination-in'; let v = u.createLinearGradient(0, 22, 0, 62); v.addColorStop(0, '#000'); v.addColorStop(.35, '#000'); v.addColorStop(1, '#0000'); u.fillStyle = v; u.fillRect(0, 0, L + 40, 96);
        v = u.createLinearGradient(0, 0, L + 40, 0); const f = Math.min(.45, 44 / (L + 40)); v.addColorStop(0, '#0000'); v.addColorStop(f, '#000'); v.addColorStop(1 - f, '#000'); v.addColorStop(1, '#0000'); u.fillStyle = v; u.fillRect(0, 0, L + 40, 96);
        const yt = (x) => Math.max(30, y(Math.min((e.m.find((n) => x < n.xb) || e.m.at(-1)).top, MAX * 1.12))), lisse = (x) => { let s = 0; for (let n = -40; n <= 40; n++) s += yt(x + n); return s / 81; };
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = .62; const X0 = Math.round((e.xa - 20) * R); for (let px = 0; px < o.width; px++) if (X0 + px >= 0 && X0 + px < k.width) g.drawImage(o, px, 0, 1, o.height, X0 + px, Math.round((lisse(e.xa - 20 + px / R) - 34) * R), 1, o.height); g.restore();
        const p0 = Math.max(e.xa, 0), p1 = Math.min(e.xb, w), nb = Math.max(1, Math.round((p1 - p0) / 380)), pl = (p1 - p0) / nb;
        for (let n = 0; n < nb; n++) { const a = p0 + n * pl, b = a + pl; note(e.m.filter((z) => z.xb > a && z.xa < b).map((z) => z.top), a, b, lisse((a + b) / 2) + 4); }
      } else {
        const tops = e.m.map((n) => n.top).filter((n) => n !== null).sort((u, v) => u - v), top = tops.length ? tops[tops.length >> 1] : null, ep = Math.round(top ? Math.max(20, Math.min(110, y(e.bs) - y(top))) / 4 : 9) * 4;
        const trous = [[e.xa, e.xb]]; for (const [u, v] of Z) for (let n = trous.length - 1; n >= 0; n--) { const [p, r] = trous[n]; if (v <= p || u >= r) continue; trous.splice(n, 1, ...[[p, u], [v, r]].filter((z) => z[1] - z[0] > 14)); }
        for (const [p, r] of trous) { pret = poserFondu(g, { couv: 'OVC', w: r - p + 24, ep, graine: 80 + i }, p - 12, y(e.bs), lum, ech, .5) && pret; note(tops, p, r, y(e.bs) - ep * .5); }
      }
    }
    const fl = (v) => String(v / 100).padStart(3, '0'); for (const n of notes) if (n.sat) n[0] = `SAT TOP ${fl(n.sat[0])}${n.sat[1] > n.sat[0] ? `–${fl(n.sat[1])}` : ''}`;
  }
  // À venir : couches du modèle entre les terrains, en transparence
  if (futur && plein) {
    const bandes = [], pas = 24;
    for (let x = 0; x < w; x += pas) {
      if (Z.some(([u, v]) => x + pas > u && x < v)) continue;
      let c = null; const bas = Math.ceil((altSol(x) + 300) / 250) * 250;
      for (let f = bas; f <= MAX + 250; f += 250) {
        const n = f <= MAX ? valeur(cols, modele.points, Math.max(0, Math.min(trajet.total, q.d(x + pas / 2))), f)?.nuage ?? 0 : 0;
        if (n >= 32) { c ||= { x0: x, x1: x + pas, bas: f, n }; c.haut = f + 250; c.n = Math.max(c.n, n); } else if (c) { bandes.push(c); c = null; }
      }
    }
    const L = []; for (const c of bandes) { const o = L.find((b) => b.x1 === c.x0 && octas(b.n) === octas(c.n) && Math.abs(y(b.b1) - y(c.bas)) < 14 && b.x1 - b.x0 < 360); if (o) { o.x1 = c.x1; o.b1 = c.bas; o.b.push(c.bas); o.h.push(c.haut); } else L.push({ ...c, b1: c.bas, b: [c.bas], h: [c.haut] }); }
    const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;
    for (const [i, b] of L.entries()) {
      if (b.x1 - b.x0 < pas * 2) continue;
      const yb = y(moy(b.b)), ep = Math.round(Math.max(18, Math.min(90, yb - y(moy(b.h)))) / 6) * 6, k = octas(b.n); pret = poser(g, { couv: k, w: b.x1 - b.x0, ep, graine: 90 + i }, b.x0, yb, lum, ech, .5) && pret;
      if (b.x1 - b.x0 > 90) notes.push([`MODÈLE ${k}`, Math.max(0, b.x0), Math.min(w, b.x1), yb - ep * .45]);
    }
  }
  // Relief
  if (S) {
    g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 1) g.lineTo(x, ySol(x)); g.lineTo(w, h); g.closePath();
    const v = g.createLinearGradient(0, y(5000), 0, h); v.addColorStop(0, lum.relief[0]); v.addColorStop(.42, lum.relief[1]); v.addColorStop(.8, lum.relief[2]); v.addColorStop(1, lum.relief[2]); g.fillStyle = v; g.fill();
    g.strokeStyle = nuit ? '#b4d0e24d' : '#ffffff66'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= w; x += 1) g.lineTo(x, ySol(x)); g.stroke();
  } else { g.fillStyle = lum.relief[2]; g.fillRect(0, sol, w, h - sol); }
  // Terrains
  // Étirement des enclumes : vent du modèle le plus haut disponible, projeté sur la coupe
  const etirer = (x) => { if (!plein) return 0; const v = valeur(cols, modele.points, Math.max(0, Math.min(trajet.total, q.d(x))), Math.min(...cols.map((c) => c.at(-1).ft), 34000)); return v && v.kt !== null ? Math.round(Math.max(-1, Math.min(1, Math.cos((v.dir + 180 - cap) * RAD) * v.kt / 60)) * 5) / 5 : 0; };
  const nuages = [], noms = [], anim = [], X = trajet.etapes.map(q.x);
  etats.forEach(({ terrain, etat: E }, i) => {
    const e = E?.perime ? null : E?.etat, [xa, xb] = Z[i], el = terrain.altitude ?? 0, l = couches(e).filter((c) => c.ft !== null), gr = i * 7 + 3, p = precipitation(e?.temps), pl = l.filter((c) => COUVERTURE[c.couv] > .6).map((c) => c.ft), y0 = y(el + (pl.length ? Math.min(...pl) : l.length ? Math.min(...l.map((c) => c.ft)) : 4000)), ys = y(el);
    P.bloquer(X[i] - 14, ys - 30, 44, 32);
    [...l].reverse().forEach((c, j) => {
      const ep = EP[c.couv] || 36, yb = Math.max(ep + 16, y(el + c.ft)), L = Math.max(ep * 1.3, xb - xa + (COUVERTURE[c.couv] === 1 ? 20 : -6)), x0 = (xa + xb) / 2 - L / 2;
      if (c.genre) { const cb = c.genre === 'CB', vent = cb ? etirer(X[i]) : 0, H2 = cb ? yb - HAUT * .5 : (yb - HAUT) * .5, W2 = cb ? Math.max(120, Math.min(340, H2 * .76, w * .46)) : Math.min(84, (xb - xa) * .7), xg = X[i] - W2 * (.5 - .2 * vent); /* pied de la tour sur le terrain */ pret = poser(g, { genre: c.genre, w: Math.round(W2 / 8) * 8, ep: Math.round(Math.max(50, H2) / 8) * 8, graine: gr + j, ...(cb && { vent }) }, xg, yb, lum, ech) && pret; nuages.push([xg, xg + W2, yb - H2, yb]); }
      pret = poser(g, { couv: c.couv, w: L, ep, graine: gr + j }, x0, yb, lum, ech, .97) && pret; nuages.push([x0, x0 + L, yb - ep, yb]); noms.push([c.code, xa, xb, yb, ep, COUVERTURE[c.couv] > .6, amasDe({ couv: c.couv, w: L, ep, graine: gr + j }).map((a) => ({ ...a, x: a.x + x0 }))]);
    });
    for (const x of [...(E?.transitions || []), ...(E?.temporaires || [])]) for (const c of couches(x.section.etat)) {
      if (c.ft === null) continue; const ep = EP[c.couv] || 36, yb = Math.max(ep + 16, y(el + c.ft)); pret = poser(g, { couv: c.couv, w: Math.max(ep * 1.3, xb - xa - 6), ep, graine: gr + 5 }, xa + 3, yb, lum, ech, .42) && pret;
      g.save(); g.setLineDash([5, 4]); g.strokeStyle = '#eef5f9b0'; g.beginPath(); g.moveTo(Math.max(4, xa + 6), yb + 2); g.lineTo(Math.min(w - 4, xb - 6), yb + 2); g.stroke(); g.restore();
      noms.push([`${x.section.type.replace('PROBTEMPO', 'PROB').replace(/^PROB$/, `PROB${x.section.proba}`)} ${c.code}`, xa, xb, yb, ep, false]);
    }
    let bas = ys; for (let x = xa; x <= xb; x += 3) bas = Math.max(bas, ySol(x)); const auSol = () => { g.beginPath(); g.moveTo(xa, 0); g.lineTo(xb, 0); for (let x = xb; x >= xa; x -= 1) g.lineTo(x, ySol(x) + 1); g.closePath(); g.clip(); };
    if (p) { g.save(); auSol(); voile(g, xa, xb, y0 - 4, bas, p, lum); g.restore(); anim.push((c, s) => gouttes(c, xa, xb, y0 - 3, ySol, p, s, lum, .16, gr)); }
    if (orage(e)) anim.push((c, s) => { const u = s + i * 1.7; if (s === 0 || u % 6.1 < .16) eclair(c, X[i] - 12, y0, ys, Math.floor(u / 6.1) + i); });
    const v = visMin(e), f = force(v); if (f) { g.save(); auSol(); brume(g, xa, xb, Math.min(ys - 34, y(el + (f > .7 ? 500 : 1300))), bas + 14, f, lum, (xb - xa) * .28); g.restore(); }
    g.fillStyle = '#fff'; g.fillRect(X[i] - 11, ys - 1, 22, 2.5);
    const V = e?.vent; if (V) { const n = i < X.length - 1 ? i : i - 1, A = etats[n].terrain, B = etats[n + 1].terrain, c = Math.atan2((B.lon - A.lon) * Math.cos(A.lat * RAD), B.lat - A.lat), cote = typeof V.dir === 'number' ? Math.cos((V.dir + 180) * RAD - c) : .8; anim.push((k2, s) => manche(k2, X[i] + 15, ys, cote, V.calme ? 0 : V.kt, 26, s + i)); }
    const temps = (e?.temps || []).map((n) => n.code).join(' '), z = [v !== null && v < 9000 ? km(v) : '', temps].filter(Boolean).join(' '), M = (xa + xb) / 2;
    if (z) noms.push([z, xa, xb, null, ys, l.some((c) => y(el + c.ft) > ys - 64)]);
    if (e && !couches(e).length) noms.push([e.cavok ? 'CAVOK' : e.ciel || 'NON LU', xa, xb, y(el + 3000), 0, false]);
    if (!E || E.perime) P.ecrire(E ? 'PÉRIMÉ' : 'INDISPO', [[M, y(el + 2500)], [M, y(el + 2500) - 26], [M, y(el + 2500) + 26]], { t: 12, gras: 1, halo: enc.ombre });
    for (const c of couches(e)) if (c.ft === null) noms.push([c.code, xa, xb, y(el + 6000), 0, false]);
  });
  // Orages observés : largeur des cellules RDT coupées (le sommet est au-dessus du cadre), éclairs LI le long de la route
  const hautes = [];
  for (const { c, d0: a, d1: b } of orages?.cellules || []) {
    const m = (q.x(a) + q.x(b)) / 2, l = Math.max(10, q.x(b) - q.x(a)) / 2, yh = HAUT - 24; g.save(); g.strokeStyle = '#ff9a5c'; g.lineWidth = 3; g.beginPath(); g.moveTo(m - l, yh); g.lineTo(m + l, yh); g.stroke();
    g.lineWidth = 1.2; g.globalAlpha = .75; g.setLineDash(c.phase === 'EN DISSIPATION' ? [3, 5] : [10, 4]); g.beginPath(); for (const x of [m - l, m + l]) { g.moveTo(x, yh); g.lineTo(x, ySol(x)); } g.stroke(); g.restore(); P.bloquer(m - l, yh - 3, 2 * l, 6);
    hautes.push([`CB RDT${c.fl ? ` FL${c.fl}` : ''}`, [[m, yh - 12], [m, yh + 13], [m - 40, yh - 12], [m + 40, yh - 12]]]);
  }
  // Éclairs : une bande sous le relief, sans altitude ; un trait par foyer, un signe à son maximum
  const bande = h - PIED - (PIED < 50 ? 13 : 6), foy = [];
  for (const f of orages?.foyers || []) { const x = q.x(f.d), u = foy.at(-1); if (u && x - u.b < 20) { u.b = x; if (f.n > u.n) { u.n = f.n; u.x = x; } } else foy.push({ a: x, b: x, x, n: f.n }); }
  for (const u of foy) { g.fillStyle = '#ffc21a'; g.globalAlpha = .75; g.beginPath(); g.roundRect(u.a - 3, bande - 1.5, u.b - u.a + 6, 3, 1.5); g.fill(); g.globalAlpha = 1; foudre(g, u.x, bande, 1.1); P.bloquer(u.a - 5, bande - 10, u.b - u.a + 10, 20); }
  // TEMSI : isotherme écrit, limites des zones traversées, fronts coupés
  const signes = [], frontieres = [];
  if (temsi?.heure) {
    const X2 = (i) => q.x(trajet.total * i / (temsi.iso.length - 1)), hh = String(new Date(temsi.heure).getUTCHours()).padStart(2, '0'), l = temsi.iso.map((f, i) => { if (f >= BORD) temsiHaut.push([X2(i), f]); return f === null || f >= BORD || f < altSol(X2(i)) ? null : [X2(i), y(f)]; });
    g.save(); g.strokeStyle = nuit ? '#ffd3dc' : '#a3123a'; g.lineWidth = 1.6; g.setLineDash([2, 5]); g.lineCap = 'round'; g.beginPath(); l.forEach((p, i) => { if (p) g[i && l[i - 1] ? 'lineTo' : 'moveTo'](...p); }); g.stroke(); g.restore();
    const c = l.filter(Boolean); if (!c.length && temsi.iso.some((f) => f !== null && f < BORD)) temsi.etiquette = [`0 °C SFC TEMSI ${hh}`, [.5, .3, .7].flatMap((f) => [40, 60, 80].map((n) => [w * f, ySol(w * f) - n]))]; if (c.length > 4) temsi.etiquette = [`0 °C TEMSI ${hh}`, [.62, .38, .8, .2, .5].map((f) => { const p = c[Math.floor((c.length - 1) * f)]; return [p[0], p[1] - 11]; })];
    for (const { z, d0, d1 } of temsi.zones) {
      const xa = q.x(d0), xb = q.x(d1), bas = z.base === null ? null : enPieds(z.base), haut = z.sommet === null ? null : Math.min(MAX, enPieds(z.sommet));
      if (bas !== null && haut !== null && bas < MAX) {
        const yh = y(haut), pied = (x) => Math.min(y(bas), ySol(x)); g.save(); g.strokeStyle = '#ffc3cf'; g.globalAlpha = z.fort ? .95 : .6; g.lineWidth = z.fort ? 1.8 : 1.1; g.setLineDash([7, 5]);
        g.beginPath(); g.moveTo(xa, pied(xa)); g.lineTo(xa, yh); if (enPieds(z.sommet) <= MAX) g.lineTo(xb, yh); else g.moveTo(xb, yh); g.lineTo(xb, pied(xb)); if (bas > 0) for (let x = xb; x >= xa; x -= 4) g.lineTo(x, pied(x)); g.stroke(); g.restore();
      }
      signes.push({ z, xa: Math.max(xa, 50), xb: Math.min(xb, w - 6), yv: bas === null || haut === null || bas >= MAX ? y(MAX) + 16 : (y(Math.min(haut, MAX)) + Math.min(y(bas), sol)) / 2 });
    }
    for (const f of temsi.fronts) frontieres.push({ x: q.x(f.d), ...f });
  }
  for (const f of frontieres) {  // seule la position au sol est connue : trait vertical
    const yb = ySol(f.x), yh = y(MAX) + 4; dessinerFront(g, [[f.x, yb], [f.x, (yb + yh) / 2], [f.x, yh]], { sous_type: f.front.sous_type, symboles_a_droite: f.avant }, f.leger, 6, true); P.bloquer(f.x - 9, yh, 18, yb - yh);
  }
  // Pied
  g.textAlign = 'center'; g.textBaseline = 'middle';
  etats.forEach(({ terrain, etat: E }, i) => { P.ecrire(terrain.oaci, [0, -20, 20].map((n) => [X[i] + n, h - PIED * .69]), { t: PIED < 50 ? 13 : 15, gras: 1 }); P.ecrire(groupeVent(E?.perime ? null : E?.etat.vent), [0, -14, 14].map((n) => [X[i] + n, h - PIED * (PIED < 50 ? .26 : .345)]), { t: 11.5, c: '#cfdde0' }); });
  for (const [s, l] of hautes) P.ecrire(s, l, { t: 11, gras: 1, c: '#ffd9c2', halo: enc.ombre });
  // Codes, une fois par couche ; la visibilité passe après, et sous le terrain si un nuage est au ras du sol
  // Du plus haut au plus bas : l'ordre des codes suit toujours celui des couches
  noms.sort((a, b) => (a[3] === null) - (b[3] === null) || a[3] - b[3]); const mis = [];
  for (const [s, xa, xb, yb, ep, clair, amas] of noms) {
    const A = Math.max(4, xa), B = Math.min(w - 4, xb), c = [];
    if (yb === null) { for (const y1 of clair ? [ep + 16, ep + 32, ep - 44, ep - 60] : [ep - 44, ep - 60, ep + 16, ep - 76, ep + 32, ep - 92]) for (const f of [.3, .7, .5, .9, .1]) c.push([A + (B - A) * f, y1]); P.ecrire(s, c, { t: 12, halo: enc.ombre }); continue; }
    for (const a of amas || []) { if (a.l > 62) c.push([a.x, yb - a.h * .4]); c.push([a.x, yb + 10], [a.x, yb - a.h - 8]); }
    for (const y1 of [yb - ep * .36, yb + 10, yb - ep - 7, yb + 25, yb - ep - 21]) for (const f of [.5, .35, .65, .2, .8, .95, .05]) c.push([A + (B - A) * f, y1], ...(clair && y1 === yb - ep * .36 && f === .5 ? [[A + (B - A) * .5, yb - ep * .62], [A + (B - A) * .35, yb - ep * .62], [A + (B - A) * .65, yb - ep * .62]] : []));
    for (const f of [0, 1]) c.push([A + (B - A) * f, yb - ep * .36]);
    const plancher = Math.max(-1, ...mis.filter((m) => m.A < B && A < m.B && m.yb < yb - 1).map((m) => m.y)), o = { t: 12, c: enc.clair, halo: clair ? (nuit ? '#1b2a38c0' : '#3a566ac0') : enc.ombre, muet: true };
    const p = P.ecrire(s, c.filter((q) => q[1] > plancher), o) || P.ecrire(s, c, o); if (p) mis.push({ A, B, yb, y: p[1], p, s, o });
  }
  // Faute de place, un code a pu passer au-dessus d'une couche plus haute : on échange les deux
  for (let i = 0; i < mis.length; i++) for (let j = i + 1; j < mis.length; j++) { const a = mis[i], b = mis[j]; if (a.A < b.B && b.A < a.B && a.yb < b.yb - 1 && a.p[1] > b.p[1]) [a.p, b.p] = [b.p, a.p]; }
  for (const m of mis) P.tracer(m.s, m.p, m.o);
  for (const { z, xa, xb, yv } of signes) {
    const s = trancheDanger(z), l = largeurSigne(z); g.font = `11px ${POLICE}`; const L = l + (s ? g.measureText(s).width + 6 : 0);
    const p = [0, -28, 28, -56, 56, -84, 84].flatMap((dy) => [.5, .25, .75, .1, .9].map((f) => [Math.max(50 + L / 2, Math.min(w - 6 - L / 2, xa + (xb - xa) * f)), yv + dy])).find(([x, v]) => P.libre(x - L / 2 - 2, v - 13, L + 4, 26));
    if (!p) continue; P.bloquer(p[0] - L / 2 - 2, p[1] - 13, L + 4, 26); signe(g, z, p[0] - L / 2 + l / 2, p[1]);
    if (s) { g.save(); g.font = `11px ${POLICE}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = enc.ombre; g.strokeText(s, p[0] - L / 2 + l + 5, p[1] + .5); g.fillStyle = '#fff'; g.fillText(s, p[0] - L / 2 + l + 5, p[1] + .5); g.restore(); }
  }
  // Isotherme au-dessus du cadre : sa valeur au bord, pas de trait
  for (const [l, mot] of [[temsiHaut, `TEMSI ${temsi?.heure ? String(new Date(temsi.heure).getUTCHours()).padStart(2, '0') : ''}`], [modHaut, 'MODÈLE']]) {
    if (!l.length) continue; const v = l.map((p) => Math.round(p[1] / 500) * 5), a = Math.min(...v), b = Math.max(...v), x0 = l[0][0], x1 = l.at(-1)[0];
    P.ecrire(`↑ 0 °C FL${a}${b > a ? `–${b}` : ''} ${mot}`, [15, 30, 45, 60].flatMap((v) => [.5, .3, .7, .15, .85, 0, 1].map((f) => [Math.max(76, Math.min(w - 76, x0 + (x1 - x0) * f)), v])), { t: 11, halo: enc.ombre });
  }
  if (temsi?.etiquette) P.ecrire(temsi.etiquette[0], temsi.etiquette[1], { t: 11, halo: enc.ombre });
  P.ecrire('0 °C MODÈLE', [...iso0.filter((e, i) => i > 0), ...iso0.map(([x, v]) => [x, v + 28])], { t: 11, halo: enc.ombre });
  for (const [s, xa, xb, y0] of notes) P.ecrire(s, [.5, .3, .7, .15, .85].map((f) => [xa + (xb - xa) * f, y0]), { t: 11, halo: enc.ombre });
  // Vents du modèle : là où ni nuage dessiné ni étiquette ne les gêne
  if (plein && w > 760) for (const f of [2000, 5000, 9000]) for (let x = q.marge + 60; x < w - 60; x += 150) {
    const v = valeur(cols, modele.points, q.d(x), f), Y = y(f); if (!v || v.kt === null || f <= altSol(x) + 800 || P.touche(x - 19, Y - 19, 38, 38) || nuages.some(([a, b, c, d]) => x + 14 > a && x - 14 < b && Y + 14 > c && Y - 14 < d)) continue;
    barbe(g, x, Y, v.dir, v.kt, 17, '#ffffff8c');
  }
  graduations(g, w, y, 10, G, lum, false, true, P);
  return { pret, q, cols: plein ? cols : null, altSol, bouge: anim.length > 0, animer(c, s) { for (const f of anim) f(c, s); } };
}
