// Scène d'un terrain (METAR ou TAF à l'heure du curseur) et coupe temporelle.
import { COUVERTURE, amasDe } from './nuages.js';
import { POLICE, Placeur, brume, ciel, echelle, eclair, encre, etoiles, force, gouttes, graduations, manche, orage, poser, precipitation, toile, voile } from './dessin.js';
import { base, couches, km, suite } from './donnees.js';
import { REPERES, lumiere, palette, soleil } from './lumiere.js';
import { barbe } from './barbe.js';

const RAD = Math.PI / 180, H = 3600e3;
const EP = { FEW: 26, SCT: 34, BKN: 46, OVC: 54, VV: 54 };
const graine = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
const titre = (s) => ({ TEMPO: 'TEMPO', BECMG: 'BECMG', PROB: `PROB${s.proba}`, PROBTEMPO: `PROB${s.proba} TEMPO` }[s.type] || s.type);
/** Visibilité la plus basse d'un état, en m (null si elle manque). */
export const visMin = (e) => (e?.vis ? Math.min(e.vis.m, ...(e.visDir || []).map((d) => d.m)) : null);
const texteVis = (e) => { const v = visMin(e), s = (e.temps || []).filter((w) => ['BR', 'FG', 'HZ', 'FU', 'DU', 'SA', 'VA'].some((p) => w.phen.includes(p))).map((w) => w.code).join(' '); return `${v === null ? '' : v >= 9999 ? '9999' : km(v)} ${s}`.trim(); };
const autres = (e) => (e.temps || []).filter((w) => !['BR', 'FG', 'HZ', 'FU', 'DU', 'SA', 'VA'].some((p) => w.phen.includes(p))).map((w) => w.code).join(' ');

/** Dessine tout sauf ce qui bouge. Renvoie une fonction (g, s) qui dessine pluie, éclairs et manche à air. */
export function sceneTerrain(k, { terrain, e, t, pano, haut = 78 }, ech) {
  const { g, w, h } = toile(k), sol = Math.round(h * .815), az = pano?.az ?? 0, lum = lumiere(t, terrain.lat, terrain.lon, az), enc = encre(lum), y = echelle(haut, sol, 12000);
  const P = new Placeur(g, w, h), etat = e?.etat, l = couches(etat), gr = graine(terrain.oaci), ferme = l.some((c) => COUVERTURE[c.couv] > .6);
  P.bloquer(0, 0, w, haut - 14); let pret = true;
  ciel(g, 0, w, 0, sol + 2, lum); if (!ferme) etoiles(g, w, sol * .8, lum.nuit, gr);
  graduations(g, w, y, 12, [1000, 2000, 3000, 5000, 7000, 10000], lum, true, false);
  for (const a of [1000, 2000, 3000, 5000, 7000, 10000]) P.reserver(8, y(a) - 7, 40, 14);
  // Horizon réel : chaque tranche de distance s'efface avec la visibilité
  const vis = visMin(etat), v = vis === null ? 40 : vis >= 9999 ? 45 : vis / 1000;
  const px = w / ((pano?.champ || 100) * RAD), dessiner = (tr, i) => {
    const d = tr.d[0], a = Math.exp(-1.5 * Math.max(0, d - v * .25) / v); if (a < .03) return;
    g.save(); g.globalAlpha = a; g.beginPath(); g.moveTo(0, sol + 3);
    tr.h.forEach((q, j) => g.lineTo(j / (tr.h.length - 1) * w, sol - Math.max(0, q) * px * 1.7 - 1));
    g.lineTo(w, sol + 3); g.closePath(); g.fillStyle = lum.relief[0]; g.fill(); g.globalAlpha = a * i / 4.6; g.fillStyle = lum.relief[1]; g.fill(); g.restore();
  };
  pano?.tranches.forEach(dessiner);
  const d = g.createLinearGradient(0, sol, 0, h); d.addColorStop(0, lum.relief[1]); d.addColorStop(.18, lum.relief[2]); d.addColorStop(1, lum.relief[2]); g.fillStyle = d; g.fillRect(0, sol, w, h - sol);
  // Piste
  const cx = w * .5, B = h - sol, larg = [Math.max(9, w * .024), w * .15];
  g.fillStyle = lum.nuit > .5 ? '#1a232b' : '#4a525a'; g.beginPath(); g.moveTo(cx - larg[0], sol + 5); g.lineTo(cx + larg[0], sol + 5); g.lineTo(cx + larg[1], h); g.lineTo(cx - larg[1], h); g.fill();
  g.fillStyle = '#e8eef1cc'; for (let i = 0; i < 6; i++) { const a = (i / 6) ** 1.6, b = ((i + .5) / 6) ** 1.6, q = 1 + 3 * a; g.fillRect(cx - q / 2, sol + 7 + a * B, q, (b - a) * B); }
  if (lum.nuit > .35) for (let i = 0; i < 9; i++) { const a = (i / 8) ** 1.7, x = larg[0] + (larg[1] - larg[0]) * a; for (const c of [-1, 1]) { g.fillStyle = '#ffe9b0'; g.shadowColor = '#ffd27d'; g.shadowBlur = 6; g.beginPath(); g.arc(cx + c * (x + 2), sol + 5 + a * (B - 5), .8 + 1.1 * a, 0, 7); g.fill(); } } g.shadowBlur = 0;

  const alpha = e?.perime ? .4 : 1, base = l.filter((c) => c.ft !== null).map((c) => c.ft), plaf = l.filter((c) => c.ft !== null && COUVERTURE[c.couv] > .6).map((c) => c.ft);
  const p = precipitation(etat?.temps), yp = y(plaf.length ? Math.min(...plaf) : base.length ? Math.min(...base) : 4000);
  const place = (c, y0, ep, pre = '', amas = []) => { const s = pre + c.code; if (amas.length) { const v = amas.filter((a) => a.x + 10 > 60 && a.x + 10 < w - 40).map((a) => ({ ...a, x: a.x + 10 })); if (P.ecrire(s, [...v.filter((a) => a.l > 90).map((a) => [a.x, y0 - a.h * .4]), ...v.filter((a) => a.l <= 90).flatMap((a) => [1, -1].map((k) => [a.x + k * (a.l / 2 + s.length * 3.8 + 5), y0 - a.h * .4])).filter(([x]) => x > 40 + s.length * 4 && x < w - s.length * 4 - 4), ...v.map((a) => [a.x, y0 + 9]), ...v.map((a) => [a.x, y0 - a.h - 8]), ...v.map((a) => [a.x, y0 + 25])], { t: 12.5, c: enc.clair, halo: enc.ombre })) return; } const x0 = 0, x1 = w, m = [.5, .3, .7, .4, .6, .22, .8]; const dans = m.map((f) => [x0 + (x1 - x0) * f, y0 - ep * .36]), sous = m.map((f) => [x0 + (x1 - x0) * f, y0 + 11]), plein = COUVERTURE[c.couv] === 1 && !pre; P.ecrire(s, [...(plein ? [...dans, ...sous] : [...sous, ...dans]), ...m.map((f) => [x0 + (x1 - x0) * f, y0 - ep - 8])], { t: 12.5, c: plein ? enc.surNuage : enc.clair, halo: plein ? (lum.nuit > .6 ? '#8fa6b8b0' : '#ffffffa0') : enc.ombre }); };
  const noms = [];
  [...l].reverse().forEach((c, i) => {
    if (c.ft === null) { noms.push([c, null]); return; }
    const ep = EP[c.couv] || 40, y0 = Math.max(haut + ep * .6, y(c.ft));
    if (c.genre) { const cb = c.genre === 'CB', H = cb ? Math.max(120, y0 - haut * .55) : Math.max(74, (y0 - haut) * .5), L = cb ? Math.min(w * .7, Math.max(250, H * .8)) : Math.min(w * .3, 120); pret = poser(g, { genre: c.genre, w: Math.round(L), ep: Math.round(H / 8) * 8, graine: gr + i }, w * .66 - L / 2, y0, lum, ech, alpha) && pret; }
    const plein = COUVERTURE[c.couv] === 1; pret = poser(g, { couv: c.couv, w: plein ? w + 140 : w - 20, ep, graine: gr + i * 3 + c.ft % 7 }, plein ? -70 : 10, y0, lum, ech, alpha) && pret;
    noms.push([c, y0, ep, '', plein ? [] : amasDe({ couv: c.couv, w: w - 20, ep, graine: gr + i * 3 + c.ft % 7 })]);
  });
  if (p) voile(g, -w * .2, w * 1.2, yp - 4, sol, p, lum);
  // TEMPO, PROB, BECMG : transparents, base en tirets
  for (const x of [...(e?.transitions || []), ...(e?.temporaires || [])]) for (const c of couches(x.section.etat)) {
    if (c.ft === null) continue;
    const ep = EP[c.couv] || 40, y0 = Math.max(haut + ep * .6, y(c.ft)); pret = poser(g, { couv: c.couv, w: w - 20, ep, graine: gr + c.ft % 11 + 5 }, 10, y0, lum, ech, .42) && pret;
    g.save(); g.setLineDash([6, 5]); g.strokeStyle = '#eef5f9b0'; g.beginPath(); g.moveTo(54, y0 + 2); g.lineTo(w - 10, y0 + 2); g.stroke(); g.restore(); noms.push([c, y0, ep, `${titre(x.section)} `, amasDe({ couv: c.couv, w: w - 20, ep, graine: gr + c.ft % 11 + 5 })]);
  }
  const f = force(vis), yv = l.some((c) => c.couv === 'VV') ? haut : Math.max(haut, Math.min(y(f > .7 ? 500 : 1500), sol - 40)); brume(g, 0, w, yv, h, f, lum);
  for (const [c, y0, ep, pre, amas] of noms) if (y0 === null) P.ecrire(c.code, [[w * .5, haut + 4], [w * .7, haut + 4], [w * .3, haut + 4]], { t: 12.5, halo: enc.ombre }); else place(c, y0, ep, pre, amas);
  const cl = { t: 12.5, halo: enc.ombre }, serre = h < 215;
  if (etat) {
    if (!l.length) P.ecrire(etat.cavok ? 'CAVOK' : etat.ciel || 'NON LU', [[w * .5, y(3500)]], { ...cl, t: 15 });
    const s = autres(etat); if (s) P.ecrire(s, [[w * .8, (yp + sol) / 2], [w * .25, (yp + sol) / 2], [w * .5, (yp + sol) / 2], [w * .8, sol - 20]], { ...cl, t: 14 });
    const q = etat.cavok ? '' : texteVis(etat); if (q) P.ecrire(q, [[w * .24, sol - 12], [w * .5, sol - 12], [w * .24, sol + 14]], { ...cl, t: 14 });
    const pied = (s, x, y, a) => { g.font = `13px ${POLICE}`; g.textAlign = a; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = '#0c1820a0'; g.strokeText(s, x, y); g.fillStyle = '#f3f8fb'; g.fillText(s, x, y); };
    const tt = (n) => (n === null || n === undefined ? '//' : `${n < 0 ? 'M' : ''}${String(Math.abs(n)).padStart(2, '0')}`);
    if (etat.t !== undefined && etat.t !== null) pied(`${tt(etat.t)}/${tt(etat.td)}`, 14, h - (serre ? 14 : 34), 'left');
    if (etat.qnh) pied(`Q${Math.round(etat.qnh)}`, serre ? 62 : 14, h - (serre ? 14 : 15), 'left');
    if (etat.vent) { const v = etat.vent; pied(v.calme ? '00000KT' : `${v.dir === 'VRB' ? 'VRB' : v.dir === null ? '///' : String(v.dir).padStart(3, '0')}${String(v.kt).padStart(2, '0')}${v.rafale ? `G${v.rafale}` : ''}KT`, w - 14, h - 15, 'right'); if (v.variation) pied(v.variation.map((x) => String(x).padStart(3, '0')).join('V'), serre ? w - 88 : w - 14, h - (serre ? 15 : 34), 'right'); }
    if (etat.rvr?.length) etat.rvr.slice(0, 3).forEach((r, i) => pied(`R${r.piste}/${r.m ?? '////'}`, w * .5, h - 15 - i * 19, 'center'));
  }
  graduations(g, w, y, 12, [1000, 2000, 3000, 5000, 7000, 10000], lum, false, true, P);
  const vent = etat?.vent, cote = vent && typeof vent.dir === 'number' ? Math.sin((vent.dir + 180 - az) * RAD) : .8, ts = orage(etat);
  return { pret, bouge: !!(p || ts || (vent && vent.kt > 2)) && !e?.perime, animer(g, s) {
    if (p && !e.perime) gouttes(g, -10, w + 10, yp - 3, () => sol + 4, p, s, lum, vent ? cote * Math.min(.5, vent.kt / 60) * -1 : .1, gr);
    if (ts && !e.perime && (s === 0 || s % 5.3 < .16 || (s % 5.3 > .24 && s % 5.3 < .32))) eclair(g, w * .66 + 14 * Math.sin(Math.floor(s / 5.3) * 2.1), yp, sol, Math.floor(s / 5.3) + 1);
    if (vent) manche(g, vent.variation && serre ? w * .36 : Math.min(w * .82, w - 118), sol + B * .42, cote, vent.calme ? 0 : vent.kt, Math.min(54, B * .8), s);
  } };
}

/** Regroupe les couches qui se prolongent d'un créneau à l'autre. */
export function rubans(segments) {
  const out = [], ouverts = [];
  for (const s of segments) {
    const l = [];
    if (s.src && !s.perime) {
      for (const c of couches(s.etat)) l.push({ c, pre: '' });
      for (const x of [...s.transitions, ...s.temporaires]) for (const c of couches(x.section.etat)) l.push({ c, pre: `${titre(x.section)} ` });
    }
    const suivants = [];
    for (const { c, pre } of l) {
      if (c.ft === null) continue;
      const i = ouverts.findIndex((r) => r.pre === pre && r.couv === c.couv && r.genre === c.genre && r.src === s.src && r.fin === s.debut && Math.abs(Math.log((c.ft + 100) / (r.pas.at(-1).ft + 100))) < .35);
      const r = i >= 0 ? ouverts.splice(i, 1)[0] : { couv: c.couv, genre: c.genre, pre, src: s.src, debut: s.debut, pas: [] };
      if (i < 0) out.push(r);
      r.pas.push({ debut: s.debut, fin: s.fin, ft: c.ft, code: c.code }); r.fin = s.fin; suivants.push(r);
    }
    ouverts.splice(0, ouverts.length, ...suivants);
  }
  return out;
}
let socle = null;  // partie fixe de la dernière bande dessinée : seuls le curseur et les codes changent quand on glisse
/** Coupe temporelle : l'heure en abscisse, l'altitude (sol) en ordonnée. Codes : groupes en cours au curseur, et plafond le plus bas. */
export function coupeTemps(k, { terrain, t, maint, t0, t1 }, ech) {
  const { g, w, h, r } = toile(k), bas = h - 54, cle = [terrain.oaci, w, h, r, maint, base.metar?.maj, base.taf?.maj].join();
  if (socle?.cle !== cle || !socle.pret || socle.ech < ech) socle = { ...fondTemps(terrain, w, h, r, bas, maint, t0, t1, ech), cle, ech };
  g.drawImage(socle.c, 0, 0, w, h);
  const { S, R, V, X, y } = socle, P = new Placeur(g, w, h), ombre = '#08121cb0', xc = Math.max(1, Math.min(w - 1, X(t)));
  if (!S.some((s) => s.src === 'PREV')) P.ecrire('TAF INDISPO', [[X(maint) + (w - X(maint)) / 2, y(2500)]], { t: 13, halo: ombre });
  g.fillStyle = '#ffffff55'; g.fillRect(X(maint), 0, 1, bas);
  g.fillStyle = '#ffb938'; g.fillRect(xc - 1, 0, 2, bas); g.beginPath(); g.arc(xc, bas, 6, 0, 7); g.fill(); P.bloquer(xc - 2, 0, 4, bas);
  const actif = (z) => z.debut <= t && t < z.fin, ftA = (z, q) => (z.pas.find((p) => q < p.fin) || z.pas.at(-1)), o = { t: 11, halo: ombre };
  const ecrire = (s, x0, x1, ys, pres) => {
    g.font = `11px ${POLICE}`; const L = g.measureText(s).width / 2 + 6, xs = pres ? [xc + L, xc - L] : [(x0 + x1) / 2, x0 + L, x1 - L];
    return P.ecrire(s, ys.flatMap((v) => xs.map((x) => [Math.max(L, Math.min(w - L, x)), v])), o);
  };
  const plafonds = R.filter((z) => COUVERTURE[z.couv] > .6 && z.fin > maint).sort((a, b) => Math.min(...a.pas.map((p) => p.ft)) - Math.min(...b.pas.map((p) => p.ft)));
  for (const z of R.filter(actif).sort((a, b) => ftA(a, t).ft - ftA(b, t).ft).slice(0, 5)) { const p = ftA(z, t), ep = (EP[z.couv] || 36) * .62; ecrire(z.pre + p.code, 0, 0, [y(p.ft) - ep * .35, y(p.ft) + 9, y(p.ft) - ep - 6, y(p.ft) + 22, y(p.ft) - ep - 19], true); }
  for (const v of V.filter((v) => v.q && actif(v)).slice(0, 3)) ecrire(v.q, 0, 0, [bas - 9, bas - 22, bas - 35, bas - 48], true);
  const z = plafonds[0];
  if (z && !actif(z)) { const p = [...z.pas].sort((a, b) => a.ft - b.ft)[0], ep = (EP[z.couv] || 36) * .62; ecrire(z.pre + p.code, X(z.debut), X(z.fin), [y(p.ft) + 9, y(p.ft) - ep - 6, y(p.ft) - ep - 19], false); }
  return socle.pret;
}
function fondTemps(terrain, w, h, r, bas, maint, t0, t1, ech) {
  const c = document.createElement('canvas'); c.width = Math.round(w * r); c.height = Math.round(h * r); const g = c.getContext('2d'); g.scale(r, r);
  const y = echelle(20, bas, 10000), X = (q) => (q - t0) / (t1 - t0) * w, net = (v) => Math.round(v * r) / r, S = suite(terrain.oaci, t0, t1, maint), gr = graine(terrain.oaci) + 40; let pret = true;
  const hs = (x) => soleil(t0 + x / w * (t1 - t0), terrain.lat, terrain.lon).h;
  for (let x = 0; x < c.width; x++) ciel(g, x / r, 1 / r, 0, bas, palette(hs(x / r)));
  for (const a of [1000, 2000, 3000, 5000]) { g.fillStyle = '#ffffff1f'; g.fillRect(0, y(a), w, 1); }
  // Précipitations : un seul voile par période, sans joint
  const R0 = [];
  for (const s of S) { const p = s.src && !s.perime && precipitation(s.etat.temps); if (!p?.genre) continue; const u = R0.at(-1); if (u && u.fin === s.debut && u.p.genre === p.genre) { u.fin = s.fin; if (p.force > u.p.force) u.p = p; } else R0.push({ p, etat: s.etat, debut: s.debut, fin: s.fin }); }
  for (const s of R0) { const f = couches(s.etat).filter((c) => c.ft !== null).map((c) => c.ft), y0 = y(f.length ? Math.min(...f) : 3000), l = palette(Math.round(hs((X(s.debut) + X(s.fin)) / 2))), a = net(X(s.debut)), b = net(X(s.fin)); voile(g, a, b, y0, bas, s.p, l, true); gouttes(g, a, b, y0, () => bas, { ...s.p, force: s.p.force * .8 }, 0, l, .12, s.debut % 97); }
  const R = rubans(S);
  // Nuages : une image par ruban, éclairée d'un bout à l'autre, puis posée par colonnes d'un point exactement
  for (const [i, z] of R.entries()) {
    const x0 = Math.max(0, X(z.debut)), x1 = Math.min(w, X(z.fin)), L = x1 - x0, ep = Math.round((EP[z.couv] || 36) * .62); if (L < 3) continue;
    const yPas = (q) => { const T = t0 + q / w * (t1 - t0); return Math.max(ep + 6, y((z.pas.find((p) => T < p.fin) || z.pas.at(-1)).ft)); };
    const yDe = (q) => { let s = 0; for (let k = -3; k <= 3; k++) s += yPas(Math.max(x0, Math.min(x1 - .1, q + 3 * k))); return s / 7; };
    const LL = Math.max(L, ep * 1.3), H1 = Math.ceil(ep * 1.9 * r), W1 = Math.ceil((LL + 2 * ep) * r), g0 = Math.round((x0 + (L - LL) / 2 - ep) * r), monter = document.createElement('canvas'); monter.width = W1; monter.height = H1;
    const m = monter.getContext('2d'), hh = (px) => Math.max(-12, Math.min(17.9, hs((g0 + px) / r))), bord = ep * .4 + (LL - L) / 2, pas = Math.max(1, Math.floor(W1 / 40));
    for (let n = 0; n < REPERES.length; n++) {  // chaque lumière, fondue avec ses voisines (les poids font 1 partout)
      const poids = (px) => { const s = hh(px), a = REPERES[n - 1] ?? -99, b = REPERES[n], c = REPERES[n + 1] ?? 99; return s < b ? Math.max(0, (s - a) / (b - a)) * (n ? 1 : 0) || (s === b ? 1 : 0) : Math.max(0, 1 - (s - b) / (c - b)); };
      const pts = []; for (let px = 0; px <= W1; px += pas) pts.push([px / W1, n === 0 && hh(px) <= REPERES[0] ? 1 : n === REPERES.length - 1 && hh(px) >= REPERES[n] ? 1 : poids(px)]);
      if (pts.every((p) => p[1] < .02)) continue;
      const o = document.createElement('canvas'); o.width = W1; o.height = H1; const q = o.getContext('2d'); q.save(); q.scale(r, r); const ok = poser(q, { couv: z.couv, w: LL, ep, graine: gr + i }, ep, ep * 1.7, palette(REPERES[n]), ech); q.restore(); pret = ok && pret; if (!ok) continue;
      const d = q.createLinearGradient(0, 0, W1, 0); for (const [u, a] of pts) d.addColorStop(Math.min(1, u), `rgba(0,0,0,${a})`);
      q.globalCompositeOperation = 'destination-in'; q.fillStyle = d; q.fillRect(0, 0, W1, H1); m.globalCompositeOperation = 'lighter'; m.drawImage(o, 0, 0);
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); const plein = z.pre ? .45 : 1;
    for (let px = 0; px < W1; px++) { const X1 = g0 + px, x = X1 / r; if (X1 < 0 || X1 >= c.width) continue; g.globalAlpha = plein * Math.max(0, 1 - Math.max(x0 - x, x - x1, 0) / bord); if (g.globalAlpha > .01) g.drawImage(monter, px, 0, 1, H1, X1, Math.round((yDe(Math.max(x0, Math.min(x1, x))) - ep * 1.7) * r), 1, H1); }
    g.restore();
    if (z.genre) { const xm = (x0 + x1) / 2, cb = z.genre === 'CB', yb = yDe(xm), L2 = Math.min(cb ? 96 : 44, L * (cb ? 1.1 : .7)); if (L2 > 16) pret = poser(g, { genre: z.genre, w: Math.round(L2 / 8) * 8, ep: Math.round(Math.max(40, (yb - 16) * (cb ? 1 : .55)) / 8) * 8, graine: gr + i }, xm - L2 / 2, yb, palette(Math.round(hs(xm) / 3) * 3), ech, z.pre ? .5 : 1) && pret; }
    if (z.pre) { g.save(); g.setLineDash([5, 4]); g.strokeStyle = '#eef5f980'; g.beginPath(); for (let x = x0; x <= x1; x += 3) g.lineTo(x, yDe(x) + 2); g.stroke(); g.restore(); }
  }
  // Visibilité
  const V = [];
  for (const s of S) {
    if (!s.src || s.perime) continue;
    const a = net(X(s.debut)), b = net(X(s.fin)), f = force(visMin(s.etat)), l = palette(Math.round(hs((a + b) / 2))); if (f) brume(g, a, b, y(f > .7 ? 500 : 1100), bas, f, l);
    const q = f || autres(s.etat) ? `${s.etat.cavok ? '' : texteVis(s.etat)} ${autres(s.etat)}`.trim() : ''; if (V.at(-1)?.q === q && V.at(-1).fin === s.debut && !V.at(-1).sec) V.at(-1).fin = s.fin; else V.push({ q, debut: s.debut, fin: s.fin });
    for (const x of [...s.temporaires, ...s.transitions]) { const e = x.section.etat, u = `${texteVis(e) === '9999' ? '' : texteVis(e)} ${autres(e)}`.trim(), n = V.find((v) => v.sec === x.section); if (!u) continue; if (n) n.fin = s.fin; else V.push({ q: `${titre(x.section)} ${u}`, sec: x.section, debut: s.debut, fin: s.fin }); const ft = force(visMin(e)); if (ft) brume(g, a, b, y(ft > .7 ? 500 : 1100), bas, ft * .4, l); }
  }
  // Sol, heures, vent
  g.fillStyle = '#0f1c28'; g.fillRect(0, bas, w, h - bas); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `11px ${POLICE}`; g.fillStyle = '#c3d0da';
  for (let q = Math.ceil(t0 / H / 3) * 3 * H; q <= t1; q += 3 * H) if (X(q) > 10 && X(q) < w - 10) { g.fillRect(X(q), bas, 1, 4); g.fillText(String(new Date(q).getUTCHours()).padStart(2, '0'), X(q), bas + 12); }
  let xv = -99; for (const s of S) { const v = s.src && !s.perime && s.etat.vent, x = Math.max(14, X(s.debut) + 8); if (v && x - xv > 26 && X(s.fin) - X(s.debut) > 5) { barbe(g, x, bas + 30, v.calme ? 0 : typeof v.dir === 'number' ? v.dir : null, v.kt, 15, '#e6eff5'); xv = x; } }
  return { c, S, R, V, X, y, pret };
}
