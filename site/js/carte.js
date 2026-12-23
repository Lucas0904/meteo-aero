// Carte : fond discret, aérodromes, fronts et zones des TEMSI, SIGMET. Tout est dessiné à partir de l'heure du curseur.
import { coucheRadar } from './radar.js';
import * as L from '../vendor/leaflet/leaflet-src.esm.js';
import { barbe } from './barbe.js';
import { categorie, dangers } from './decodeur.js';
import { sigmetsA } from './donnees.js';
import { codePlafond, disque } from './mini.js';
import { enAttente, limiter } from './nuages.js';
import { BORNES, dansCellule } from './orages.js';
import { COULEUR_TEMSI, fleche, foudre, front, largeurSigne, signe, vitesse } from './signes.js';
import { carteA, dangersDe, dansZone, frontsA } from './temsi.js';

const CELLULE = '#c2410c';
export const COULEURS = ['#58b38a', '#e3a21a', '#d1552c', '#7d1d4e'];
const plis = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i + 1], a[i]]); return o; };
const dedans = (f, lon, lat) => { let k = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) if (f[i][1] > lat !== f[j][1] > lat && lon < (f[j][0] - f[i][0]) * (lat - f[i][1]) / (f[j][1] - f[i][1]) + f[i][0]) k = !k; return k; };

const Points = L.Layer.extend({
  initialize(peindre, pane = 'markerPane') { this.peindre = peindre; this.pane = pane; },
  onAdd(m) {
    this.m = m; this.c = L.DomUtil.create('canvas', '', m.getPane(this.pane));
    Object.assign(this.c.style, { pointerEvents: 'none', position: 'absolute' });
    m.on('move zoomend viewreset resize', this.redraw, this); m.on('zoomanim', this.cacher, this); this.redraw();
  },
  onRemove(m) { this.c.remove(); m.off('move zoomend viewreset resize', this.redraw, this); m.off('zoomanim', this.cacher, this); },
  cacher() { this.c.style.opacity = 0; },
  redraw() {
    if (this.attente) return;
    this.attente = requestAnimationFrame(() => {
      this.attente = 0;
      const t = this.m.getSize(), r = devicePixelRatio || 1, W = Math.round(t.x * r), H = Math.round(t.y * r);
      if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H; this.c.style.width = `${t.x}px`; this.c.style.height = `${t.y}px`; }
      L.DomUtil.setPosition(this.c, this.m.containerPointToLayerPoint([0, 0]));
      this.c.style.opacity = 1;
      const g = this.c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, t.x, t.y);
      this.peindre(g, t);
    });
  },
});

export function creerCarte(noeud, terrains, { toucher, danger, bouger }) {
  let vue = null;
  try { vue = JSON.parse(localStorage.getItem('vue')); } catch { /* sans importance */ }
  const m = L.map(noeud, { zoomControl: false, attributionControl: false, minZoom: 4, maxZoom: 11, zoomSnap: .25, maxBounds: [[33, -20], [60, 25]], maxBoundsViscosity: .8 });
  if (matchMedia('(min-width:860px)').matches) L.control.zoom({ position: 'topright' }).addTo(m);
  if (vue) m.setView(vue.c, vue.z); else m.fitBounds([[42.2, -4.9], [51.2, 8.6]], { padding: [6, 6] });
  const etat = { t: 0, etatDe: () => null, choisi: null, trajet: [], montre: { terrains: true, fronts: true, dangers: true, pluie: true }, pluie: null, suivi: false, vif: null, orages: null };
  // Une vue prise en suivant la position n'est pas gardée : elle la révélerait
  m.on('moveend', () => { if (etat.suivi) return; try { localStorage.setItem('vue', JSON.stringify({ c: m.getCenter(), z: m.getZoom() })); } catch { /* sans importance */ } });
  m.on('dragstart', () => bouger?.());

  let villes = [];
  const zones = L.layerGroup().addTo(m), trace = L.polyline([], { color: '#13263a', weight: 2, dashArray: '6 5', interactive: false }).addTo(m), moi = L.layerGroup().addTo(m);
  let signature = '', radar = null, signes = [];
  m.createPane('pluie').style.cssText = 'z-index:350;pointer-events:none';
  m.createPane('orages').style.cssText = 'z-index:580;pointer-events:none';
  m.createPane('fronts').style.cssText = 'z-index:590;pointer-events:none';
  // Boîtes occupées par les flèches des fronts : les signes des dangers les évitent
  let occupe = [], foudres = [];
  const lignes = new Points((g) => {
    occupe = []; const f = etat.montre.fronts ? frontsA(etat.t) : null; if (!f) return;
    const px = ([x, y]) => { const p = m.latLngToContainerPoint([y, x]); return [p.x, p.y]; }, taille = m.getZoom() < 6 ? 6.5 : 8;
    for (const u of f.fronts) {
      const leger = u.interp || !!u.fixe, mil = front(g, u.ligne.map(px), u, leger, taille); if (!mil || (u.vitesse_kt === null && !u.lent)) continue;
      const texte = u.lent ? 'SLW' : `${u.vitesse_kt} kt`; let q = u.fleche && px(u.fleche), cap = u.cap_deg;
      if (!q) { q = [mil.x, mil.y]; if (cap === null) cap = (Math.atan2(mil.nx, -mil.ny) * 180 / Math.PI + 360) % 360; }
      occupe.push(fleche(g, ...q, cap, texte, leger));
    }
  }, 'fronts');

  // Observé par satellite : cellules RDT (contour plein, tireté en dissipation) et éclairs
  const orage = new Points((g, t) => {
    foudres = []; const o = etat.montre.dangers ? etat.orages : null; if (!o) return;
    const px = ([x, y]) => { const p = m.latLngToContainerPoint([y, x]); return [p.x, p.y]; }, z = m.getZoom();
    if (o.li?.etat === 'ok') { const a = m.latLngToContainerPoint([BORNES[1][0], BORNES[0][1]]), b = m.latLngToContainerPoint([BORNES[0][0], BORNES[1][1]]); g.imageSmoothingEnabled = z < 9; g.drawImage(o.li.image, a.x, a.y, b.x - a.x, b.y - a.y); }
    if (o.rdt?.etat === 'ok') for (const c of o.rdt.cellules) {
      g.beginPath(); for (const p of c.polys) for (const r of p) { r.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...px(q))); g.closePath(); }
      const vif = etat.vif?.includes(c), fin = c.phase === 'EN DISSIPATION'; g.fillStyle = CELLULE; g.globalAlpha = vif ? .28 : fin ? .06 : .14; g.fill('evenodd'); g.globalAlpha = 1;
      g.lineJoin = 'round'; g.setLineDash([]); g.strokeStyle = '#fffaf5d0'; g.lineWidth = vif ? 5 : 3.6; g.stroke(); g.setLineDash(fin ? [4, 3] : []); g.strokeStyle = CELLULE; g.lineWidth = vif ? 3 : c.phase === 'EN DÉVELOPPEMENT' ? 2.4 : 1.6; g.stroke(); g.setLineDash([]);
      if (c.kt >= 5 && c.cap) {  // chemin parcouru en 30 min à la vitesse mesurée
        const f = c.polys[0][0], o = [0, 1].map((k) => { const v = f.map((p) => p[k]); return (Math.min(...v) + Math.max(...v)) / 2; }), [x, y] = px(o), l = c.kt / 2 / 60 / Math.cos(o[1] * Math.PI / 180), q = px([o[0] + l, o[1]])[0] - x, a = c.cap * Math.PI / 180, L = Math.max(10, q), X = x + Math.sin(a) * L, Y = y - Math.cos(a) * L;
        g.lineCap = 'round'; for (const [s, w] of [['#fffaf5d0', 4.4], ['#7c2d12', 1.8]]) { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); for (const k of [-1, 1]) { g.moveTo(X, Y); g.lineTo(X - Math.sin(a + k * .5) * 7, Y + Math.cos(a + k * .5) * 7); } g.stroke(); } g.lineCap = 'butt';
      }
    }
    // Aucun signe à la place d’une pastille ou de son badge : la maille jaune reste visible
    if (o.li?.etat === 'ok') { const vus = [], pastilles = etat.montre.terrains ? terrains.filter((a) => a.connu).map((a) => [...px([a.lon, a.lat]), !!etat.etatDe(a.oaci)?.dangers?.length]) : [], D = z >= 8 ? 26 : z >= 6.75 ? 22 : Math.max(4.5, z * 1.5 - 3.6); for (const f of o.li.foyers) { const [x, y] = px([f.lon, f.lat]); if (pastilles.some(([a, b, badge]) => Math.hypot(a - x, b - y) < 17 || (badge && x > a + D * .8 - 7 && x < a + D * .8 + 33 && y > b - D - 22 && y < b - D + 8))) continue; if (x < -9 || y < -9 || x > t.x + 9 || y > t.y + 9 || vus.some((v) => Math.hypot(v[0] - x, v[1] - y) < (z < 7 ? 26 : 44))) continue; vus.push([x, y]); foudres.push([x - 6, y - 8, 12, 16]); foudre(g, x, y, z < 6 ? .8 : 1); } }
  }, 'orages');
  const points = new Points((g, t) => {
    const z = m.getZoom(), scenes = z >= 6.75, RS = z >= 8 ? 24 : 20, R = Math.max(4.5, Math.min(9, z * 1.5 - 3.6)), pris = [...occupe.map((o) => o.boite), ...foudres], vus = [];
    const libre = (x, y, w, h) => { if (pris.some((b) => x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h)) return false; pris.push([x, y, w, h]); return true; };
    if (etat.montre.terrains) for (const a of terrains) {
      if (!a.connu) continue;
      const p = m.latLngToContainerPoint([a.lat, a.lon]);
      if (p.x < -30 || p.y < -30 || p.x > t.x + 30 || p.y > t.y + 30) continue;
      const e = etat.etatDe(a.oaci), n = e && !e.perime ? e.cat.niveau : null;
      vus.push({ a, p, e, n }); pris.push([p.x - R, p.y - R, 2 * R, 2 * R]);
    }
    // De près : le ciel de chaque terrain dans un disque ; en cas de chevauchement le terrain principal passe, l'autre reste une pastille
    limiter(4); const grands = [];
    if (scenes) for (const v of [...vus].sort((x, y) => (y.a.oaci === etat.choisi) - (x.a.oaci === etat.choisi) || x.a.taille - y.a.taille)) {
      if (v.n === null || grands.some((q) => Math.abs(q.p.x - v.p.x) < 2 * RS + 14 && Math.abs(q.p.y - v.p.y) < 2 * RS + 26)) continue;
      v.r = RS; v.k = disque(v.e, v.a, etat.t, RS); grands.push(v); pris.push([v.p.x - RS - 2, v.p.y - RS - 2, 2 * RS + 4, 2 * RS + 4]);
    }
    if (enAttente()) setTimeout(() => points.redraw(), 0); limiter(Infinity);
    if (scenes) for (const { p, e, n, r: q } of vus) if (n !== null && e.etat.vent) { const v = e.etat.vent; barbe(g, p.x, p.y, v.calme ? 0 : v.dir === 'VRB' ? null : v.dir, v.calme ? 0 : v.kt, (q || R) + 15); }
    vus.sort((x, y) => !!x.r - !!y.r || (x.n ?? -1) - (y.n ?? -1));  // le plus dégradé par-dessus
    for (const { a, p, n, e, r: q, k } of vus) {
      if (q) {
        if (k) g.drawImage(k, p.x - q, p.y - q, 2 * q, 2 * q); else { g.beginPath(); g.arc(p.x, p.y, q, 0, 7); g.fillStyle = '#9fb4c4'; g.fill(); }
        g.beginPath(); g.arc(p.x, p.y, q, 0, 7); g.lineWidth = 3.5; const fond = categorie(e.etat).niveau, pire = Math.max(n, ...[...e.transitions, ...e.temporaires].map((x) => categorie(x.etat).niveau ?? -1)); g.strokeStyle = COULEURS[fond ?? n]; g.stroke();
        if (pire > (fond ?? n)) { const s = 2 * Math.PI * q / 16; g.setLineDash([s, s]); g.strokeStyle = COULEURS[pire]; g.stroke(); g.setLineDash([]); }  // BECMG, TEMPO, PROB
        g.beginPath(); g.arc(p.x, p.y, q + 2.3, 0, 7); g.lineWidth = 1.2; g.strokeStyle = '#fff'; g.stroke();
        if (a.oaci === etat.choisi) { g.beginPath(); g.arc(p.x, p.y, q + 5, 0, 7); g.lineWidth = 2.5; g.strokeStyle = '#13263a'; g.stroke(); }
        continue;
      }
      g.beginPath(); g.arc(p.x, p.y, n === null ? R * .6 : R, 0, 7);
      g.fillStyle = n === null ? '#fbfcfa' : COULEURS[n]; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = n === null ? '#8b99a5' : '#fff'; g.stroke();
      if (n !== null) { g.beginPath(); g.arc(p.x, p.y, R + 1, 0, 7); g.lineWidth = .8; g.strokeStyle = '#13263a66'; g.stroke(); }
      if (a.oaci === etat.choisi) { g.beginPath(); g.arc(p.x, p.y, R + 4.5, 0, 7); g.lineWidth = 2.5; g.strokeStyle = '#13263a'; g.stroke(); }
    }
    // Dangers du TEMSI, posés là où le prévisionniste les a écrits, écartés des terrains si besoin
    signes = [];
    // Plusieurs lignes d'une même zone : le signe le plus fort de chaque genre suffit, le toucher les donne toutes
    const tous = etat.montre.dangers ? dangersDe(carteA(etat.t)) : [], meme = (a, b) => a.repere && b.repere && a.repere[0] === b.repere[0] && a.repere[1] === b.repere[1], e2 = z < 5.8 ? .82 : 1;
    for (const u of tous) {
      if (!u.repere || tous.some((v) => v !== u && v.genre === u.genre && meme(u, v) && (v.fort > u.fort || (v.fort === u.fort && v.id < u.id)))) continue;
      const p = m.latLngToContainerPoint([u.repere[1], u.repere[0]]), w = largeurSigne(u) * e2;
      if (p.x < -60 || p.y < -60 || p.x > t.x + 60 || p.y > t.y + 60) continue;
      const [x, y] = [[0, 0], ...[16, 28, 42, 58].flatMap((d) => [[d, 0], [-d, 0], [0, -d], [0, d], [d * .8, -d * .8], [-d * .8, d * .8]])].map(([a, b]) => [p.x + a, p.y + b]).find(([a, b]) => libre(a - w / 2 - 2, b - 13 * e2, w + 4, 26 * e2)) || [p.x, p.y];
      signe(g, u, x, y, etat.vif?.includes(u), e2); signes.push({ u: tous.filter((v) => v === u || meme(u, v)), x, y, w });
    }
    // TS, CB, TCU : plein = observé ; blanc = prévu ; blanc tireté = TEMPO, PROB ou BECMG
    g.font = '700 9.5px B612'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const poses = [];
    for (const { p, e, n, r: q } of vus) {
      if (n === null) continue;
      const mot = (d) => (d.includes('orage') ? 'TS' : d.includes('CB') ? 'CB' : d.includes('TCU') ? 'TCU' : null), sur = mot(e.dangers), peut = sur ? null : ['TS', 'CB', 'TCU'].find((m) => [...e.transitions, ...e.temporaires].some((x) => mot(dangers(x.section.etat)) === m)), s = sur || peut;
      if (!s) continue;
      const L = s.length * 6.6 + 6, D = q ? q + 2 : R, d = D * .8, coin = [[d, -D - 13.5], [-d - L, -D - 13.5], [d, D + .5], [-d - L, D + .5], [D + 2, -6.5], [-D - 2 - L, -6.5], [-L / 2, -D - 15], [-L / 2, D + 2]].map(([a, b]) => [p.x + a, p.y + b]).find(([a, b]) => libre(a, b, L, 13));
      const jumeau = !coin && poses.some((o) => o.s === s && o.sur === !!sur && Math.hypot(o.x - p.x, o.y - p.y) < 60);
      if (jumeau) continue;  // regroupé avec le badge identique du terrain voisin
      const [x, v] = coin || [p.x + d, p.y - D - 13.5]; if (!coin) pris.push([x, v, L, 13]); poses.push({ s, sur: !!sur, x: p.x, y: p.y });
      g.beginPath(); g.roundRect(x, v, L, 13, 3); g.fillStyle = e.src === 'OBS' ? '#5b3fb5' : '#fff'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#5b3fb5'; g.setLineDash(peut ? [2.5, 2] : []); g.stroke(); g.setLineDash([]);
      g.fillStyle = e.src === 'OBS' ? '#fff' : '#5b3fb5'; g.fillText(s, x + L / 2, v + 7);
    }
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
    const ecrire = (s, x, y, c) => { g.lineWidth = 3; g.strokeStyle = '#f6f7f4d9'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
    for (const { a, p, e } of grands) { g.textAlign = 'center'; g.font = '700 11px B612'; ecrire(a.oaci, p.x, p.y + RS + 11, '#13263a'); g.font = '10.5px B612'; const c = codePlafond(e); pris.push([p.x - 26, p.y + RS + 3, 52, 28]); ecrire(c, p.x, p.y + RS + 23, '#44576a'); g.textAlign = 'left'; }
    if (z >= 7.5) {
      g.font = '700 11px B612';
      const ordre = [...vus].sort((x, y) => (y.a.oaci === etat.choisi) - (x.a.oaci === etat.choisi) || x.a.taille - y.a.taille);
      for (const { a, p, r: q } of ordre) { if (q) continue; const w = g.measureText(a.oaci).width; if (libre(p.x + R + 4, p.y - 7, w, 14)) ecrire(a.oaci, p.x + R + 4, p.y, '#13263a'); }
    }
    for (const o of occupe) vitesse(g, o);
    g.font = '11px B612';
    for (const [nom, lon, lat, rang] of villes) {
      if (rang > z - 3) continue;
      const p = m.latLngToContainerPoint([lat, lon]), w = g.measureText(nom).width;
      if (p.x > w && p.x < t.x - w && p.y > 60 && p.y < t.y && libre(p.x - w / 2, p.y + R + 2, w, 13)) ecrire(nom, p.x - w / 2, p.y + R + 8, '#8795a1');
    }
  });
  orage.addTo(m); lignes.addTo(m); points.addTo(m);

  fetch('fixe/fond.json').then((r) => r.json()).then((f) => {
    const canvas = L.canvas({ padding: .4 }), s = (o) => ({ renderer: canvas, interactive: false, ...o });
    L.polygon(f.terres.map((a) => [plis(a)]), s({ stroke: true, color: '#b4c1ca', weight: 1, fillColor: '#f6f7f4', fillOpacity: 1 })).addTo(m);
    L.polygon(f.lacs.map((a) => [plis(a)]), s({ stroke: false, fillColor: '#d9e4eb', fillOpacity: 1 })).addTo(m);
    L.polyline(f.fleuves.map(plis), s({ color: '#cbd9e2', weight: 1 })).addTo(m);
    L.polyline(f.frontieres.map(plis), s({ color: '#c2c9cd', weight: 1, dashArray: '4 3' })).addTo(m);
    canvas.bringToBack?.(); trace.bringToFront(); zones.eachLayer((x) => x.bringToFront?.());
    villes = f.villes; points.redraw();
  }).catch(() => {});

  m.on('click', ({ containerPoint: q, latlng }) => {
    const s = signes.find((v) => Math.abs(v.x - q.x) < v.w / 2 + 5 && Math.abs(v.y - q.y) < 17);
    if (s) return danger(s.u, [], []);
    let mieux = null;
    if (etat.montre.terrains) for (const a of terrains) {
      if (!a.connu) continue;
      const d = m.latLngToContainerPoint([a.lat, a.lon]).distanceTo(q);
      if (d < 26 && (!mieux || d < mieux.d)) mieux = { d, a };
    }
    if (mieux) return toucher(mieux.a.oaci);
    const l = etat.montre.dangers ? sigmetsA(etat.t).filter((s) => s.formes.some((f) => dedans(f, latlng.lng, latlng.lat))) : [];
    const z = etat.montre.dangers ? dangersDe(carteA(etat.t)).filter((u) => dansZone(u, latlng.lng, latlng.lat)) : [];
    const o = etat.montre.dangers && etat.orages?.rdt?.etat === 'ok' ? etat.orages.rdt.cellules.filter((c) => dansCellule(c, latlng.lng, latlng.lat)) : [];
    if (l.length || z.length || o.length) danger(z, l, o); else toucher(null);
  });

  return {
    m, etat,
    dessiner() {
      const l = etat.montre.dangers ? sigmetsA(etat.t) : [], c = etat.montre.dangers ? carteA(etat.t) : null, cle = `${l.map((s) => `${s.fir}${s.numero}${s.debut}`).join()}|${c?.cle}${c?.t}|${(etat.vif || []).map((u) => u.id).join()}`;
      if (cle !== signature) {
        signature = cle; zones.clearLayers();
        const vus = new Set(), remplis = new Set(), tirets = { turbulence: '7 5', ondes: '7 5' };
        for (const u of dangersDe(c)) {  // une masse porte souvent plusieurs dangers : son contour n'est tracé qu'une fois
          const vif = etat.vif?.includes(u), k = JSON.stringify(u.trace[0] || ''); if (!u.contour || !u.trace.length || (vus.has(k) && !vif)) continue; vus.add(k);
          if (vif && u.contour && !remplis.has(k)) remplis.add(k), L.polygon(u.polys.map((p) => p.map((r) => r.map(([x, y]) => [y, x]))), { stroke: false, fillColor: COULEUR_TEMSI, fillOpacity: .02, interactive: false }).addTo(zones);
          L.polyline(u.trace.map((r) => r.map(([x, y]) => [y, x])), { color: COULEUR_TEMSI, weight: vif ? 2.4 : 1, opacity: vif ? .95 : .38, dashArray: tirets[u.genre] || (u.renvoi ? '4 4' : null), interactive: false, smoothFactor: .6 }).addTo(zones);
        }
        const places = [], aire = (f) => Math.abs(f.reduce((a, p, i) => { const n = f[(i + 1) % f.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0));
        for (const s of l) { const grande = [...s.formes].sort((u, v) => aire(v) - aire(u))[0]; for (const f of s.formes) {
          const haut = s.base !== null && s.base > 19500;  // au-dessus du FL195 : trait fin, sans fond ni étiquette
          L.polygon(f.map(([x, y]) => [y, x]), { color: '#5b3fb5', weight: haut ? .8 : 1.2, opacity: haut ? .55 : .8, dashArray: haut ? '2 5' : null, fillColor: '#5b3fb5', fillOpacity: haut ? 0 : .02, interactive: false }).addTo(zones);
          if (haut || f !== grande) continue;
          const mot = { TURB: 'TURB', ICE: 'ICE', TS: 'TS', TSGR: 'TSGR', MTW: 'MTW', VA: 'VA' }[s.danger] || '!', c = f.reduce((a, p) => [a[0] + p[1] / f.length, a[1] + p[0] / f.length], [0, 0]);
          while (places.some((p) => Math.abs(p[0] - c[0]) < .7 && Math.abs(p[1] - c[1]) < 2)) c[0] -= .75;
          places.push([...c, mot]);
          L.marker(c, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'picto', html: mot }) }).addTo(zones);
        } }
      }
      const v = etat.montre.pluie ? etat.pluie : null;
      if (v?.url !== radar?.url) {
        const vieux = radar?.couche; radar = v && { url: v.url, couche: coucheRadar(L, v.url, { opacity: .78, pane: 'pluie' }).addTo(m) };
        if (vieux) { if (radar) { radar.couche.once('load', () => vieux.remove()); setTimeout(() => vieux.remove(), 4000); } else vieux.remove(); }
      }
      trace.setLatLngs(etat.trajet.map((a) => [a.lat, a.lon]));
      orage.redraw(); lignes.redraw(); points.redraw();
    },
    aller(a) { m.setView([a.lat, a.lon], Math.max(m.getZoom(), 7.5)); },
    position(p, direction, suivi, vieux) {
      moi.clearLayers(); etat.suivi = suivi;
      if (!p) return;
      L.circle([p.lat, p.lon], { radius: p.precision, color: '#0b72d9', weight: 1, opacity: .5, fillColor: '#0b72d9', fillOpacity: .1, interactive: false }).addTo(moi);
      const f = direction ? (direction.genre === 'route' ? `<path d="M24 1l8 14H16z" fill="#0b72d9" stroke="#fff" stroke-width="1.5" transform="rotate(${direction.deg} 24 24)"/>` : `<path d="M24 24L12 0a27 27 0 0 1 24 0z" fill="#0b72d9" opacity=".3" transform="rotate(${direction.deg} 24 24)"/>`) : '';
      L.marker([p.lat, p.lon], { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: `moi${vieux ? ' vieux' : ''}`, html: `<svg width="48" height="48">${f}<circle cx="24" cy="24" r="8" fill="#0b72d9" stroke="#fff" stroke-width="3"/></svg>` }) }).addTo(moi);
      if (suivi) m.setView([p.lat, p.lon], Math.max(m.getZoom(), 8), { animate: false });
    },
  };
}
