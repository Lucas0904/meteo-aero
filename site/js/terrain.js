// Scène d'un terrain (METAR ou TAF à l'heure du curseur) et coupe temporelle.
import { COUVERTURE } from './nuages.js';
import { POLICE, Placeur, brume, ciel, echelle, eclair, encre, etoiles, force, gouttes, graduations, manche, orage, poser, precipitation, toile, voile } from './dessin.js';
import { couches, km, suite } from './donnees.js';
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
  const place = (c, y0, ep, pre = '', x0 = 0, x1 = w) => { const s = pre + c.code, m = [.5, .3, .7, .4, .6, .22, .8]; const dans = m.map((f) => [x0 + (x1 - x0) * f, y0 - ep * .36]), sous = m.map((f) => [x0 + (x1 - x0) * f, y0 + 11]), plein = COUVERTURE[c.couv] === 1 && !pre; P.ecrire(s, [...(plein ? [...dans, ...sous] : [...sous, ...dans]), ...m.map((f) => [x0 + (x1 - x0) * f, y0 - ep - 8])], { t: 12.5, c: plein ? enc.surNuage : enc.clair, halo: plein ? (lum.nuit > .6 ? '#8fa6b8b0' : '#ffffffa0') : enc.ombre }); };
  const noms = [];
  [...l].reverse().forEach((c, i) => {
    if (c.ft === null) { noms.push([c, null]); return; }
    const ep = EP[c.couv] || 40, y0 = Math.max(haut + ep * .6, y(c.ft));
    if (c.genre) { const cb = c.genre === 'CB', H = cb ? Math.max(120, y0 - haut * .55) : Math.max(74, (y0 - haut) * .5), L = cb ? Math.min(w * .62, 250) : Math.min(w * .3, 120); pret = poser(g, { genre: c.genre, w: Math.round(L), ep: Math.round(H / 8) * 8, graine: gr + i }, w * .66 - L / 2, y0, lum, ech, alpha) && pret; }
    const plein = COUVERTURE[c.couv] === 1; pret = poser(g, { couv: c.couv, w: plein ? w + 140 : w - 20, ep, graine: gr + i * 3 + c.ft % 7 }, plein ? -70 : 10, y0, lum, ech, alpha) && pret;
    noms.push([c, y0, ep]);
  });
  if (p) voile(g, -w * .2, w * 1.2, yp - 4, sol, p, lum);
  // TEMPO, PROB, BECMG : transparents, base en tirets
  for (const x of [...(e?.transitions || []), ...(e?.temporaires || [])]) for (const c of couches(x.section.etat)) {
    if (c.ft === null) continue;
    const ep = EP[c.couv] || 40, y0 = Math.max(haut + ep * .6, y(c.ft)); pret = poser(g, { couv: c.couv, w: w - 20, ep, graine: gr + c.ft % 11 + 5 }, 10, y0, lum, ech, .42) && pret;
    g.save(); g.setLineDash([6, 5]); g.strokeStyle = '#eef5f9b0'; g.beginPath(); g.moveTo(54, y0 + 2); g.lineTo(w - 10, y0 + 2); g.stroke(); g.restore(); noms.push([c, y0, ep, `${titre(x.section)} `]);
  }
  const f = force(vis), yv = l.some((c) => c.couv === 'VV') ? haut : Math.max(haut, Math.min(y(f > .7 ? 500 : 1500), sol - 40)); brume(g, 0, w, yv, h, f, lum);
  for (const [c, y0, ep, pre] of noms) if (y0 === null) P.ecrire(c.code, [[w * .5, haut + 4], [w * .7, haut + 4], [w * .3, haut + 4]], { t: 12.5, halo: enc.ombre }); else place(c, y0, ep, pre);
  const cl = { t: 12.5, halo: enc.ombre };
  if (etat) {
    if (!l.length) P.ecrire(etat.cavok ? 'CAVOK' : etat.ciel || 'NON LU', [[w * .5, y(3500)]], { ...cl, t: 15 });
    const s = autres(etat); if (s) P.ecrire(s, [[w * .8, (yp + sol) / 2], [w * .25, (yp + sol) / 2], [w * .5, (yp + sol) / 2], [w * .8, sol - 20]], { ...cl, t: 14 });
    const q = etat.cavok ? '' : texteVis(etat); if (q) P.ecrire(q, [[w * .24, sol - 12], [w * .5, sol - 12], [w * .24, sol + 14]], { ...cl, t: 14 });
    const pied = (s, x, y, a) => { g.font = `13px ${POLICE}`; g.textAlign = a; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = '#0c1820a0'; g.strokeText(s, x, y); g.fillStyle = '#f3f8fb'; g.fillText(s, x, y); };
    const tt = (n) => (n === null || n === undefined ? '//' : `${n < 0 ? 'M' : ''}${String(Math.abs(n)).padStart(2, '0')}`);
    if (etat.t !== undefined && etat.t !== null) pied(`${tt(etat.t)}/${tt(etat.td)}`, 14, h - 34, 'left');
    if (etat.qnh) pied(`Q${Math.round(etat.qnh)}`, 14, h - 15, 'left');
    if (etat.vent) { const v = etat.vent; pied(v.calme ? '00000KT' : `${v.dir === 'VRB' ? 'VRB' : v.dir === null ? '///' : String(v.dir).padStart(3, '0')}${String(v.kt).padStart(2, '0')}${v.rafale ? `G${v.rafale}` : ''}KT`, w - 14, h - 15, 'right'); if (v.variation) pied(v.variation.map((x) => String(x).padStart(3, '0')).join('V'), w - 14, h - 34, 'right'); }
    if (etat.rvr?.length) etat.rvr.slice(0, 3).forEach((r, i) => pied(`R${r.piste}/${r.m ?? '////'}`, w * .5, h - 15 - i * 19, 'center'));
  }
  graduations(g, w, y, 12, [1000, 2000, 3000, 5000, 7000, 10000], lum, false, true, P);
  const vent = etat?.vent, cote = vent && typeof vent.dir === 'number' ? Math.sin((vent.dir + 180 - az) * RAD) : .8, ts = orage(etat);
  return { pret, bouge: !!(p || ts || (vent && vent.kt > 2)) && !e?.perime, animer(g, s) {
    if (p && !e.perime) gouttes(g, -10, w + 10, yp - 3, () => sol + 4, p, s, lum, vent ? cote * Math.min(.5, vent.kt / 60) * -1 : .1, gr);
    if (ts && !e.perime && (s === 0 || s % 5.3 < .16 || (s % 5.3 > .24 && s % 5.3 < .32))) eclair(g, w * .66 + 14 * Math.sin(Math.floor(s / 5.3) * 2.1), yp, sol, Math.floor(s / 5.3) + 1);
    if (vent) manche(g, w * .82, sol + B * .42, cote, vent.calme ? 0 : vent.kt, Math.min(54, B * .8), s);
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
/** Coupe temporelle : l'heure en abscisse, l'altitude (sol) en ordonnée. */
export function coupeTemps(k, { terrain, t, maint, t0, t1 }, ech) {
  const { g, w, h } = toile(k), bas = h - 54, y = echelle(20, bas, 10000), X = (q) => (q - t0) / (t1 - t0) * w, S = suite(terrain.oaci, t0, t1, maint);
  const P = new Placeur(g, w, h), enc = encre(palette(-12)), gr = graine(terrain.oaci) + 40; let pret = true;
  const hs = (x) => soleil(t0 + x / w * (t1 - t0), terrain.lat, terrain.lon).h;
  for (let x = 0; x < w; x += 2) ciel(g, x, 2.5, 0, bas, palette(hs(x + 1)));
  g.font = `10px ${POLICE}`; g.textBaseline = 'middle';
  for (const a of [1000, 2000, 3000, 5000]) { g.fillStyle = '#ffffff1f'; g.fillRect(0, y(a), w, 1); }
  // Précipitations
  const R0 = [];
  for (const s of S) { const p = s.src && !s.perime && precipitation(s.etat.temps); if (!p) continue; const u = R0.at(-1); if (u?.p.code === p.code && u.fin === s.debut) u.fin = s.fin; else R0.push({ p, etat: s.etat, debut: s.debut, fin: s.fin }); }
  for (const s of R0) { const { p } = s, f = couches(s.etat).filter((c) => c.ft !== null).map((c) => c.ft), y0 = y(f.length ? Math.min(...f) : 3000), l = palette(Math.round(hs((X(s.debut) + X(s.fin)) / 2))); voile(g, X(s.debut), X(s.fin), y0, bas, p, l); gouttes(g, X(s.debut), X(s.fin), y0, () => bas, { ...p, force: p.force * .8 }, 0, l, .12, s.debut % 97); }
  const R = rubans(S);
  // Nuages, colonne par colonne : hauteur du créneau, lumière de l'heure
  for (const [i, r] of R.entries()) {
    const x0 = Math.max(0, X(r.debut)), x1 = Math.min(w, X(r.fin)), L = x1 - x0, ep = Math.round((EP[r.couv] || 36) * .62); if (L < 3) continue;
    const yPas = (q) => { const T = t0 + q / w * (t1 - t0); return Math.max(ep + 6, y((r.pas.find((p) => T < p.fin) || r.pas.at(-1)).ft)); };
    const yDe = (q) => { let s = 0; for (let k = -3; k <= 3; k++) s += yPas(Math.max(x0, Math.min(x1 - .1, q + 3 * k))); return s / 7; };
    const LL = Math.max(L, ep * 1.3), dx = (L - LL) / 2; g.save(); g.globalAlpha = r.pre ? .45 : 1;
    const bord = ep * .4 + (LL - L) / 2, c0 = Math.max(0, x0 - bord), c1 = Math.min(w, x1 + bord), images = new Map();
    for (let x = c0; x < c1; x += 3) {
      const s = Math.max(-12, Math.min(17.9, hs(x))); let n = 0; while (n < REPERES.length - 2 && s >= REPERES[n + 1]) n++;
      const f = (s - REPERES[n]) / (REPERES[n + 1] - REPERES[n]), yb = yDe(Math.max(x0, Math.min(x1, x))), a1 = g.globalAlpha, dehors = Math.max(x0 - x - 3, x + 3 - x1, 0), a0 = a1 * Math.max(0, 1 - dehors / bord);
      for (const [m, a] of [[n, 1], [n + 1, f]]) {
        if (a < .04) continue;
        const cle = m; if (!images.has(cle)) { const o = document.createElement('canvas'); o.width = Math.ceil((LL + 2 * ep) * 1.5); o.height = Math.ceil(ep * 1.9 * 1.5); const q = o.getContext('2d'); q.scale(1.5, 1.5); const ok = poser(q, { couv: r.couv, w: LL, ep, graine: gr + i }, ep, ep * 1.7, palette(REPERES[m]), ech); pret = ok && pret; images.set(cle, ok ? o : null); }
        const o = images.get(cle); if (!o) continue;
        const sx = (x - x0 - dx + ep) * 1.5, l = Math.min(3.2, c1 - x + .2); if (sx < 0 || sx + l * 1.5 > o.width) continue;
        g.globalAlpha = a0 * a; g.drawImage(o, sx, 0, l * 1.5, o.height, x, yb - ep * 1.7, l, ep * 1.9);
      }
      g.globalAlpha = a1;
    }
    g.restore();
    if (r.genre) { const xm = (x0 + x1) / 2, cb = r.genre === 'CB', yb = yDe(xm), L2 = Math.min(cb ? 96 : 44, L * (cb ? 1.1 : .7)); if (L2 > 16) pret = poser(g, { genre: r.genre, w: Math.round(L2 / 8) * 8, ep: Math.round(Math.max(40, (yb - 16) * (cb ? 1 : .55)) / 8) * 8, graine: gr + i }, xm - L2 / 2, yb, palette(Math.round(hs(xm) / 3) * 3), ech, r.pre ? .5 : 1) && pret; }
    if (r.pre) { g.save(); g.setLineDash([5, 4]); g.strokeStyle = '#eef5f9b0'; g.beginPath(); for (let x = x0; x <= x1; x += 3) g.lineTo(x, yDe(x) + 2); g.stroke(); g.restore(); }
  }
  // Visibilité
  const V = [];
  for (const s of S) {
    if (!s.src || s.perime) continue;
    const v = visMin(s.etat), f = force(v), l = palette(Math.round(hs((X(s.debut) + X(s.fin)) / 2))); if (f) brume(g, X(s.debut), X(s.fin) + .5, y(f > .7 ? 500 : 1100), bas, f, l);
    const q = f || autres(s.etat) ? `${s.etat.cavok ? '' : texteVis(s.etat)} ${autres(s.etat)}`.trim() : ''; if (V.at(-1)?.q === q && V.at(-1).fin === s.debut) V.at(-1).fin = s.fin; else V.push({ q, debut: s.debut, fin: s.fin });
    for (const x of [...s.temporaires, ...s.transitions]) { const e = x.section.etat, u = `${texteVis(e) === '9999' ? '' : texteVis(e)} ${autres(e)}`.trim(), z = V.find((n) => n.sec === x.section); if (!u) continue; if (z) z.fin = s.fin; else V.push({ q: `${titre(x.section)} ${u}`, sec: x.section, debut: s.debut, fin: s.fin }); const ft = force(visMin(e)); if (ft) brume(g, X(s.debut), X(s.fin) + .5, y(ft > .7 ? 500 : 1100), bas, ft * .4, l); }
  }
  // Sol, heures, vent
  g.fillStyle = '#0f1c28'; g.fillRect(0, bas, w, h - bas); g.textAlign = 'center'; g.font = `11px ${POLICE}`; g.fillStyle = '#c3d0da';
  for (let q = Math.ceil(t0 / H / 3) * 3 * H; q <= t1; q += 3 * H) if (X(q) > 10 && X(q) < w - 10) { g.fillRect(X(q), bas, 1, 4); g.fillText(String(new Date(q).getUTCHours()).padStart(2, '0'), X(q), bas + 12); }
  let xv = -99; for (const s of S) { const v = s.src && !s.perime && s.etat.vent; const x = Math.max(14, X(s.debut) + 8); if (v && x - xv > 26 && X(s.fin) - X(s.debut) > 5) { barbe(g, x, bas + 30, v.calme ? 0 : typeof v.dir === 'number' ? v.dir : null, v.kt, 15, '#e6eff5'); xv = x; } }
  if (!S.some((s) => s.src === 'PREV')) P.ecrire('TAF INDISPO', [[X(maint) + (w - X(maint)) / 2, y(2500)]], { t: 13, halo: enc.ombre });
  g.fillStyle = '#ffffff55'; g.fillRect(X(maint), 0, 1, bas);
  const xc = Math.max(1, Math.min(w - 1, X(t))); g.fillStyle = '#ffb938'; g.fillRect(xc - 1, 0, 2, bas); g.beginPath(); g.arc(xc, bas, 6, 0, 7); g.fill();
  // Codes, une fois par couche
  R.sort((a, b) => !!a.pre - !!b.pre || (b.fin - b.debut) - (a.fin - a.debut));
  for (const r of R) {
    const x0 = Math.max(0, X(r.debut)), x1 = Math.min(w, X(r.fin)), ep = (EP[r.couv] || 36) * .62, c = [];
    for (const f of [.5, .3, .7, .15, .85]) { const x = Math.max(34, Math.min(w - 34, x0 + (x1 - x0) * f)), T = t0 + (x0 + (x1 - x0) * f) / w * (t1 - t0), p = r.pas.find((q) => T < q.fin) || r.pas.at(-1); c.push([x, y(p.ft) + 9, p], [x, y(p.ft) - ep - 6, p]); }
    if (r.src === 'OBS' && x1 - x0 < 30) continue;
    for (const [x, yy, p] of c) if (P.ecrire(r.pre + p.code, [[x, yy]], { t: 10.5, halo: enc.ombre })) break;
  }
  for (const v of V) if (v.q && X(v.fin) - X(v.debut) > 14) { const x = Math.max(36, Math.min(w - 36, (X(v.debut) + X(v.fin)) / 2)); P.ecrire(v.q, [[x, bas - 9], [x, bas - 22], [x, bas - 35]], { t: 10.5, halo: enc.ombre }); }
  return pret;
}
