// Relais Cloudflare : METAR, TAF et SIGMET d'aviationweather.gov, lisibles par le site, avec 60 s de cache.
// Trois adresses fixes, liste de terrains fixe : le relais ne peut servir à rien d'autre.
import { TERRAINS } from './terrains.js';

const API = 'https://aviationweather.gov/api/data', SITE = 'https://lucas0904.github.io', DUREE = 60;
const memoire = new Map();

const lots = (n) => Array.from({ length: Math.ceil(TERRAINS.length / n) }, (_, i) => TERRAINS.slice(i * n, i * n + n).join(','));
/** Adresses à lire pour une route, ou null. Une réponse de la source est coupée à 400 messages : lots selon la durée. */
export function adresses(chemin, heures) {
  if (chemin === '/metar') return lots(heures === 9 ? 16 : 60).map((l) => `${API}/metar?format=raw&hours=${heures}&ids=${l}`);
  if (chemin === '/taf') return lots(80).map((l) => `${API}/taf?format=raw&ids=${l}`);
  if (chemin === '/sigmet') return [`${API}/isigmet?format=json`];
  return null;
}
async function lire(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'meteo-web/1.0' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 204) return '';
  if (!r.ok) throw new Error(`source ${r.status}`);
  return r.text();
}
/** Tout ou rien : une réponse partielle passerait pour complète. */
async function chercher(cle, urls, ctx) {
  const m = memoire.get(cle); if (m && Date.now() - m.maj * 1000 < DUREE * 1000) return m;
  const cache = globalThis.caches?.default, adresse = `https://relais.invalid${cle}`, c = await cache?.match(adresse);
  let d = c ? { maj: +c.headers.get('X-Maj'), texte: await c.text() } : null;
  if (!d) {
    const maj = Math.floor(Date.now() / 1000); d = { maj, texte: (await Promise.all(urls.map(lire))).join('\n') };
    if (cache) ctx.waitUntil(cache.put(adresse, new Response(d.texte, { headers: { 'Cache-Control': `max-age=${DUREE}`, 'X-Maj': String(maj) } })));
  }
  memoire.set(cle, d); return d;
}
export default {
  async fetch(requete, env, ctx) {
    const u = new URL(requete.url), entetes = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Expose-Headers': 'X-Maj', Vary: 'Origin', 'X-Content-Type-Options': 'nosniff' };
    const rendre = (texte, status, plus = {}) => new Response(texte, { status, headers: { ...entetes, 'Content-Type': 'text/plain; charset=utf-8', ...plus } });
    if (requete.method !== 'GET') return rendre('', 405);
    const h = u.searchParams.get('h') === '9' ? 9 : 2, urls = adresses(u.pathname, h);
    if (!urls) return rendre(u.pathname === '/' ? 'Relais en marche' : '', u.pathname === '/' ? 200 : 404);
    try {
      const d = await chercher(u.pathname + (u.pathname === '/metar' ? `?h=${h}` : ''), urls, ctx);
      return rendre(d.texte, 200, { 'X-Maj': String(d.maj), 'Cache-Control': `public, max-age=${DUREE}` });
    } catch (e) { return rendre(e.message, 502, { 'Cache-Control': 'no-store' }); }
  },
};
