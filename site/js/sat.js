// Satellite (EUMETSAT, WMS public) : masque nuageux et hauteur du sommet, toutes les 15 min.
const WMS = 'https://view.eumetsat.int/geoserver', C = { s: 41, n: 52, o: -6, e: 10, w: 640, h: 440 }, Q = 15 * 60e3, FT = 3.28084;
// Couleur → hauteur (m), relevée sur la légende de msg_fes:cth. Écart entre deux teintes : environ 250 m.
const TEINTES = [[1, 0, 1, 352], [43, 18, 13, 740], [75, 30, 13, 998], [103, 47, 0, 1257], [141, 32, 24, 1483], [177, 0, 63, 1741], [199, 0, 120, 2193], [192, 0, 192, 2548], [174, 0, 206, 2742], [149, 0, 221, 2936], [111, 0, 238, 3194], [46, 0, 236, 3517], [0, 0, 255, 3776], [0, 31, 252, 4196], [0, 58, 252, 4454], [0, 82, 255, 4712], [0, 119, 255, 5003], [0, 147, 255, 5261], [0, 172, 255, 5487], [0, 195, 255, 5746], [0, 217, 255, 5972], [0, 237, 255, 6198], [0, 255, 255, 6330], [0, 242, 214, 6650], [0, 228, 162, 6909], [0, 211, 100, 7199], [0, 205, 62, 7393], [0, 192, 0, 7716], [31, 197, 0, 7910], [69, 201, 0, 8200], [102, 209, 0, 8653], [131, 217, 0, 8943], [157, 225, 0, 9169], [182, 233, 0, 9428], [207, 241, 0, 9686], [231, 248, 0, 9912], [255, 255, 0, 10170], [255, 232, 0, 10397], [255, 208, 0, 10655], [255, 184, 0, 10881], [255, 159, 0, 11139], [255, 132, 0, 11398], [255, 103, 0, 11656], [255, 69, 0, 12076], [251, 31, 0, 12399], [254, 0, 0, 12657], [234, 48, 48, 13109], [204, 79, 79, 13368], [181, 119, 119, 13626], [160, 160, 160, 14078], [175, 175, 175, 14337], [191, 191, 191, 14595], [205, 205, 205, 14853], [235, 235, 235, 15500]];
/** Hauteur en m d'une couleur de l'image, ou null si elle n'est pas dans l'échelle. */
export function hauteur(r, g, b, a = 255) {
  if (a < 200) return null;
  let m = 40, z = null;
  for (const t of TEINTES) { const d = Math.abs(t[0] - r) + Math.abs(t[1] - g) + Math.abs(t[2] - b); if (d < m) { m = d; z = t[3]; } }
  return z;
}
let fin = null, lu = 0, demande = null;
/** Heure de la dernière image : le serveur renvoie sinon l'image la plus proche sans le dire. */
async function derniere() {
  if (Date.now() - lu < 4 * 60e3) return fin;
  demande ??= (async () => {
    try {
      const l = await Promise.all(['cth', 'clm'].map(async (c) => {
        const r = await fetch(`${WMS}/msg_fes/${c}/ows?service=WMS&version=1.3.0&request=GetCapabilities`, { signal: AbortSignal.timeout(20000) });
        return Date.parse((await r.text()).match(/<Dimension name="time" default="([^"]+)"/)[1]);
      }));
      fin = Math.min(...l); lu = Date.now();
    } finally { demande = null; }
    return fin;
  })();
  return demande;
}
async function image(couche, t) {
  const u = `${WMS}/ows?service=WMS&version=1.3.0&request=GetMap&layers=msg_fes:${couche}&styles=&crs=EPSG:4326&bbox=${C.s},${C.o},${C.n},${C.e}&width=${C.w}&height=${C.h}&format=image/png&transparent=true&time=${new Date(t).toISOString().slice(0, 19)}Z`;
  const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
  if (!r.ok || !/image/.test(r.headers.get('content-type'))) throw new Error('satellite');
  const b = await createImageBitmap(await r.blob()), k = document.createElement('canvas'); k.width = C.w; k.height = C.h;
  const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0);
  return g.getImageData(0, 0, C.w, C.h).data;
}
const vues = new Map();
/**
 * Passage du satellite pour l'heure t. Renvoie tout de suite { etat: 'ok' | 'attente' | 'indispo', quand, lire(lon, lat) } ;
 * `pret` est appelé quand l'image arrive. lire → { nuage: true | false | null, sommet: ft | null }.
 */
export function satellite(t, pret) {
  if (Date.now() - lu > 4 * 60e3 && !demande) derniere().then(pret, () => { lu = Date.now() - 3 * 60e3; pret(); });
  if (!fin) return { etat: demande ? 'attente' : 'indispo' };
  const q = Math.min(fin, Math.floor(t / Q) * Q);
  if (!vues.has(q)) {
    const v = { etat: 'attente', quand: q }; vues.set(q, v);
    if (vues.size > 40) vues.delete(vues.keys().next().value);
    Promise.all([image('clm', q), image('cth', q)]).then(([m, h]) => {
      v.lire = (lon, lat) => {
        const x = Math.floor((lon - C.o) / (C.e - C.o) * C.w), y = Math.floor((C.n - lat) / (C.n - C.s) * C.h);
        if (x < 0 || y < 0 || x >= C.w || y >= C.h) return { nuage: null, sommet: null };
        const i = (y * C.w + x) * 4;
        const n = m[i + 3] < 200 ? null : m[i] > 200 && m[i + 1] > 200 && m[i + 2] > 200, z = hauteur(h[i], h[i + 1], h[i + 2], h[i + 3]);
        return { nuage: n, sommet: n && z ? Math.round(z * FT / 1000) * 1000 : null };
      };
      v.etat = 'ok';
    }, () => { v.etat = 'indispo'; setTimeout(() => vues.delete(q), 60e3); }).then(pret);
  }
  return vues.get(q);
}
