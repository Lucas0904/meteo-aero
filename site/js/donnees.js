// Données METAR, TAF et SIGMET : lecture des fichiers, puis état d'un terrain à une heure donnée.
import { categorie, dangers, decoder, separer, tafA } from './decodeur.js';
import { filtrerSigmet, HISTORIQUE, ranger } from './messages.js';

/** Adresse du relais (dossier relais/), sans barre finale. Vide : fichiers publiés par GitHub seulement. */
export const RELAIS = 'https://meteo-aero.prepa-vfr-lucas.workers.dev';

export const MIN = 60e3, H = 3600e3;
export const AGE_METAR = 75 * MIN;  // au-delà, une observation est PÉRIMÉE
export const AGE_FICHIER = { metar: 60 * MIN, taf: 3 * H, sigmet: 60 * MIN };

export const base = { metar: null, taf: null, sigmet: null, exemple: false };
const memo = new Map();
/** Décode une seule fois chaque message. */
export function lire([s, brut]) {
  const cle = `${s} ${brut}`;
  if (!memo.has(cle)) { if (memo.size > 9000) memo.clear(); memo.set(cle, decoder(brut, s * 1000)); }
  return memo.get(cle);
}

const dernier = (l, ok) => { for (let i = (l?.length || 0) - 1; i >= 0; i--) if (ok(l[i])) return l[i]; return null; };
/** Dernière observation faite au plus tard à t. */
export const metarA = (id, t, b = base) => dernier(b.metar?.messages[id], (m) => m[0] * 1000 <= t);
/** Dernier TAF émis qui couvre t. */
export function tafPour(id, t, b = base) {
  return dernier(b.taf?.messages[id], (m) => { const d = lire(m); return d.annule || d.nil || (d.debut !== null && t >= d.debut && t < d.fin); });
}

/**
 * État d'un terrain à l'heure t. Passé et présent : METAR (OBS). Futur : TAF (PREV). Jamais l'un à la place de l'autre.
 * { src, etat, cat, dangers, perime, age, message, heure, temporaires[], transitions[], incertain }
 */
export function etatA(id, t, maintenant, b = base) {
  if (t <= maintenant) {
    const m = metarA(id, t, b);
    if (!m) return null;
    const d = lire(m), age = t - m[0] * 1000;
    if (d.nil || !d.etat) return null;
    return { src: 'OBS', etat: d.etat, cat: categorie(d.etat), dangers: dangers(d.etat), age, perime: age > AGE_METAR, heure: m[0] * 1000, message: d, temporaires: [], transitions: [], incertain: false };
  }
  const m = tafPour(id, t, b);
  const d = m && lire(m), a = d && tafA(d, t);
  if (!a) return null;
  // Évolution en cours : la plus basse des deux catégories
  const c = [a.dominant, ...a.transitions.map((x) => x.etat)].map(categorie).sort((x, y) => (y.niveau ?? -1) - (x.niveau ?? -1))[0];
  return { src: 'PREV', etat: a.dominant, cat: c, dangers: dangers(a.dominant), age: maintenant - m[0] * 1000, perime: false, heure: m[0] * 1000, message: d, temporaires: a.temporaires, transitions: a.transitions, incertain: a.incertain };
}

/** Suite des états d'un terrain entre deux heures : [{debut, fin, ...etatA}] (base de la coupe temporelle). */
export function suite(id, debut, fin, maintenant, b = base) {
  const bornes = new Set([debut, fin, maintenant]);
  for (const m of b.metar?.messages[id] || []) { bornes.add(m[0] * 1000); bornes.add(m[0] * 1000 + AGE_METAR); }
  for (const m of b.taf?.messages[id] || []) {
    const d = lire(m);
    for (const x of [d.debut, d.fin, ...(d.sections || []).flatMap((s) => [s.debut, s.fin])]) if (x) bornes.add(x);
  }
  const l = [...bornes].filter((x) => x >= debut && x <= fin).sort((x, y) => x - y);
  return l.slice(0, -1).map((x, i) => ({ debut: x, fin: l[i + 1], ...(etatA(id, x + (x === maintenant ? 1 : 0), maintenant, b) || { src: null }) }));
}

const p3 = (n) => String(n).padStart(3, '0');
/** Couches nuageuses d'un état, chacune avec son code : [{code, couv, ft (sol), genre}]. */
export function couches(e) {
  return (e?.nuages || []).map((n) => ({ couv: n.couv, ft: n.ft, genre: n.genre, code: `${n.couv || '///'}${n.ft === null || n.ft === undefined ? '///' : p3(Math.round(n.ft / 100))}${n.genre || ''}` }));
}

const deux = (n) => String(n).padStart(2, '0');
export const hhmm = (t) => { const d = new Date(t); return `${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}`; };
export const duree = (ms) => { const m = Math.max(0, Math.round(ms / MIN)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${deux(m % 60)}`; };
export const km = (m) => (m >= 9999 ? '10 km' : m >= 5000 ? `${String(Math.round(m / 100) / 10).replace('.', ',')} km` : `${m} m`);
export const texteVis = (e) => (e?.cavok ? 'CAVOK' : !e?.vis ? null : `${e.vis.m >= 9999 ? '≥ ' : e.vis.min ? '> ' : e.vis.max ? '< ' : ''}${km(e.vis.m)}${(e.visDir || []).map((d) => ` · ${km(d.m)} ${d.dir || ''}`).join('')}`);
export function texteVent(v) {
  if (!v) return null;
  if (v.calme) return 'CALME';
  return `${v.dir === 'VRB' ? 'VRB' : v.dir === null ? '///' : `${p3(v.dir)}°`} ${v.kt} kt${v.rafale ? ` G${v.rafale}` : ''}${v.variation ? ` ${p3(v.variation[0])}V${p3(v.variation[1])}` : ''}`;
}
/** Valeurs d'un état, sans phrase : [[étiquette, valeur]]. */
export function valeurs(e) {
  if (!e) return [];
  const out = [['VENT', texteVent(e.vent)], ['VIS', texteVis(e)]];
  if (e.rvr?.length) out.push(['RVR', e.rvr.map((r) => `${r.piste} ${r.m ?? '///'} m${{ U: ' ↗', D: ' ↘', N: ' →' }[r.tendance] || ''}`).join(' · ')]);
  if (e.temps?.length) out.push(['TEMPS', e.temps.map((w) => w.code).join(' ')]);
  if (!e.cavok) out.push(['NUAGES', couches(e).map((c) => c.code).join(' · ') || e.ciel || null]);
  if (e.t !== undefined && e.t !== null) out.push(['T · Td', `${e.t} · ${e.td ?? '///'} °C`]);
  if (e.qnh) out.push(['QNH', `${Math.round(e.qnh)}`]);
  if (e.recent?.length) out.push(['RE', e.recent.map((w) => w.code).join(' ')]);
  if (e.cisaillement) out.push(['WS', 'WS']);
  return out.filter((x) => x[1]);
}

/** SIGMET valides à l'heure t. */
export const sigmetsA = (t, b = base) => (b.sigmet?.liste || []).filter((s) => s.debut * 1000 <= t && t < s.fin * 1000 && !/\bCNL SIGMET\b/.test(s.brut));
const niveau = (ft) => (ft === null ? '///' : ft === 0 ? 'SFC' : `FL${p3(Math.round(ft / 100))}`);
export const trancheSigmet = (s) => (s.base === null && s.sommet === null ? 'NON LU' : s.base === null ? `TOP ${niveau(s.sommet)}` : `${niveau(s.base)} – ${niveau(s.sommet)}`);
export const nomSigmet = (s) => `${s.qualif || ''} ${{ TURB: 'TURB', ICE: 'ICE', TS: 'TS', TSGR: 'TSGR', MTW: 'MTW', VA: 'VA', TC: 'TC' }[s.danger] || s.danger || ''}`.trim();

/** Ajoute la réponse du relais aux données d'une source. */
export function fondre(f, vieux, texte, maj, maintenant) {
  if (vieux && maj <= vieux.maj) return vieux;
  if (f === 'sigmet') return { maj, liste: filtrerSigmet(JSON.parse(texte || '[]'), maintenant) };
  const recus = f === 'taf' ? separer(texte) : texte.split('\n').map((l) => l.trim()).filter(Boolean);
  if (recus.length < (f === 'taf' ? 10 : 20)) return vieux;  // réponse incomplète : on garde l'âge réel
  return { maj, messages: f === 'taf' ? ranger(vieux?.messages, recus, maintenant, 36 * H, 3) : ranger(vieux?.messages, recus, maintenant, HISTORIQUE) };
}
async function parRelais(f) {
  const maintenant = Date.now(), trou = f === 'metar' && !(maintenant - (base.metar?.maj || 0) * 1000 < 1.5 * H);
  const r = await fetch(`${RELAIS}/${f}${trou ? '?h=9' : ''}`, { signal: AbortSignal.timeout(25000) }), maj = +r.headers.get('X-Maj');
  if (r.ok && maj) base[f] = fondre(f, base[f], await r.text(), maj, maintenant);
}
/** Complète par le relais, plus frais. `pret` est appelé après chaque source : l'affichage n'attend jamais le relais. */
export const rafraichir = (pret) => Promise.all((RELAIS ? ['metar', 'taf', 'sigmet'] : []).map((f) => parRelais(f).then(pret, () => { /* relais absent : fichiers publiés */ })));
/** Recharge les trois fichiers publiés. Un fichier non reçu laisse le précédent en place : son âge continue de courir. */
export async function charger() {
  await Promise.all(['metar', 'taf', 'sigmet'].map(async (f) => {
    try {
      const r = await fetch(`donnees/${f}.json`, { cache: 'no-cache' });
      if (!r.ok) return;
      const d = await r.json();
      if (d?.maj && (!base[f] || d.maj >= base[f].maj)) base[f] = d;
    } catch { /* hors ligne */ }
  }));
}
/** État d'une source : { mot: 'INDISPO' | 'PÉRIMÉ' | '', age }. */
export function etatSource(f, maintenant) {
  if (!base[f]) return { mot: 'INDISPO', age: null };
  const age = maintenant - base[f].maj * 1000;
  return { mot: age > AGE_FICHIER[f] ? 'PÉRIMÉ' : '', age };
}
