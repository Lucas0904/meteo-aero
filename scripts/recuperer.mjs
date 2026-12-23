// Récupère METAR, TAF et SIGMET (aviationweather.gov) et écrit les fichiers lus par l'appli.
//   node scripts/recuperer.mjs <dossier de sortie> [adresse du site en ligne]
// L'adresse du site sert à relire les fichiers précédents : ils portent l'historique des METAR, et ils sont
// republiés tels quels, avec leur ancienne heure, quand une source ne répond pas.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { separer } from '../site/js/decodeur.js';
import { filtrerSigmet, HISTORIQUE, ranger } from '../site/js/messages.js';

export { filtrerSigmet, identifier, ranger } from '../site/js/messages.js';

const API = 'https://aviationweather.gov/api/data';

async function lire(url, essai = 1) {
  const r = await fetch(url, { headers: { 'User-Agent': 'meteo-web/1.0' }, signal: AbortSignal.timeout(30000) });
  if (r.status >= 500 && essai < 3) { await new Promise((ok) => setTimeout(ok, 4000 * essai)); return lire(url, essai + 1); }
  if (r.status === 204) return '';
  if (!r.ok) throw new Error(`réponse ${r.status}`);
  return r.text();
}

async function principal(sortie, site) {
  const maintenant = Date.now();
  const { terrains } = JSON.parse(await readFile(new URL('../site/fixe/terrains.json', import.meta.url), 'utf8'));
  // Une réponse est coupée à 400 messages : lots plus petits quand on demande plus d'heures
  const lots = (n) => Array.from({ length: Math.ceil(terrains.length / n) }, (_, i) => terrains.slice(i * n, i * n + n).map((t) => t[0]).join(','));
  await mkdir(sortie, { recursive: true });
  const avant = async (f) => {
    if (!site) return readFile(`${sortie}/${f}`, 'utf8').then(JSON.parse).catch(() => null);
    return fetch(`${site.replace(/\/$/, '')}/donnees/${f}?${maintenant}`, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  };
  const parLots = async (quoi, plus, n = 100, limite = Infinity) => {
    const out = [];
    for (const ids of lots(n)) if (Date.now() < limite) out.push(await lire(`${API}/${quoi}?format=raw${plus}&ids=${ids}`));
    return out.join('\n');
  };
  const maj = Math.floor(maintenant / 1000);
  const sources = {
    'metar.json': async (vieux) => {
      const lignes = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
      const recus = lignes(await parLots('metar', '&hours=2', 60));
      if (recus.length < 20) throw new Error(`${recus.length} METAR reçus`);
      // Première fois, ou après un arrêt : heures manquantes, si la source répond assez vite
      const trou = vieux ? Math.min(9, Math.ceil((maj - vieux.maj) / 3600) + 1) : 9;
      if (trou > 2) try { recus.push(...lignes(await parLots('metar', `&hours=${trou}`, Math.floor(150 / trou), Date.now() + 90e3))); } catch (e) { console.log(`historique METAR : ${e.message}`); }
      return { maj, messages: ranger(vieux?.messages, recus, maintenant, HISTORIQUE) };
    },
    'taf.json': async (vieux) => {
      const recus = separer(await parLots('taf', ''));
      if (recus.length < 10) throw new Error(`${recus.length} TAF reçus`);
      return { maj, messages: ranger(vieux?.messages, recus, maintenant, 36 * 3600e3, 3) };
    },
    'sigmet.json': async () => ({ maj, liste: filtrerSigmet(JSON.parse(await lire(`${API}/isigmet?format=json`) || '[]'), maintenant) }),
  };
  const etat = { maj, erreurs: {} };
  for (const [f, recuperer] of Object.entries(sources)) {
    const vieux = await avant(f);
    let donnees = vieux;
    try { donnees = await recuperer(vieux); console.log(`${f} : à jour`); } catch (e) {
      etat.erreurs[f] = e.message;
      console.log(`::warning::${f} : ${e.message}${vieux ? ', fichier précédent gardé' : ''}`);
    }
    if (donnees) await writeFile(`${sortie}/${f}`, JSON.stringify(donnees));
  }
  await writeFile(`${sortie}/etat.json`, JSON.stringify(etat));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('Usage : node scripts/recuperer.mjs <dossier> [adresse du site]'); process.exit(1); }
  await principal(process.argv[2], process.argv[3]);
}
