// Pluie observée : mosaïque radar de RainViewer, une image toutes les 10 min sur 2 h. Rien dans le futur.
const INDEX = 'https://api.rainviewer.com/public/weather-maps.json', PAS = 600, ZOOM_MAX = 7;
let index = null, lu = 0;
export async function chargerRadar() {
  if (Date.now() - lu < 100e3) return index;
  lu = Date.now();
  try {
    const r = await fetch(INDEX, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`réponse ${r.status}`);
    const j = await r.json(); index = { pas: PAS, images: j.radar.past.map((x) => [x.time, `${j.host}${x.path}`]) };
  } catch { /* on garde le dernier index : son âge est contrôlé à l'affichage */ }
  return index;
}
/** Image valable à l'heure t (ms), jamais plus vieille que deux pas, jamais dans le futur. */
export function imageRadar(t, idx = index) {
  if (!idx?.images?.length) return null;
  const l = idx.images.filter(([s]) => s * 1000 <= t); if (!l.length) return null;
  const [s, u] = l.at(-1);
  return t / 1000 - s <= 2 * (idx.pas || PAS) ? { t: s * 1000, url: u } : null;
}
export const radarConnu = () => !!index?.images?.length;
/** Échos faibles, gris et translucides dans la palette d'origine : en bleu pâle, pour rester lisibles sur la carte. */
export function teinter(d) {
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i + 3] < 250) { d[i] = 122; d[i + 1] = 186; d[i + 2] = 222; d[i + 3] = Math.min(190, d[i + 3] * 1.05); }
  return d;
}
/** Couche Leaflet d'une image. Le détail s'arrête au niveau 7 (environ 600 m) : au-delà, agrandi. */
export function coucheRadar(L, url, options) {
  const Couche = L.TileLayer.extend({
    createTile(c, fini) {
      const k = document.createElement('canvas'), im = new Image(), n = this.getTileSize(); k.width = k.height = n.x; im.crossOrigin = 'anonymous';
      im.onload = () => { const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, n.x, n.y); const d = g.getImageData(0, 0, n.x, n.y); teinter(d.data); g.putImageData(d, 0, 0); fini(null, k); };
      im.onerror = () => fini(new Error('radar'), k); im.src = this.getTileUrl(c); return k;
    },
    _abortLoading() {}, _removeTile(cle) { L.GridLayer.prototype._removeTile.call(this, cle); },  // tuiles en toile : rien à interrompre
  });
  return new Couche(`${url}/512/{z}/{x}/{y}/2/1_0.png`, { tileSize: 512, zoomOffset: -1, maxNativeZoom: ZOOM_MAX + 1, minZoom: 1, ...options });
}
