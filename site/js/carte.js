// Carte : fond discret, aérodromes, zones SIGMET. Tout est dessiné à partir de l'heure du curseur.
import * as L from '../vendor/leaflet/leaflet-src.esm.js';
import { barbe } from './barbe.js';
import { sigmetsA } from './donnees.js';

export const COULEURS = ['#58b38a', '#e3a21a', '#d1552c', '#7d1d4e'];
const plis = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i + 1], a[i]]); return o; };
const dedans = (f, lon, lat) => { let k = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) if (f[i][1] > lat !== f[j][1] > lat && lon < (f[j][0] - f[i][0]) * (lat - f[i][1]) / (f[j][1] - f[i][1]) + f[i][0]) k = !k; return k; };

const Points = L.Layer.extend({
  initialize(peindre) { this.peindre = peindre; },
  onAdd(m) {
    this.m = m; this.c = L.DomUtil.create('canvas', '', m.getPane('markerPane'));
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

export function creerCarte(noeud, terrains, { toucher, sigmet, bouger }) {
  let vue = null;
  try { vue = JSON.parse(localStorage.getItem('vue')); } catch { /* sans importance */ }
  const m = L.map(noeud, { zoomControl: false, attributionControl: false, minZoom: 4, maxZoom: 11, zoomSnap: .25, maxBounds: [[33, -20], [60, 25]], maxBoundsViscosity: .8 });
  if (matchMedia('(min-width:860px)').matches) L.control.zoom({ position: 'topright' }).addTo(m);
  if (vue) m.setView(vue.c, vue.z); else m.fitBounds([[42.2, -4.9], [51.2, 8.6]], { padding: [6, 6] });
  const etat = { t: 0, etatDe: () => null, choisi: null, trajet: [], montre: { terrains: true, dangers: true }, suivi: false };
  // Une vue prise en suivant la position n'est pas gardée : elle la révélerait
  m.on('moveend', () => { if (etat.suivi) return; try { localStorage.setItem('vue', JSON.stringify({ c: m.getCenter(), z: m.getZoom() })); } catch { /* sans importance */ } });
  m.on('dragstart', () => bouger?.());

  let villes = [];
  const zones = L.layerGroup().addTo(m), trace = L.polyline([], { color: '#13263a', weight: 2, dashArray: '6 5', interactive: false }).addTo(m), moi = L.layerGroup().addTo(m);
  let signature = '';

  const points = new Points((g, t) => {
    const z = m.getZoom(), R = Math.max(4.5, Math.min(9, z * 1.5 - 3.6)), pris = [], vus = [];
    const libre = (x, y, w, h) => { if (pris.some((b) => x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h)) return false; pris.push([x, y, w, h]); return true; };
    if (etat.montre.terrains) for (const a of terrains) {
      if (!a.connu) continue;
      const p = m.latLngToContainerPoint([a.lat, a.lon]);
      if (p.x < -30 || p.y < -30 || p.x > t.x + 30 || p.y > t.y + 30) continue;
      const e = etat.etatDe(a.oaci), n = e && !e.perime ? e.cat.niveau : null;
      vus.push({ a, p, e, n }); pris.push([p.x - R, p.y - R, 2 * R, 2 * R]);
    }
    if (z >= 7) for (const { p, e, n } of vus) if (n !== null && e.etat.vent) { const v = e.etat.vent; barbe(g, p.x, p.y, v.calme ? 0 : v.dir === 'VRB' ? null : v.dir, v.calme ? 0 : v.kt, R + 15); }
    vus.sort((x, y) => (x.n ?? -1) - (y.n ?? -1));  // le plus dégradé par-dessus
    for (const { a, p, n, e } of vus) {
      g.beginPath(); g.arc(p.x, p.y, n === null ? R * .6 : R, 0, 7);
      g.fillStyle = n === null ? '#fbfcfa' : COULEURS[n]; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = n === null ? '#8b99a5' : '#fff'; g.stroke();
      if (n !== null) { g.beginPath(); g.arc(p.x, p.y, R + 1, 0, 7); g.lineWidth = .8; g.strokeStyle = '#13263a66'; g.stroke(); }
      if (n !== null && e.dangers.some((d) => ['orage', 'CB', 'TCU'].includes(d))) {  // CB, TCU ou TS dans le METAR ou le TAF
        const s = R * .62; g.beginPath(); g.moveTo(p.x + s * .35, p.y - s); g.lineTo(p.x - s * .55, p.y + s * .15); g.lineTo(p.x - s * .02, p.y + s * .15); g.lineTo(p.x - s * .3, p.y + s); g.lineTo(p.x + s * .6, p.y - s * .2); g.lineTo(p.x + s * .06, p.y - s * .2); g.closePath(); g.fillStyle = '#fff'; g.fill();
      }
      if (a.oaci === etat.choisi) { g.beginPath(); g.arc(p.x, p.y, R + 4.5, 0, 7); g.lineWidth = 2.5; g.strokeStyle = '#13263a'; g.stroke(); }
    }
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
    const ecrire = (s, x, y, c) => { g.lineWidth = 3; g.strokeStyle = '#f6f7f4d9'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
    if (z >= 7.5) {
      g.font = '700 11px B612';
      const ordre = [...vus].sort((x, y) => (y.a.oaci === etat.choisi) - (x.a.oaci === etat.choisi) || x.a.taille - y.a.taille);
      for (const { a, p } of ordre) { const w = g.measureText(a.oaci).width; if (libre(p.x + R + 4, p.y - 7, w, 14)) ecrire(a.oaci, p.x + R + 4, p.y, '#13263a'); }
    }
    g.font = '11px B612';
    for (const [nom, lon, lat, rang] of villes) {
      if (rang > z - 3) continue;
      const p = m.latLngToContainerPoint([lat, lon]), w = g.measureText(nom).width;
      if (p.x > w && p.x < t.x - w && p.y > 60 && p.y < t.y && libre(p.x - w / 2, p.y + R + 2, w, 13)) ecrire(nom, p.x - w / 2, p.y + R + 8, '#8795a1');
    }
  }).addTo(m);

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
    let mieux = null;
    if (etat.montre.terrains) for (const a of terrains) {
      if (!a.connu) continue;
      const d = m.latLngToContainerPoint([a.lat, a.lon]).distanceTo(q);
      if (d < 24 && (!mieux || d < mieux.d)) mieux = { d, a };
    }
    if (mieux) return toucher(mieux.a.oaci);
    const l = etat.montre.dangers ? sigmetsA(etat.t).filter((s) => s.formes.some((f) => dedans(f, latlng.lng, latlng.lat))) : [];
    if (l.length) sigmet(l); else toucher(null);
  });

  return {
    m, etat,
    dessiner() {
      const l = etat.montre.dangers ? sigmetsA(etat.t) : [], cle = l.map((s) => `${s.fir}${s.numero}${s.debut}`).join();
      if (cle !== signature) {
        signature = cle; zones.clearLayers();
        const places = [];
        for (const s of l) for (const f of s.formes) {
          const haut = s.base !== null && s.base > 19500;  // au-dessus du FL195 : trait fin, sans fond ni étiquette
          L.polygon(f.map(([x, y]) => [y, x]), { color: '#5b3fb5', weight: haut ? 1 : 2, dashArray: haut ? '2 5' : null, fillColor: '#5b3fb5', fillOpacity: haut ? 0 : .07, interactive: false }).addTo(zones);
          if (haut) continue;
          const c = f.reduce((a, p) => [a[0] + p[1] / f.length, a[1] + p[0] / f.length], [0, 0]);
          while (places.some((p) => Math.abs(p[0] - c[0]) < .7 && Math.abs(p[1] - c[1]) < 2)) c[0] -= .75;
          places.push(c);
          L.marker(c, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'picto', html: { TURB: 'TURB', ICE: 'ICE', TS: 'TS', TSGR: 'TSGR', MTW: 'MTW', VA: 'VA' }[s.danger] || '!' }) }).addTo(zones);
        }
      }
      trace.setLatLngs(etat.trajet.map((a) => [a.lat, a.lon]));
      points.redraw();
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
