// Pluie en direct : images géoréférencées préparées par le serveur (donnees/radar.json), choisies par le curseur.
// Format : { source, pas (s), bornes: [[sud, ouest], [nord, est]], images: [[s, "fichier.png"], …] }. Fichier absent : pas de couche.
let index = null;
export async function chargerRadar() {
  try { const r = await fetch('donnees/radar.json', { cache: 'no-cache' }); index = r.ok ? await r.json() : null; } catch { /* on garde le dernier index */ }
  return index;
}
/** Image valable à l'heure t (ms), jamais plus vieille que deux pas, jamais dans le futur. */
export function imageRadar(t, idx = index) {
  if (!idx?.images?.length) return null;
  const l = idx.images.filter(([s]) => s * 1000 <= t); if (!l.length) return null;
  const [s, f] = l.at(-1);
  return t / 1000 - s <= 2 * (idx.pas || 300) ? { t: s * 1000, url: `donnees/${f}`, bornes: idx.bornes, source: idx.source } : null;
}
export const radarConnu = () => !!index?.images?.length;
