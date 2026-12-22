// Décodeur METAR, SPECI et TAF en français. Calcul pur, sans affichage : testé par tests/decodeur.test.mjs.
//
// Règle de base : un groupe que le décodeur ne connaît pas est toujours signalé (cat « inconnu »).
// Il n'est jamais ignoré ni deviné, et le message brut reste disponible.
//
// Les fractions sont écrites ⟨1|2⟩ dans les textes : l'affichage les transforme en vrai trait de fraction.

const nf = new Intl.NumberFormat('fr-FR');
export const nombre = (v) => nf.format(v).replace(/[\u202f\u00a0]/g, '\u202f');
const MILLE = 1609.344;

/* ---------- Dates : un message ne donne que le jour et l'heure ---------- */
const jourExiste = (a, m, j) => new Date(Date.UTC(a, m, j)).getUTCDate() === j;
function candidats(j, h, min, ref) {
  const r = new Date(ref), out = [];
  if (!(j >= 1 && j <= 31) || h > 24 || min > 59 || (h === 24 && min > 0)) return out;
  for (const dm of [-2, -1, 0, 1, 2]) {
    const p = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + dm, 1));
    if (jourExiste(p.getUTCFullYear(), p.getUTCMonth(), j)) out.push(Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), j, h, min));
  }
  return out;
}
/** Date la plus proche de la référence (changement de mois et d'année compris). */
export function dateProche(j, h, min, ref) {
  let best = null;
  for (const c of candidats(j, h, min, ref)) if (best === null || Math.abs(c - ref) < Math.abs(best - ref)) best = c;
  return best;
}
/** Heure d'émission : la plus récente qui ne soit pas dans le futur (tolérance 2 h). */
export function datePassee(j, h, min, ref) {
  let best = null;
  for (const c of candidats(j, h, min, ref)) if (c <= ref + 2 * 3600e3 && (best === null || c > best)) best = c;
  return best;
}
const premiereApres = (j, h, min, debut) => candidats(j, h, min, debut).filter((c) => c > debut).sort((a, b) => a - b)[0] ?? null;

const p2 = (n) => String(n).padStart(2, '0');
export const heureUTC = (t) => { const d = new Date(t); return `${p2(d.getUTCHours())}h${p2(d.getUTCMinutes())}`; };
export const jourHeure = (t) => { const d = new Date(t); return `le ${d.getUTCDate() === 1 ? '1er' : d.getUTCDate()} à ${heureUTC(t)} UTC`; };

/* ---------- Vocabulaire ---------- */
const PHEN = {
  DZ: 'bruine', RA: 'pluie', SN: 'neige', SG: 'neige en grains', IC: 'cristaux de glace', PL: 'granules de glace', GR: 'grêle',
  GS: 'grésil ou petite grêle', UP: 'précipitation non identifiée', BR: 'brume', FG: 'brouillard', FU: 'fumée', VA: 'cendres volcaniques',
  DU: 'poussière', SA: 'sable', HZ: 'brume sèche', PO: 'tourbillons de poussière', SQ: 'grains', FC: 'trombe (nuage en entonnoir)',
  SS: 'tempête de sable', DS: 'tempête de poussière',
};
const PRECIP = new Set(['DZ', 'RA', 'SN', 'SG', 'IC', 'PL', 'GR', 'GS', 'UP']);
const COUV = { FEW: 'Quelques nuages (1 à 2 octas)', SCT: 'Nuages épars (3 à 4 octas)', BKN: 'Nuages fragmentés (5 à 7 octas)', OVC: 'Ciel couvert (8 octas)' };
const COULEURS = { BLU: 'bleu', WHT: 'blanc', GRN: 'vert', YLO: 'jaune', YLO1: 'jaune 1', YLO2: 'jaune 2', AMB: 'ambre', RED: 'rouge' };
const DIRS = { N: 'le nord', NE: 'le nord-est', E: 'l’est', SE: 'le sud-est', S: 'le sud', SW: 'le sud-ouest', W: 'l’ouest', NW: 'le nord-ouest' };
const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const et = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);
const de = (s) => (/^[aeiouyéèêh]/i.test(s) ? `d’${s}` : `de ${s}`);

export function decoderTemps(tok) {
  const m = tok.match(/^(\+|-)?(VC)?((?:MI|BC|PR|DR|BL|SH|TS|FZ)*)((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*)$/);
  if (!m || (!m[3] && !m[4])) return null;
  const desc = m[3].match(/../g) || [], phen = m[4].match(/../g) || [];
  if (desc.length > 2 || (!phen.length && desc.some((d) => !['TS', 'SH'].includes(d)))) return null;
  if (m[1] && !phen.length) return null;
  const fz = desc.includes('FZ');
  const noms = phen.map((p) => (fz && p === 'FG' ? 'brouillard givrant' : fz ? `${PHEN[p]} se congelant` : PHEN[p]));
  let t = et(noms);
  if (desc.includes('MI')) t = `mince couche ${de(t)}`;
  if (desc.includes('BC')) t = `bancs ${de(t)}`;
  if (desc.includes('PR')) t = `${t} couvrant une partie de l’aérodrome`;
  if (desc.includes('DR')) t = `chasse basse ${de(t)}`;
  if (desc.includes('BL')) t = `chasse élevée ${de(t)}`;
  if (desc.includes('SH')) t = noms.length ? `averses ${de(t)}` : 'averses';
  if (desc.includes('TS')) t = noms.length ? `orage avec ${t}` : 'orage';
  if (m[1] === '+' && phen.includes('FC')) t = 'tornade ou trombe marine';
  else if (phen.some((p) => PRECIP.has(p) || p === 'SS' || p === 'DS')) {
    if (m[1] === '-') t += ', intensité faible';
    else if (m[1] === '+') t += ', intensité forte';
    else if (!m[2]) t += ', intensité modérée';
  }
  if (m[2]) t += ' au voisinage (pas sur l’aérodrome)';
  return { code: tok, intensite: m[1] || '', voisinage: !!m[2], desc, phen, texte: maj(t) };
}

export const metres = (m) => (m >= 5000 ? `${nombre(Math.round(m / 100) / 10)} km` : `${nombre(Math.round(m / 10) * 10)} m`);
const piste = (p) => (p === '88' ? 'toutes les pistes' : `piste ${p}`);

const DEPOT = { 0: 'sèche et dégagée', 1: 'humide', 2: 'mouillée ou flaques', 3: 'givre ou gelée blanche', 4: 'neige sèche', 5: 'neige mouillée', 6: 'neige fondante', 7: 'glace', 8: 'neige compactée ou roulée', 9: 'ornières gelées', '/': 'nature du dépôt non signalée' };
const ETENDUE = { 1: '10 % de la piste ou moins', 2: '11 à 25 % de la piste', 5: '26 à 50 % de la piste', 9: '51 à 100 % de la piste', '/': 'étendue non signalée' };
function epaisseur(c) {
  if (c === '//') return 'épaisseur non significative ou non mesurée';
  const n = +c;
  if (n === 0) return 'épaisseur inférieure à 1 mm';
  if (n <= 90) return `épaisseur ${n} mm`;
  const cm = { 92: 10, 93: 15, 94: 20, 95: 25, 96: 30, 97: 35, 98: 40 }[n];
  return cm ? `épaisseur ${cm} cm${n === 98 ? ' ou plus' : ''}` : n === 99 ? 'piste hors service' : null;
}
function freinage(c) {
  if (c === '//') return 'freinage non signalé';
  if (+c <= 90) return `coefficient de frottement 0,${c}`;
  return { 91: 'freinage faible', 92: 'freinage moyen à faible', 93: 'freinage moyen', 94: 'freinage moyen à bon', 95: 'freinage bon', 99: 'freinage non fiable' }[+c] || null;
}

const GIVRAGE_MIL = ['Pas de givrage', 'Givrage faible', 'Givrage faible dans les nuages', 'Givrage faible dans les précipitations', 'Givrage modéré', 'Givrage modéré dans les nuages', 'Givrage modéré dans les précipitations', 'Givrage fort', 'Givrage fort dans les nuages', 'Givrage fort dans les précipitations'];
const TURB_MIL = { 0: 'Pas de turbulence', 1: 'Turbulence faible', 2: 'Turbulence modérée occasionnelle en air clair', 3: 'Turbulence modérée fréquente en air clair', 4: 'Turbulence modérée occasionnelle dans les nuages', 5: 'Turbulence modérée fréquente dans les nuages', 6: 'Turbulence forte occasionnelle en air clair', 7: 'Turbulence forte fréquente en air clair', 8: 'Turbulence forte occasionnelle dans les nuages', 9: 'Turbulence forte fréquente dans les nuages', X: 'Turbulence extrême' };

/* ---------- Un groupe ---------- */
const vitesse = (s, u) => Math.round(+s * ({ KT: 1, MPS: 1.94384, KMH: 0.539957 }[u]));

function visSM(signe, entier, seul, num, den, e) {
  const milles = seul !== null ? seul : entier + +num / +den;
  const m = Math.round(milles * MILLE);
  e.vis = { m, min: signe === 'P', max: signe === 'M' };
  const q = seul !== null ? String(seul) : `${entier ? `${entier} ` : ''}⟨${num}|${den}⟩`;
  return { cat: 'visibilite', texte: `Visibilité ${signe === 'P' ? 'supérieure à ' : signe === 'M' ? 'inférieure à ' : ''}${q} ${milles >= 2 ? 'milles terrestres' : 'mille terrestre'} (environ ${metres(m)})` };
}

// Reçoit le mot et l'état ; renvoie { cat, texte, mots? } ou null si le mot n'est pas reconnu.
function groupe(tok, e, ctx, suivant) {
  let m;
  // Vent
  if ((m = tok.match(/^(\d{3}|VRB|\/\/\/)(P?)(\d{2,3}|\/\/)(?:G(P?)(\d{2,3}|\/\/))?(KT|MPS|KMH)$/))) {
    const [, d, plus, f, gplus, g, u] = m;
    if (/\d/.test(d) && +d > 360) return { cat: 'inconnu', texte: `Direction de vent impossible (${d}°)` };
    if (f === '//' || d === '///') {
      e.vent = f === '//' ? null : { dir: null, kt: vitesse(f, u), rafale: g && g !== '//' ? vitesse(g, u) : null };
      return { cat: 'vent', texte: f === '//' ? 'Vent non mesuré' : `Direction du vent non mesurée, force ${vitesse(f, u)} kt` };
    }
    const kt = vitesse(f, u), raf = g && g !== '//' ? vitesse(g, u) : null;
    const conv = u === 'KT' ? '' : ` (${+f}${raf !== null ? `, rafales ${+g}` : ''} ${u === 'MPS' ? 'm/s' : 'km/h'} dans le message)`;
    if (+f === 0 && !g) { e.vent = { dir: 0, kt: 0, rafale: null, calme: true }; return { cat: 'vent', texte: 'Vent calme' }; }
    e.vent = { dir: d === 'VRB' ? 'VRB' : +d, kt, rafale: raf };
    return { cat: 'vent', texte: `Vent ${d === 'VRB' ? 'de direction variable' : `du ${d}°`}, ${plus ? 'plus de ' : ''}${kt} kt${raf !== null ? `, rafales ${gplus ? 'à plus de ' : ''}${raf} kt` : ''}${conv}` };
  }
  if ((m = tok.match(/^(\d{3})V(\d{3})$/)) && +m[1] <= 360 && +m[2] <= 360) {
    if (e.vent) e.vent.variation = [+m[1], +m[2]];
    return { cat: 'vent', texte: `Direction variable entre ${m[1]}° et ${m[2]}°` };
  }
  // Visibilité
  if (tok === 'CAVOK') {
    Object.assign(e, { cavok: true, vis: { m: 10000, min: true }, visDir: [], temps: [], nuages: [], ciel: 'CAVOK' });
    return { cat: 'visibilite', texte: 'CAVOK : visibilité d’au moins 10 km, aucun nuage sous 5 000 ft (ou sous l’altitude minimale de secteur la plus haute), ni CB ni TCU, pas de temps significatif' };
  }
  if ((m = tok.match(/^(\d{4})(NDV)?$/)) && !e.vis) {
    const v = +m[1];
    e.vis = v === 9999 ? { m: 10000, min: true } : { m: v };
    return { cat: 'visibilite', texte: (v === 9999 ? 'Visibilité de 10 km ou plus' : v === 0 ? 'Visibilité inférieure à 50 m' : `Visibilité ${metres(v)}`) + (m[2] ? ' (capteur sans distinction de direction)' : '') };
  }
  if ((m = tok.match(/^(\d{4})(N|NE|E|SE|S|SW|W|NW)$/))) {
    const v = +m[1] === 9999 ? 10000 : +m[1];
    (e.visDir ||= []).push({ m: v, dir: m[2] });
    if (!e.vis) e.vis = { m: v };
    return { cat: 'visibilite', texte: `Visibilité ${v >= 10000 ? 'de 10 km ou plus' : metres(v)} vers ${DIRS[m[2]]}` };
  }
  if (tok === '////' && !e.vis) return { cat: 'visibilite', texte: 'Visibilité non mesurée' };
  if ((m = tok.match(/^(P|M)?(?:(\d{1,2})|(\d)\/(\d{1,2}))SM$/)) && !(m[4] && !+m[4])) return visSM(m[1], 0, m[2] ? +m[2] : null, m[3], m[4], e);
  if (/^\d$/.test(tok) && (m = (suivant || '').match(/^(\d)\/(\d{1,2})SM$/)) && +m[2]) return { ...visSM('', +tok, null, m[1], m[2], e), mots: 2 };
  if ((m = tok.match(/^(\d{1,2})KM$/)) && !e.vis) { e.vis = { m: +m[1] * 1000 }; return { cat: 'visibilite', texte: `Visibilité ${+m[1]} km` }; }
  // Portée visuelle de piste
  if ((m = tok.match(/^R(\d{2}[LCR]?)\/\/{4}\/?$/))) return { cat: 'rvr', texte: `Portée visuelle non mesurée, ${piste(m[1])}` };
  if ((m = tok.match(/^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?\/?([UDN])?$/))) {
    const pied = !!m[6], k = pied ? 0.3048 : 1;
    const val = (s, v) => `${s === 'P' ? 'plus de ' : s === 'M' ? 'moins de ' : ''}${nombre(pied ? Math.round((+v * k) / 10) * 10 : +v)} m`;
    (e.rvr ||= []).push({ piste: m[1], m: Math.round(+m[3] * k), max: m[5] ? Math.round(+m[5] * k) : null, tendance: m[7] || null });
    const tend = { U: ', en hausse', D: ', en baisse', N: ', sans changement net' }[m[7]] || '';
    return { cat: 'rvr', texte: `Portée visuelle ${piste(m[1])} : ${m[5] ? `variable, de ${val(m[2], m[3])} à ${val(m[4], m[5])}` : val(m[2], m[3])}${tend}` };
  }
  // État des pistes
  if (tok === 'SNOCLO' || tok === 'R/SNOCLO') return { cat: 'piste', texte: 'Aérodrome fermé à cause de la neige' };
  if ((m = tok.match(/^R(\d{2}[LCR]?)\/CLRD(\d{2}|\/\/)$/))) return { cat: 'piste', texte: `${maj(piste(m[1]))} : plus de contamination, ${freinage(m[2]) || `freinage ${m[2]}`}` };
  if ((m = tok.match(/^R(\d{2}[LCR]?)\/([\d/])([1259/])(\d{2}|\/\/)(\d{2}|\/\/)$/)) && epaisseur(m[4]) && freinage(m[5])) {
    return { cat: 'piste', texte: `État de ${m[1] === '88' ? 'toutes les pistes' : `la piste ${m[1]}`} : ${DEPOT[m[2]]}, ${ETENDUE[m[3]]}, ${epaisseur(m[4])}, ${freinage(m[5])}` };
  }
  // Temps
  if (tok === 'NSW') { e.temps = []; return { cat: 'temps', texte: 'Fin du temps significatif' }; }
  if (tok === '//' && ctx.genre === 'metar') return { cat: 'temps', texte: 'Temps présent non observable par la station automatique' };
  if (tok === 'RE//') return { cat: 'temps', texte: 'Temps récent non observable' };
  if (tok.startsWith('RE')) {
    const w = decoderTemps(tok.slice(2));
    if (w) { (e.recent ||= []).push(w); return { cat: 'temps', texte: `Temps récent, terminé au moment de l’observation : ${w.texte.charAt(0).toLowerCase()}${w.texte.slice(1).replace(', intensité modérée', '')}` }; }
  }
  const w = decoderTemps(tok);
  if (w) { (e.temps ||= []).push(w); return { cat: 'temps', texte: w.texte }; }
  // Nuages
  if ((m = tok.match(/^(FEW|SCT|BKN|OVC)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/))) {
    const ft = m[2] === '///' ? null : +m[2] * 100;
    const genre = m[3] === 'CB' || m[3] === 'TCU' ? m[3] : null;
    (e.nuages ||= []).push({ couv: m[1], ft, genre });
    const base = ft === null ? 'base non mesurée' : ft === 0 ? 'base à moins de 100 ft du sol' : `base à ${nombre(ft)} ft au-dessus de l’aérodrome`;
    const g = genre === 'CB' ? ', cumulonimbus (CB)' : genre === 'TCU' ? ', cumulus bourgeonnants (TCU)' : m[3] ? ', type de nuage non détecté par la station automatique' : '';
    return { cat: 'nuages', texte: `${COUV[m[1]]}, ${base}${g}` };
  }
  // « //////CB », « ///030 », et la forme courte « ///CB » des stations automatiques françaises
  if ((m = tok.match(/^\/{3}(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/) || (/^\/{3}(CB|TCU)$/.test(tok) && [tok, '///', tok.slice(3)]))) {
    const ft = m[1] === '///' ? null : +m[1] * 100;
    const genre = m[2] === 'CB' || m[2] === 'TCU' ? m[2] : null;
    (e.nuages ||= []).push({ couv: null, ft, genre });
    if (genre) return { cat: 'nuages', texte: `Présence de ${genre === 'CB' ? 'cumulonimbus (CB)' : 'cumulus bourgeonnants (TCU)'}, quantité ${ft === null ? 'et base non mesurées' : `non mesurée, base à ${nombre(ft)} ft`}` };
    return { cat: 'nuages', texte: ft === null ? 'Nuages non mesurés par la station automatique' : `Nuages à ${nombre(ft)} ft, quantité non mesurée` };
  }
  if ((m = tok.match(/^VV(\d{3}|\/\/\/)$/))) {
    const ft = m[1] === '///' ? null : +m[1] * 100;
    (e.nuages ||= []).push({ couv: 'VV', ft, genre: null });
    return { cat: 'nuages', texte: ft === null ? 'Ciel invisible, visibilité verticale non mesurée' : `Ciel invisible, visibilité verticale ${ft === 0 ? 'inférieure à 100' : nombre(ft)} ft` };
  }
  const CIEL = { NSC: 'Aucun nuage significatif (rien sous 5 000 ft, ni CB ni TCU)', NCD: 'Aucun nuage détecté par la station automatique', SKC: 'Ciel clair', CLR: 'Aucun nuage détecté sous 12 000 ft (station automatique, Amérique du Nord)' };
  if (Object.hasOwn(CIEL, tok)) { e.nuages = []; e.ciel = tok; return { cat: 'nuages', texte: CIEL[tok] }; }
  // Températures (METAR)
  if (ctx.genre === 'metar' && (m = tok.match(/^(M?\d{2}|\/\/|XX)\/(M?\d{2}|\/\/|XX)?$/))) {
    const lire = (s) => (!s || !/\d/.test(s) ? null : s[0] === 'M' ? -+s.slice(1) : +s);
    const dire = (s, abs) => (!s || !/\d/.test(s) ? abs : `${s[0] === 'M' ? '−' : ''}${+s.replace('M', '')} °C`);
    e.t = lire(m[1]); e.td = lire(m[2]);
    const douteux = e.t !== null && e.td !== null && e.td > e.t ? ' (valeur douteuse : point de rosée supérieur à la température)' : '';
    return { cat: 'temperature', texte: `Température ${dire(m[1], 'non mesurée')}, point de rosée ${dire(m[2], 'non mesuré')}${douteux}` };
  }
  // Pression
  if ((m = tok.match(/^Q(\d{4}|\/{4})$/))) {
    if (m[1] === '////') return { cat: 'pression', texte: 'QNH non mesuré' };
    e.qnh = +m[1];
    return { cat: 'pression', texte: `QNH ${+m[1]} hPa${+m[1] < 850 || +m[1] > 1090 ? ' (valeur douteuse)' : ''}` };
  }
  const pouces = (s) => `${s.slice(0, 2)},${s.slice(2)} pouces de mercure (environ ${Math.round((+s / 100) * 33.8639)} hPa)`;
  if ((m = tok.match(/^A(\d{4}|\/{4})$/)) && ctx.genre === 'metar') {
    if (m[1] === '////') return { cat: 'pression', texte: 'Calage altimétrique non mesuré' };
    e.qnh ??= Math.round((+m[1] / 100) * 33.8639);
    return { cat: 'pression', texte: `Calage altimétrique ${pouces(m[1])}` };
  }
  if ((m = tok.match(/^QNH(\d{4})INS$/))) return { cat: 'pression', texte: `QNH minimal prévu ${pouces(m[1])}` };
  // Cisaillement
  if ((m = tok.match(/^WS(\d{3})\/(\d{3})(\d{2,3})(KT|MPS)$/))) {
    e.cisaillement = true;
    return { cat: 'vent', texte: `Cisaillement de vent à ${nombre(+m[1] * 100)} ft au-dessus du sol : à cette hauteur, vent du ${m[2]}°, ${vitesse(m[3], m[4])} kt` };
  }
  // Givrage et turbulence des TAF militaires américains (6 type base épaisseur, 5 type base épaisseur)
  if (ctx.genre === 'taf' && (m = tok.match(/^(?:(6)(\d)|(5)([\dX]))(\d{3})(\d)$/))) {
    const nom = m[1] ? GIVRAGE_MIL[m[2]] : TURB_MIL[m[4]];
    return { cat: 'autre', texte: `${nom}, ${m[5] === '000' ? 'à partir du sol' : `base à ${nombre(+m[5] * 100)} ft`}${m[6] === '0' ? ', jusqu’au sommet des nuages' : `, sur ${nombre(+m[6] * 1000)} ft d’épaisseur`} (groupe des TAF militaires américains)` };
  }
  // Codes couleur militaires
  if (tok === 'BLACK') return { cat: 'autre', texte: 'Code couleur militaire : noir (piste inutilisable pour une autre raison que la météo)' };
  if ((m = tok.match(/^(BLACK)?(BLU|WHT|GRN|YLO[12]?|AMB|RED)\+?$/))) return { cat: 'autre', texte: `Code couleur militaire : ${COULEURS[m[2]]}${m[1] ? ' et noir (piste inutilisable pour une autre raison que la météo)' : ''}` };
  // Mer
  if ((m = tok.match(/^W(M?\d{2}|\/\/)\/(?:S([\d/])|H(\d{1,3}|\/{3}))$/))) {
    const t = m[1] === '//' ? 'non mesurée' : `${m[1][0] === 'M' ? '−' : ''}${+m[1].replace('M', '')} °C`;
    const mer = m[2] ? (m[2] === '/' ? 'état de la mer non signalé' : `état de la mer ${m[2]} (échelle de 0 à 9)`) : /\d/.test(m[3]) ? `hauteur significative des vagues ${nombre(+m[3] / 10)} m` : 'hauteur des vagues non mesurée';
    return { cat: 'autre', texte: `Température de la mer ${t}, ${mer}` };
  }
  return null;
}

/* ---------- Suite de groupes (corps de METAR, tendance, partie de TAF) ---------- */
function corps(mots, ctx) {
  const etat = {}, groupes = [];
  for (let i = 0; i < mots.length; i++) {
    const tok = mots[i];
    // « WS R27 », « WS RWY27 », « WS ALL RWY », « WS LDG RWY27 »
    if (tok === 'WS') {
      const m = mots.slice(i + 1, i + 3).join(' ').match(/^(?:(ALL) RWYS?\b|(LDG |TKOF )?(?:RWY|R)(\d{2}[LCR]?)(?= |$))/);
      if (m) {
        const n = m[1] || m[2] ? 2 : 1;
        etat.cisaillement = true;
        groupes.push({ brut: mots.slice(i, i + 1 + n).join(' '), cat: 'vent', texte: `Cisaillement de vent signalé, ${m[1] ? 'toutes les pistes' : `piste ${m[3]}`}` });
        i += n;
        continue;
      }
    }
    const g = groupe(tok, etat, ctx, mots[i + 1]);
    if (!g) { groupes.push({ brut: tok, cat: 'inconnu', texte: 'Groupe non reconnu : à lire dans le message brut' }); continue; }
    const n = g.mots || 1;
    groupes.push({ brut: mots.slice(i, i + n).join(' '), cat: g.cat, texte: g.texte });
    i += n - 1;
  }
  return { etat, groupes };
}

/* ---------- Remarques (après RMK) ---------- */
const REM = {
  AO1: 'Station automatique sans détecteur de type de précipitation', AO2: 'Station automatique avec détecteur de type de précipitation',
  $: 'Station signalant un besoin de maintenance', PRESFR: 'Pression en baisse rapide', PRESRR: 'Pression en hausse rapide',
  SLPNO: 'Pression au niveau de la mer non disponible', TSNO: 'Détection des orages indisponible', FZRANO: 'Détection de la pluie se congelant indisponible',
  PWINO: 'Détection du temps présent indisponible', RVRNO: 'Portée visuelle de piste indisponible', NOSIG: 'Pas de changement significatif prévu',
};
function remarques(mots) {
  const out = [];
  const sig = (s, v) => `${s === '1' ? '−' : ''}${nombre(+v / 10)} °C`;
  for (let i = 0; i < mots.length; i++) {
    const t = mots[i];
    let m, texte = Object.hasOwn(REM, t) ? REM[t] : null, n = 1;
    if (texte) { /* reconnu */ }
    else if ((m = t.match(/^SLP(\d{3})$/))) texte = `Pression au niveau de la mer ${nombre((+m[1] < 500 ? 1000 : 900) + +m[1] / 10)} hPa`;
    else if ((m = t.match(/^T([01])(\d{3})(?:([01])(\d{3}))?$/))) texte = `Température précise ${sig(m[1], m[2])}${m[4] ? `, point de rosée ${sig(m[3], m[4])}` : ''}`;
    else if ((m = t.match(/^P(\d{4})$/))) texte = `Précipitations de l’heure ${nombre(Math.round(+m[1] * 2.54) / 10)} mm`;
    else if ((m = t.match(/^QFE(\d{3,4})(?:\/(\d{3,4}))?$/))) texte = m[2] ? `QFE ${+m[1]} mm de mercure, soit ${+m[2]} hPa` : `QFE ${+m[1]} ${+m[1] < 800 ? 'mm de mercure' : 'hPa'}`;
    else if (t === 'PK' && mots[i + 1] === 'WND' && (m = (mots[i + 2] || '').match(/^(\d{3})(\d{2,3})\/(\d{2})?(\d{2})$/))) { texte = `Pointe de vent du ${m[1]}°, ${+m[2]} kt, à ${m[3] ? `${m[3]}h${m[4]} UTC` : `la minute ${m[4]}`}`; n = 3; }
    else if (t === 'WSHFT' && (m = (mots[i + 1] || '').match(/^(\d{2})?(\d{2})$/))) { texte = `Saute de vent à ${m[1] ? `${m[1]}h${m[2]} UTC` : `la minute ${m[2]}`}`; n = 2; }
    out.push({ brut: mots.slice(i, i + n).join(' '), cat: texte ? 'remarque' : 'remarque-brute', texte: texte || 'Remarque locale non décodée' });
    i += n - 1;
  }
  return out;
}

/* ---------- Message complet ---------- */
const nettoyer = (s) => String(s).toUpperCase().replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, ' ').replace(/\s*=+\s*$/, '').trim();

/** Décode un METAR, un SPECI ou un TAF. `maintenant` sert à retrouver le mois. */
export function decoder(texte, maintenant = Date.now()) {
  const brut = nettoyer(texte), mots = brut.split(' ').filter(Boolean);
  if (!mots.length) return { type: null, brut, erreur: 'Message vide', groupes: [], inconnus: [] };
  const estTaf = mots[0] === 'TAF' || (!['METAR', 'SPECI'].includes(mots[0]) && mots.slice(0, 5).some((m) => /^\d{4}\/\d{4}$/.test(m)));
  return estTaf ? decoderTaf(mots, brut, maintenant) : decoderMetar(mots, brut, maintenant);
}

function decoderMetar(mots, brut, maintenant) {
  const r = { type: 'METAR', brut, station: null, heure: null, auto: false, corrige: false, nil: false, groupes: [], tendances: [], remarques: [], etat: {}, inconnus: [] };
  const g = (b, cat, texte) => r.groupes.push({ brut: b, cat, texte });
  let i = 0;
  if (mots[i] === 'METAR' || mots[i] === 'SPECI') {
    r.type = mots[i];
    g(mots[i], 'entete', r.type === 'SPECI' ? 'SPECI : observation spéciale, émise à cause d’un changement important' : 'METAR : observation régulière');
    i++;
  }
  if (mots[i] === 'COR') { r.corrige = true; g('COR', 'entete', 'Message corrigé'); i++; }
  if (!/^[A-Z][A-Z0-9]{3}$/.test(mots[i] || '')) return { ...r, erreur: 'Indicatif d’aérodrome introuvable : est-ce bien un METAR ou un TAF ?' };
  r.station = mots[i]; g(mots[i], 'entete', `Aérodrome ${mots[i]}`); i++;
  if (mots[i] === 'NIL') { r.nil = true; g('NIL', 'entete', 'NIL : message manquant, aucune observation'); i++; }
  const m = (mots[i] || '').match(/^(\d{2})(\d{2})(\d{2})Z$/);
  if (m) {
    r.heure = datePassee(+m[1], +m[2], +m[3], maintenant);
    if (r.heure === null) { g(mots[i], 'inconnu', 'Date ou heure impossible'); r.avertissement = 'Heure d’observation impossible'; }
    else g(mots[i], 'entete', `Observation faite ${jourHeure(r.heure)}`);
    i++;
  } else if (!r.nil) r.avertissement = 'Heure d’observation absente ou illisible';
  for (; i < mots.length; i++) {
    if (mots[i] === 'AUTO') { r.auto = true; g('AUTO', 'entete', 'Observation entièrement automatique, sans observateur'); }
    else if (mots[i] === 'COR' || /^CC[A-Z]$/.test(mots[i])) { r.corrige = true; g(mots[i], 'entete', 'Message corrigé'); }
    else if (mots[i] === 'NIL') { r.nil = true; g('NIL', 'entete', 'NIL : message manquant, aucune observation'); }
    else break;
  }
  let reste = mots.slice(i);
  const k = reste.indexOf('RMK');
  if (k >= 0) { r.remarques = remarques(reste.slice(k + 1)); reste = reste.slice(0, k); }
  const debuts = reste.map((x, j) => (['NOSIG', 'BECMG', 'TEMPO'].includes(x) ? j : -1)).filter((j) => j >= 0);
  const c = corps(reste.slice(0, debuts[0] ?? reste.length), { genre: 'metar' });
  r.etat = c.etat;
  r.groupes.push(...c.groupes);
  debuts.forEach((d, q) => {
    const part = reste.slice(d, debuts[q + 1] ?? reste.length);
    if (part[0] === 'NOSIG') {
      r.tendances.push({ type: 'NOSIG', etat: {}, groupes: [{ brut: 'NOSIG', cat: 'tendance', texte: 'Tendance : pas de changement significatif dans les 2 heures' }, ...corps(part.slice(1), { genre: 'tendance' }).groupes] });
      return;
    }
    const gr = [{ brut: part[0], cat: 'tendance', texte: part[0] === 'BECMG' ? 'Tendance : évolution durable dans les 2 heures vers' : 'Tendance : par moments dans les 2 heures' }];
    let j = 1;
    for (; j < part.length; j++) {
      const h = part[j].match(/^(FM|TL|AT)(\d{2})(\d{2})Z?$/);
      if (!h || +h[2] > 24 || +h[3] > 59) break;
      gr.push({ brut: part[j], cat: 'tendance', texte: `${{ FM: 'À partir de', TL: 'Jusqu’à', AT: 'À' }[h[1]]} ${h[2]}h${h[3]} UTC` });
    }
    const cc = corps(part.slice(j), { genre: 'tendance' });
    r.tendances.push({ type: part[0], etat: cc.etat, groupes: [...gr, ...cc.groupes] });
  });
  return finir(r);
}

const TITRES = {
  FM: (s) => `Nouvelles conditions à partir du ${jourHeure(s.debut).slice(3)}`,
  BECMG: (s) => `Évolution durable, entre ${jourHeure(s.debut)} et ${jourHeure(s.fin)}`,
  TEMPO: (s) => `Par moments, entre ${jourHeure(s.debut)} et ${jourHeure(s.fin)} (épisodes de moins d’une heure, moins de la moitié du temps au total)`,
  PROB: (s) => `Probabilité ${s.proba} %, entre ${jourHeure(s.debut)} et ${jourHeure(s.fin)}`,
  PROBTEMPO: (s) => `Probabilité ${s.proba} % de conditions passagères, entre ${jourHeure(s.debut)} et ${jourHeure(s.fin)}`,
};

function decoderTaf(mots, brut, maintenant) {
  const r = { type: 'TAF', brut, station: null, heure: null, debut: null, fin: null, amende: false, corrige: false, annule: false, nil: false, groupes: [], sections: [], temperatures: [], remarques: [], inconnus: [] };
  const g = (b, cat, texte) => r.groupes.push({ brut: b, cat, texte });
  const drapeau = (x) => {
    if (x === 'AMD') { r.amende = true; g('AMD', 'entete', 'Prévision amendée : elle remplace la précédente'); }
    if (x === 'COR') { r.corrige = true; g('COR', 'entete', 'Prévision corrigée'); }
    if (x === 'NIL') { r.nil = true; g('NIL', 'entete', 'NIL : prévision manquante'); }
    if (x === 'CNL') { r.annule = true; g('CNL', 'entete', 'Prévision annulée : ne pas l’utiliser'); }
  };
  let i = 0;
  for (; ['TAF', 'AMD', 'COR'].includes(mots[i]); i++) {
    if (mots[i] === 'TAF') { if (!r.groupes.length) g('TAF', 'entete', 'TAF : prévision d’aérodrome'); } else drapeau(mots[i]);
  }
  if (!/^[A-Z][A-Z0-9]{3}$/.test(mots[i] || '')) return { ...r, erreur: 'Indicatif d’aérodrome introuvable dans le TAF' };
  r.station = mots[i]; g(mots[i], 'entete', `Aérodrome ${mots[i]}`); i++;
  let m = (mots[i] || '').match(/^(\d{2})(\d{2})(\d{2})Z?$/);
  if (m) {
    r.heure = datePassee(+m[1], +m[2], +m[3], maintenant);
    if (r.heure === null) g(mots[i], 'inconnu', 'Date ou heure d’émission impossible'); else g(mots[i], 'entete', `Prévision émise ${jourHeure(r.heure)}`);
    i++;
  }
  for (; ['AMD', 'COR', 'NIL'].includes(mots[i]); i++) drapeau(mots[i]);
  m = (mots[i] || '').match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);
  if (m) {
    const d = dateProche(+m[1], +m[2], 0, r.heure ?? maintenant), f = d === null ? null : premiereApres(+m[3], +m[4], 0, d);
    if (f === null || f - d > 48 * 3600e3) g(mots[i], 'inconnu', 'Période de validité impossible');
    else { r.debut = d; r.fin = f; g(mots[i], 'entete', `Valable du ${jourHeure(d).slice(3)} au ${jourHeure(f).slice(3)}`); }
    i++;
  }
  for (; ['CNL', 'NIL'].includes(mots[i]); i++) drapeau(mots[i]);
  if (!r.nil && !r.annule && r.debut === null) r.avertissement = 'Période de validité absente ou illisible : ce TAF ne peut pas suivre le curseur';
  let reste = mots.slice(i);
  const k = reste.indexOf('RMK');
  if (k >= 0) { r.remarques = remarques(reste.slice(k + 1)); reste = reste.slice(0, k); }

  // « LAST NO AMDS AFT 2212 NEXT 2306 » : mention de service en fin de TAF militaire
  const l = reste.indexOf('LAST');
  if (l >= 0) {
    const fin = reste.slice(l).join(' ');
    const connu = /^LAST( NO AMDS( AFT \d{4,6}Z?)?)?( NEXT \d{4,6}Z?)?$/.test(fin);
    r.remarques.push({ brut: fin, cat: connu ? 'remarque' : 'remarque-brute', texte: connu ? 'Dernière prévision de la période' : 'Remarque locale non décodée' });
    reste = reste.slice(0, l);
  }

  // Découpage : conditions initiales, puis FM, BECMG, TEMPO, PROB
  const milieu = r.debut === null ? r.heure ?? maintenant : (r.debut + r.fin) / 2;
  const parts = [];
  let cur = { type: 'BASE', debut: r.debut, fin: r.fin, entete: [], mots: [] };
  for (let j = 0; j < reste.length; j++) {
    const t = reste[j];
    let s = null;
    if ((m = t.match(/^FM(\d{2})(\d{2})(\d{2})Z?$/))) s = { type: 'FM', debut: dateProche(+m[1], +m[2], +m[3], milieu), fin: null, entete: [t] };
    else if (t === 'BECMG' || t === 'TEMPO') s = { type: t, entete: [t] };
    else if ((m = t.match(/^PROB(\d{2})$/))) {
      s = { type: 'PROB', proba: +m[1], entete: [t] };
      if (reste[j + 1] === 'TEMPO') { s.type = 'PROBTEMPO'; s.entete.push('TEMPO'); j++; }
    }
    if (!s) { cur.mots.push(t); continue; }
    if (s.type !== 'FM') {
      const p = (reste[j + 1] || '').match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);
      if (p) {
        s.entete.push(p[0]);
        s.debut = dateProche(+p[1], +p[2], 0, milieu);
        s.fin = s.debut === null ? null : premiereApres(+p[3], +p[4], 0, s.debut);
        j++;
      }
    }
    const lisible = s.debut != null && (s.type === 'FM' || s.fin != null);
    const horsTaf = lisible && r.debut !== null && (s.debut < r.debut || (s.fin ?? s.debut) > r.fin);
    s.invalide = !lisible || horsTaf;
    parts.push(cur);
    cur = { ...s, mots: [] };
  }
  parts.push(cur);
  r.sections = parts.map((s) => {
    const garde = [], temp = [];
    for (const t of s.mots) {
      const x = t.match(/^(TX|TN|T)(M?\d{2})\/(\d{2})(\d{2})Z$/);
      if (!x) { garde.push(t); continue; }
      const quand = dateProche(+x[3], +x[4], 0, milieu), neg = x[2][0] === 'M', v = +x[2].replace('M', '');
      const gr = { brut: t, cat: 'temperature', texte: `Température ${{ TX: 'maximale prévue', TN: 'minimale prévue', T: 'prévue' }[x[1]]} ${neg ? '−' : ''}${v} °C${quand === null ? '' : ` ${jourHeure(quand)}`}` };
      r.temperatures.push({ genre: x[1], valeur: neg ? -v : v, heure: quand });
      temp.push(gr);
    }
    const c = corps(garde, { genre: 'taf' });
    const titre = s.type === 'BASE' ? 'Conditions initiales' : s.invalide ? 'Période absente, illisible ou hors de la validité du TAF : à lire dans le message brut' : TITRES[s.type](s);
    const entete = s.entete.length ? [{ brut: s.entete.join(' '), cat: s.invalide ? 'inconnu' : 'tendance', texte: titre }] : [];
    return { type: s.type, proba: s.proba, debut: s.debut ?? null, fin: s.fin ?? null, invalide: !!s.invalide, titre, etat: c.etat, groupes: [...entete, ...c.groupes, ...temp] };
  });
  return finir(r);
}

function finir(r) {
  const tous = [...r.groupes, ...(r.tendances || []).flatMap((t) => t.groupes), ...(r.sections || []).flatMap((s) => s.groupes)];
  r.inconnus = tous.filter((x) => x.cat === 'inconnu').map((x) => x.brut);
  return r;
}

/** Découpe un texte collé en messages séparés (« = », ligne vide, ou début de message en début de ligne). */
export function separer(texte) {
  const out = [];
  for (const bloc of String(texte).split(/=|\n\s*\n/)) {
    let cur = [];
    for (const ligne of bloc.split(/\r?\n/)) {
      const l = ligne.trim();
      if (!l) continue;
      const debut = /^(METAR|SPECI|TAF)\b/i.test(l) || /^(COR )?[A-Z][A-Z0-9]{3} \d{6}Z\b/i.test(l);
      if (debut && cur.length && !/^(METAR|SPECI|TAF)( (AMD|COR))?$/i.test(cur.join(' '))) { out.push(cur.join(' ')); cur = []; }
      cur.push(l);
    }
    if (cur.length) out.push(cur.join(' '));
  }
  return out;
}

/* ---------- Le TAF à une heure donnée ---------- */
// Une évolution ne remplace que ce qu'elle mentionne ; CAVOK remplace visibilité, temps et nuages.
export function fusionner(avant, apres) {
  const e = { ...avant };
  if (apres.vent !== undefined) e.vent = apres.vent;
  if (apres.cisaillement) e.cisaillement = true;
  if (apres.cavok) return { ...e, cavok: true, vis: apres.vis, visDir: [], temps: [], nuages: [], ciel: 'CAVOK' };
  if (apres.vis) { e.vis = apres.vis; e.visDir = apres.visDir || []; }
  if (apres.temps) e.temps = apres.temps;
  if (apres.nuages) { e.nuages = apres.nuages; e.ciel = apres.ciel; }
  if (e.cavok && (apres.vis || apres.nuages || apres.temps?.length)) { e.cavok = false; if (e.ciel === 'CAVOK') e.ciel = 'NSC'; }
  return e;
}

/**
 * Conditions prévues à l'instant t (null hors validité).
 *  - dominant : conditions initiales, FM et BECMG terminés ;
 *  - transitions : BECMG en cours, avec les conditions d'arrivée ;
 *  - temporaires : TEMPO et PROB actifs, jamais mélangés au dominant ;
 *  - incertain : une partie utile du message n'a pas été comprise.
 */
export function tafA(taf, t) {
  if (!taf || taf.type !== 'TAF' || taf.nil || taf.annule || taf.erreur || taf.debut === null || t < taf.debut || t >= taf.fin) return null;
  let dominant = {}, incertain = false;
  const transitions = [], actifs = [];
  for (const s of taf.sections) {
    if (s.invalide) { incertain = true; continue; }
    const obscur = s.groupes.some((g) => g.cat === 'inconnu');
    if (s.type === 'BASE') { dominant = s.etat; incertain ||= obscur; continue; }
    if (t < s.debut) continue;
    if (s.type === 'FM') { dominant = s.etat; transitions.length = 0; incertain = obscur; continue; }
    if (s.type === 'BECMG') {
      incertain ||= obscur;
      if (t >= s.fin) dominant = fusionner(dominant, s.etat); else transitions.push(s);
    } else if (t < s.fin) { incertain ||= obscur; actifs.push(s); }
  }
  const avec = (s) => ({ section: s, etat: fusionner(dominant, s.etat) });
  return { dominant, incertain, transitions: transitions.map(avec), temporaires: actifs.map(avec) };
}

/* ---------- Catégorie de conditions (seuils propres à l'appli) ---------- */
export const NIVEAUX = [
  { nom: 'Bon', vis: 8000, plafond: 3000, seuil: 'visibilité d’au moins 8 km et plafond d’au moins 3 000 ft' },
  { nom: 'Moyen', vis: 5000, plafond: 1500, seuil: 'visibilité de 5 à 8 km, ou plafond de 1 500 à 3 000 ft' },
  { nom: 'Dégradé', vis: 1500, plafond: 500, seuil: 'visibilité de 1,5 à 5 km, ou plafond de 500 à 1 500 ft' },
  { nom: 'Très dégradé', vis: 0, plafond: 0, seuil: 'visibilité sous 1,5 km, ou plafond sous 500 ft' },
];
/** Plafond en ft sol : Infinity s'il n'y en a pas, null s'il n'est pas connu. */
export function plafond(e) {
  if (!e?.nuages) return null;
  const couches = e.nuages.filter((n) => ['BKN', 'OVC', 'VV'].includes(n.couv));
  const connus = couches.map((n) => (n.ft === null && n.couv === 'VV' ? 0 : n.ft)).filter((x) => x !== null);
  if (connus.length) return Math.min(...connus);
  return couches.length || e.nuages.some((n) => !n.couv) ? null : Infinity;
}
const niveauDe = (v, cle) => NIVEAUX.findIndex((n) => v >= n[cle]);
/** Niveau 0 (bon) à 3 (très dégradé), null si rien n'est mesuré. `partiel` : visibilité ou plafond inconnu. */
export function categorie(e) {
  if (!e) return { niveau: null, partiel: true, plafond: null, vis: null };
  const pf = plafond(e);
  const vis = e.vis ? Math.min(e.vis.max ? e.vis.m - 1 : e.vis.m, ...(e.visDir || []).map((d) => d.m)) : null;
  const l = [];
  if (vis !== null) l.push(niveauDe(vis, 'vis'));
  if (pf !== null) l.push(niveauDe(pf, 'plafond'));
  return { niveau: l.length ? Math.max(...l) : null, partiel: l.length < 2, plafond: pf, vis };
}
/** Dangers signalés à part, sans influence sur la couleur. */
export function dangers(e) {
  if (!e) return [];
  const w = e.temps || [], n = e.nuages || [], out = [];
  const a = (...c) => w.some((x) => x.phen.some((p) => c.includes(p)));
  if (w.some((x) => x.desc.includes('TS'))) out.push('orage');
  if (n.some((x) => x.genre === 'CB')) out.push('CB');
  if (n.some((x) => x.genre === 'TCU')) out.push('TCU');
  if (w.some((x) => x.desc.includes('FZ'))) out.push('verglas ou brouillard givrant');
  if (a('GR', 'GS')) out.push('grêle ou grésil');
  if (a('SN', 'SG')) out.push('neige');
  if (a('FC', 'SQ')) out.push('grains ou trombe');
  if (e.cisaillement) out.push('cisaillement');
  if (e.vent && Math.max(e.vent.kt, e.vent.rafale || 0) >= 25) out.push('vent de 25 kt ou plus');
  return out;
}
export const texteVent = (v) => (!v ? 'non donné' : v.calme ? 'calme' : `${v.dir === 'VRB' ? 'variable' : v.dir === null ? 'direction inconnue' : `${String(v.dir).padStart(3, '0')}°`} ${v.kt} kt${v.rafale ? `, rafales ${v.rafale} kt` : ''}`);
/** Résumé d'un état : liste de [titre, valeur]. */
export function resume(e) {
  if (!e) return [];
  const c = categorie(e);
  const vis = c.vis === null ? 'non donnée' : c.vis >= 10000 ? '10 km ou plus' : `${e.vis.min ? 'plus de ' : ''}${metres(c.vis)}`;
  const out = [['Vent', texteVent(e.vent)], ['Visibilité', vis], ['Plafond', c.plafond === null ? 'inconnu' : c.plafond === Infinity ? 'aucun' : `${nombre(c.plafond)} ft sol`]];
  if (e.temps?.length) out.push(['Temps', e.temps.map((w) => w.texte).join(' ; ')]);
  return out;
}

/* ---------- SIGMET ---------- */
const SIG = [
  [/\bSEV TURB\b/, 'Turbulence forte'], [/\bSEV ICE \(FZRA\)/, 'Givrage fort par pluie se congelant'], [/\bSEV ICE\b/, 'Givrage fort'], [/\bSEV MTW\b/, 'Ondes orographiques fortes'],
  [/\bTSGR\b/, 'Orages avec grêle'], [/\bTS\b/, 'Orages'], [/\bVA (CLD|ERUPTION)\b/, 'Cendres volcaniques'],
  [/\bTC\b/, 'Cyclone tropical'], [/\bHVY DS\b/, 'Forte tempête de poussière'], [/\bHVY SS\b/, 'Forte tempête de sable'], [/\bRDOACT CLD\b/, 'Nuage radioactif'],
];
export function decoderSigmet(brut, maintenant = Date.now()) {
  const s = String(brut).replace(/\s+/g, ' ').trim();
  const r = { brut: s, phenomene: null, debut: null, fin: null, annulation: /\bCNL SIGMET\b/.test(s), details: [] };
  for (const [re, nom] of SIG) if (re.test(s)) { r.phenomene = nom; break; }
  let m = s.match(/\bVALID (\d{2})(\d{2})(\d{2})\/(\d{2})(\d{2})(\d{2})/);
  if (m) { r.debut = dateProche(+m[1], +m[2], +m[3], maintenant); r.fin = r.debut === null ? null : premiereApres(+m[4], +m[5], +m[6], r.debut); }
  if ((m = s.match(/\bSIGMET ([A-Z]{0,2}\d+)\b/))) r.numero = m[1];
  const qual = { OBSC: 'cachés par la brume ou la fumée', EMBD: 'noyés dans la masse nuageuse', FRQ: 'fréquents', SQL: 'en ligne de grains', ISOL: 'isolés', OCNL: 'occasionnels' };
  if ((m = s.match(/\b(OBSC|EMBD|FRQ|SQL|ISOL|OCNL) TS/))) r.details.push(`Orages ${qual[m[1]]}`);
  if (/\bOBS AND FCST\b/.test(s)) r.details.push('Phénomène observé et prévu');
  else if (/\bOBS\b/.test(s)) r.details.push('Phénomène observé');
  else if (/\bFCST\b/.test(s)) r.details.push('Phénomène prévu');
  if ((m = s.match(/\b(SFC|FL\d{3}|\d{3,5}FT)\/(?:FL)?(\d{3})\b/))) r.details.push(`${m[1] === 'SFC' ? 'De la surface' : `Du ${m[1]}`} au FL${m[2]}`);
  else if ((m = s.match(/\bTOPS? (ABV )?(FL\d{3})/))) r.details.push(`Sommets ${m[1] ? 'au-dessus du' : 'au'} ${m[2]}`);
  else if ((m = s.match(/\bABV (FL\d{3})/))) r.details.push(`Au-dessus du ${m[1]}`);
  const vers = (c) => { const x = c.split('').map((l) => ({ N: 'nord', S: 'sud', E: 'est', W: 'ouest' }[l])).join('-'); return /^[eo]/.test(x) ? `l’${x}` : `le ${x}`; };
  if (/\bSTNR\b/.test(s)) r.details.push('Stationnaire');
  else if ((m = s.match(/\bMOV ([NSEW]{1,3}) (\d{1,3})(KT|KMH)/))) r.details.push(`Se déplace vers ${vers(m[1])} à ${+m[2]} ${m[3] === 'KT' ? 'kt' : 'km/h'}`);
  if ((m = s.match(/\b(NC|INTSF|WKN)\b/))) r.details.push({ NC: 'Intensité sans changement', INTSF: 'Phénomène en renforcement', WKN: 'Phénomène en affaiblissement' }[m[1]]);
  return r;
}
