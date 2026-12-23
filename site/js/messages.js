// Tri des messages reçus : même code pour la tâche GitHub et pour l'appli.
import { datePassee } from './decodeur.js';

export const HISTORIQUE = 8 * 3600e3;
const ZONE = { o: -13, e: 18, s: 38, n: 56 };

/** « METAR LFBO 221930Z … » → [OACI, heure en s, message] ou null. */
export function identifier(brut, maintenant) {
  const m = brut.match(/^(?:METAR |SPECI |TAF )?(?:(?:COR|AMD) )*([A-Z][A-Z0-9]{3}) (\d{2})(\d{2})(\d{2})Z\b/);
  const t = m && datePassee(+m[2], +m[3], +m[4], maintenant);
  return t ? [m[1], t / 1000, brut] : null;
}

/** Ajoute les messages reçus à l'historique, sans doublon, du plus ancien au plus récent. */
export function ranger(ancien, bruts, maintenant, duree, garder = Infinity) {
  const out = {};
  const ajouter = (id, t, brut) => {
    if (t * 1000 < maintenant - duree) return;
    const l = (out[id] ||= []);
    if (!l.some((x) => x[1] === brut)) l.push([t, brut]);
  };
  for (const [id, l] of Object.entries(ancien || {})) for (const [t, b] of l) ajouter(id, t, b);
  for (const b of bruts) { const r = identifier(b, maintenant); if (r) ajouter(...r); }
  for (const id of Object.keys(out)) out[id] = out[id].sort((a, b) => a[0] - b[0]).slice(-garder);
  return out;
}

/** Garde les SIGMET qui touchent la zone de l'appli. */
export function filtrerSigmet(liste, maintenant) {
  const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v) ? null : +v);
  return liste.filter((s) => s.validTimeTo * 1000 > maintenant - HISTORIQUE).map((s) => {
    const c = Array.isArray(s.coords) ? s.coords : [];
    const formes = (Array.isArray(c[0]) ? c : [c]).filter((f) => f?.length).map((f) => f.map((p) => [p.lon, p.lat]));
    return { fir: s.firId, nom: s.firName, numero: s.seriesId, danger: s.hazard, qualif: s.qualifier, base: num(s.base), sommet: num(s.top), debut: s.validTimeFrom, fin: s.validTimeTo, vers: s.dir || null, kt: num(s.spd), evol: s.chng || null, formes, brut: String(s.rawSigmet || '').trim() };
  }).filter((s) => {
    if (!s.formes.length) return /^(LF|EB|ED|EG|EH|EI|LE|LI|LP|LS|LO|EL)/.test(s.fir || '');
    return s.formes.some((f) => {
      const x = f.map((p) => p[0]), y = f.map((p) => p[1]);
      return Math.min(...x) < ZONE.e && Math.max(...x) > ZONE.o && Math.min(...y) < ZONE.n && Math.max(...y) > ZONE.s;
    });
  });
}
