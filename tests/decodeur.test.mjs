import test from 'node:test';
import assert from 'node:assert/strict';
import { decoder, separer, tafA, categorie, plafond, dangers, dateProche, datePassee, decoderSigmet, fusionner } from '../site/js/decodeur.js';

const REF = Date.UTC(2026, 11, 22, 19, 40);
const H = (j, h, mi = 0, mois = 11, a = 2026) => Date.UTC(a, mois, j, h, mi);
const tous = (r) => [...r.groupes, ...(r.sections || []).flatMap((s) => s.groupes), ...(r.tendances || []).flatMap((t) => t.groupes)];
const texte = (r, brut) => tous(r).find((g) => g.brut === brut)?.texte;
const D = (s, ref = REF) => decoder(s, ref);
const corps = (c) => D(`METAR LFPG 221930Z 24015KT 9999 ${c} 08/07 Q0998`);

/* ---------- METAR ---------- */
test('METAR français courant', () => {
  const r = D('METAR LFPG 221930Z 24015G28KT 200V280 4000 -RADZ BR FEW008 BKN014 OVC025TCU 08/07 Q0998 TEMPO 2000 RA BKN008=');
  assert.deepEqual(r.inconnus, []);
  assert.equal(r.station, 'LFPG');
  assert.equal(r.heure, H(22, 19, 30));
  assert.deepEqual(r.etat.vent, { dir: 240, kt: 15, rafale: 28, variation: [200, 280] });
  assert.equal(r.etat.vis.m, 4000);
  assert.equal(plafond(r.etat), 1400);
  assert.equal(r.etat.qnh, 998);
  assert.equal(r.tendances[0].type, 'TEMPO');
  assert.equal(r.tendances[0].etat.vis.m, 2000);
  assert.deepEqual(dangers(r.etat), ['TCU', 'vent de 25 kt ou plus']);
});
test('chaque mot du message se retrouve dans un groupe, dans l’ordre', () => {
  for (const s of [
    'METAR COR LFBO 221930Z AUTO 27009KT 230V290 9999 FEW047 06/02 Q1021 NOSIG',
    'SPECI KJFK 221951Z 18012G22KT 1 1/2SM R04R/3000VP6000FT +TSRA BKN008 OVC020CB 21/20 A2978 RMK AO2 SLP085 XYZ',
    'METAR LFXX 221930Z 99999KT ABC 9999',
    'TAF AMD LFPG 221700Z 2218/2324 24012KT 9999 SCT030 PROB30 TEMPO 2304/2308 1500 +SHRA BKN006CB FM231200 33010KT CAVOK',
  ]) assert.equal(tous(D(s)).map((g) => g.brut).join(' '), s.split(' RMK')[0]);
});
test('CAVOK, températures négatives, vent calme', () => {
  const r = D('METAR LFLB 221930Z AUTO 00000KT CAVOK M05/M12 Q1031 NOSIG');
  assert.equal(r.etat.vent.calme, true);
  assert.deepEqual([r.etat.t, r.etat.td], [-5, -12]);
  assert.deepEqual([categorie(r.etat).niveau, categorie(r.etat).partiel], [0, false]);
  assert.equal(texte(r, 'M05/M12'), 'Température −5 °C, point de rosée −12 °C');
  assert.equal(texte(D('METAR LFLB 221930Z 00000KT CAVOK M00/M01 Q1031'), 'M00/M01'), 'Température −0 °C, point de rosée −1 °C');
});
test('RVR : variations, bornes, tendance, pieds', () => {
  const r = D('METAR LFPO 221930Z 02003KT 0250 R24/0350V0600U R06/P2000N R07/M0050 R25///// FZFG VV001 M01/M01 Q1022');
  assert.deepEqual(r.inconnus, []);
  assert.equal(texte(r, 'R24/0350V0600U'), 'Portée visuelle piste 24 : variable, de 350 m à 600 m, en hausse');
  assert.match(texte(r, 'R06/P2000N'), /plus de 2\s000 m, sans changement net/);
  assert.match(texte(r, 'R07/M0050'), /moins de 50 m/);
  assert.match(texte(r, 'R25/////'), /non mesurée/);
  assert.equal(texte(r, 'FZFG'), 'Brouillard givrant');
  assert.equal(categorie(r.etat).niveau, 3);
  assert.match(texte(D('METAR KDEN 221953Z 35010KT 1/4SM R35L/1200V2400FT/D FG VV002 M02/M02 A3012'), 'R35L/1200V2400FT/D'), /370 m à 730 m, en baisse/);
});
test('visibilités américaines : fractions', () => {
  const us = (v) => D(`METAR KJFK 221951Z 18012KT ${v} CLR 21/10 A2978`);
  assert.match(texte(us('1 1/2SM'), '1 1/2SM'), /^Visibilité 1 ⟨1\|2⟩ mille terrestre \(environ 2\s410 m\)$/);
  assert.match(texte(us('M1/4SM'), 'M1/4SM'), /inférieure à ⟨1\|4⟩ mille/);
  assert.match(texte(us('10SM'), '10SM'), /10 milles terrestres \(environ 16,1 km\)/);
  assert.equal(us('2 1/4SM').etat.vis.m, 3621);
  assert.deepEqual(us('1/0SM').inconnus, ['1/0SM']);
});
test('temps présent : combinaisons', () => {
  const t = (c) => texte(corps(`${c} SCT030`), c);
  assert.equal(t('+TSRAGR'), 'Orage avec pluie et grêle, intensité forte');
  assert.equal(t('VCSH'), 'Averses au voisinage (pas sur l’aérodrome)');
  assert.equal(t('VCTS'), 'Orage au voisinage (pas sur l’aérodrome)');
  assert.equal(t('MIFG'), 'Mince couche de brouillard');
  assert.equal(t('BLSN'), 'Chasse élevée de neige, intensité modérée');
  assert.equal(t('-FZRA'), 'Pluie se congelant, intensité faible');
  assert.equal(t('+FC'), 'Tornade ou trombe marine');
  assert.match(t('RETSRA'), /^Temps récent.*orage avec pluie$/);
  assert.match(t('//'), /non observable/);
  assert.deepEqual(corps('+TS').inconnus, ['+TS']);
});
test('stations automatiques : valeurs manquantes', () => {
  const r = D('METAR LFQA 221930Z AUTO /////KT //// // ////// ///// Q////');
  assert.deepEqual(r.inconnus, []);
  assert.equal(r.etat.vent, null);
  assert.equal(categorie(r.etat).niveau, null);
  const b = corps('BKN035/// OVC040/// ///CB');
  assert.deepEqual(b.inconnus, []);
  assert.deepEqual(dangers(b.etat), ['CB']);
  assert.equal(plafond(b.etat), 3500);
  const c = categorie(corps('//////').etat);
  assert.deepEqual([c.plafond, c.partiel], [null, true]);
});
test('plafond inconnu ou absent', () => {
  const pf = (n) => plafond(corps(n).etat);
  assert.equal(pf('NSC'), Infinity); assert.equal(pf('NCD'), Infinity); assert.equal(pf('SCT010'), Infinity);
  assert.equal(pf('BKN///'), null); assert.equal(pf('VV///'), 0); assert.equal(pf('OVC000'), 0); assert.equal(pf(''), null);
});
test('vent en m/s, variable, au-delà de 99 kt, impossible', () => {
  const v = (x) => D(`METAR UUEE 221930Z ${x} 9999 NSC 01/M01 Q1002`);
  assert.equal(v('24010G15MPS').etat.vent.kt, 19);
  assert.equal(v('VRB02KT').etat.vent.dir, 'VRB');
  assert.match(texte(v('240P99KT'), '240P99KT'), /plus de 99 kt/);
  assert.deepEqual(v('37010KT').inconnus, ['37010KT']);
});
test('visibilité directionnelle : la plus faible compte', () => {
  const r = D('METAR LFMN 221930Z 24005KT 6000 1200NE BCFG SCT040 08/07 Q1010');
  assert.equal(categorie(r.etat).vis, 1200);
  assert.match(texte(r, '1200NE'), /vers le nord-est/);
});
test('état de piste, SNOCLO, cisaillement, mer, code couleur', () => {
  const r = D('METAR ENGM 221930Z 02003KT 9999 -SN BKN012 M03/M04 Q1002 WS R01L W07/S4 R01L/590335 R88/CLRD70 SNOCLO BLACKRED');
  assert.deepEqual(r.inconnus, []);
  assert.match(texte(r, 'R01L/590335'), /neige mouillée, 51 à 100 % de la piste, épaisseur 3 mm, coefficient de frottement 0,35/);
  assert.match(texte(r, 'WS R01L'), /piste 01L/);
  assert.match(texte(r, 'BLACKRED'), /rouge et noir/);
  assert.match(texte(D('METAR LFMN 221930Z 24005KT CAVOK 08/07 Q1010 WS ALL RWY'), 'WS ALL RWY'), /toutes les pistes/);
});
test('groupe inconnu : signalé, jamais ignoré, le reste est décodé', () => {
  const r = D('METAR LFPG 221930Z 24015KT 9999 SCO001 08/07 Q0998 ABC123');
  assert.deepEqual(r.inconnus, ['SCO001', 'ABC123']);
  assert.equal(r.etat.qnh, 998);
});
test('NIL, COR, minuscules, espaces, message vide ou hors sujet', () => {
  assert.equal(D('METAR LFPG 221930Z NIL=').nil, true);
  assert.equal(D('METAR LFPG NIL').nil, true);
  assert.equal(D('metar  cor lfpg 221930z\n 24015kt cavok 08/07 q0998 =').corrige, true);
  assert.ok(D('').erreur); assert.ok(D('bonjour tout le monde').erreur);
  assert.ok(D('METAR LFPG 24015KT CAVOK').avertissement);
  assert.ok(D('METAR LFPG 322575Z 24015KT CAVOK').inconnus.includes('322575Z'));
});
test('remarques nord-américaines', () => {
  const r = D('METAR KJFK 221951Z 18012KT 10SM CLR 21/10 A2978 RMK AO2 PK WND 20035/1932 SLP085 T02111006 $ LTG DSNT');
  assert.deepEqual(r.inconnus, []);
  assert.match(r.remarques[1].texte, /200°, 35 kt, à 19h32/);
  assert.match(r.remarques[2].texte, /1\s008,5 hPa/);
  assert.match(r.remarques[3].texte, /21,1 °C, point de rosée −0,6 °C/);
  assert.equal(r.remarques.filter((x) => x.cat === 'remarque-brute').length, 2);
});

/* ---------- Dates ---------- */
test('changements de mois et d’année', () => {
  assert.equal(datePassee(31, 23, 30, H(1, 0, 10, 0, 2027)), H(31, 23, 30));
  assert.equal(datePassee(28, 23, 0, Date.UTC(2027, 2, 1, 1)), Date.UTC(2027, 1, 28, 23));
  assert.equal(datePassee(1, 0, 30, H(31, 23, 50)), H(1, 0, 30, 0, 2027)); // horloge un peu en retard
  assert.equal(datePassee(25, 12, 0, H(2, 12, 0)), Date.UTC(2026, 10, 25, 12)); // vieux message : jamais dans le futur
  assert.equal(dateProche(31, 6, 0, Date.UTC(2026, 3, 2, 12)), Date.UTC(2026, 2, 31, 6));
  assert.equal(dateProche(30, 24, 0, Date.UTC(2026, 5, 30, 12)), Date.UTC(2026, 6, 1));
  assert.equal(dateProche(12, 25, 0, REF), null);
});

/* ---------- TAF ---------- */
const TAF = `TAF LFPG 221700Z 2218/2324 24012KT 9999 SCT030 TX11/2314Z TNM01/2306Z
  TEMPO 2220/2302 4000 RA BKN012
  BECMG 2302/2304 30018G30KT
  PROB30 TEMPO 2304/2308 1500 +SHRA BKN006CB
  FM231200 33010KT CAVOK
  BECMG 2318/2320 BKN020`;
test('TAF : lecture complète et brut sur plusieurs lignes', () => {
  const r = D(TAF);
  assert.deepEqual(r.inconnus, []);
  assert.deepEqual([r.debut, r.fin], [H(22, 18), H(24, 0)]);
  assert.deepEqual(r.sections.map((s) => s.type), ['BASE', 'TEMPO', 'BECMG', 'PROBTEMPO', 'FM', 'BECMG']);
  assert.deepEqual(r.temperatures.map((t) => [t.genre, t.valeur, t.heure]), [['TX', 11, H(23, 14)], ['TN', -1, H(23, 6)]]);
});
test('TAF : dominant et temporaires séparés, bornes exactes', () => {
  const r = D(TAF), a = (j, h, m) => tafA(r, H(j, h, m));
  assert.equal(a(22, 17, 59), null);
  assert.equal(a(24, 0), null);
  assert.equal(a(22, 19).temporaires.length, 0);
  const s = a(22, 21);
  assert.equal(categorie(s.dominant).niveau, 0);
  assert.equal(s.temporaires.length, 1);
  assert.equal(categorie(s.temporaires[0].etat).niveau, 2);
  assert.equal(s.temporaires[0].etat.vent.kt, 12); // hérité du dominant
  assert.equal(a(23, 2).temporaires.length, 0); // fin exclue
  assert.equal(a(23, 3).transitions.length, 1);
  assert.equal(a(23, 3).dominant.vent.kt, 12);
  assert.equal(a(23, 3).transitions[0].etat.vent.kt, 18);
  assert.equal(a(23, 4).dominant.vent.kt, 18);
  assert.equal(a(23, 4).dominant.vis.m, 10000); // ce BECMG ne change que le vent
  assert.equal(a(23, 5).temporaires[0].section.proba, 30);
  assert.equal(a(23, 12).dominant.cavok, true); // FM remplace tout
  assert.equal(a(23, 12).dominant.vent.rafale, null);
  const f = a(23, 21).dominant;
  assert.deepEqual([f.cavok, plafond(f), f.vis.m], [false, 2000, 10000]);
});
test('TAF à cheval sur le mois et l’année', () => {
  const r = decoder('TAF LFBO 311700Z 3118/0124 31008KT CAVOK BECMG 3123/0101 0800 FG VV002 TEMPO 0106/0110 BKN003 FM011200 27005KT 9999 SCT020', H(31, 18));
  const j = (h, m = 0) => H(1, h, m, 0, 2027);
  assert.deepEqual([r.debut, r.fin], [H(31, 18), H(2, 0, 0, 0, 2027)]);
  assert.deepEqual([r.sections[1].debut, r.sections[1].fin], [H(31, 23), j(1)]);
  assert.equal(tafA(r, j(0, 30)).transitions.length, 1);
  assert.equal(categorie(tafA(r, j(2)).dominant).niveau, 3);
  assert.equal(categorie(tafA(r, j(13)).dominant).niveau, 0);
  assert.equal(decoder(r.brut, j(10)).debut, H(31, 18)); // relu en janvier : mêmes dates
});
test('fin de période à 24 h, un 28 février', () => {
  const r = decoder('TAF LFLL 281100Z 2812/2824 18005KT 9999 NSC BECMG 2822/2824 3000 BR', Date.UTC(2027, 1, 28, 12));
  assert.deepEqual([r.fin, r.sections[1].fin], [Date.UTC(2027, 2, 1), Date.UTC(2027, 2, 1)]);
});
test('PROB sur une ligne, TEMPO sur la suivante (format de la source)', () => {
  const r = D('TAF LFBO 221700Z 2218/2324 31008KT CAVOK \n  PROB40 \n  TEMPO 2302/2307 4000 BR \n  BECMG 2317/2319 VRB03KT BKN030');
  assert.deepEqual(r.sections.map((s) => [s.type, s.proba]), [['BASE', undefined], ['PROBTEMPO', 40], ['BECMG', undefined]]);
  assert.equal(tafA(r, H(23, 5)).temporaires[0].etat.cavok, false);
});
test('TAF AMD, COR, NIL, CNL', () => {
  assert.equal(D('TAF AMD LFPG 221500Z 2215/2318 24010KT CAVOK').amende, true);
  assert.equal(D('TAF COR LFPG 221500Z 2215/2318 24010KT CAVOK').corrige, true);
  assert.equal(D('TAF LFPG 221500Z NIL').nil, true);
  const c = D('TAF AMD LFPG 221500Z 2215/2318 CNL');
  assert.equal(c.annule, true); assert.equal(tafA(c, H(22, 20)), null);
});
test('NSW et fin des nuages', () => {
  const e = fusionner(D('METAR LFPG 221930Z 24015KT 3000 RA BKN010 08/07 Q0998').etat, D('TAF LFPG 221500Z 2215/2318 9999 NSW NSC').sections[0].etat);
  assert.deepEqual([e.temps.length, plafond(e), e.vent.kt], [0, Infinity, 15]);
});
test('période illisible, hors validité ou groupe inconnu : prévision marquée incertaine', () => {
  const a = D('TAF LFPG 221500Z 2215/2318 24010KT 9999 SCT030 TEMPO 3000 RA');
  assert.equal(a.sections[1].invalide, true); assert.equal(tafA(a, H(22, 20)).incertain, true);
  assert.equal(D('TAF LFPG 221500Z 2215/2318 24010KT 9999 SCT030 BECMG 2512/2514 3000 BR').sections[1].invalide, true);
  const c = D('TAF LIPL 221700Z 2218/2303 26003KT 2000 BR SCT004 BECMG 2218/2221 0800 FG SCO001');
  assert.deepEqual(c.inconnus, ['SCO001']); assert.equal(tafA(c, H(22, 22)).incertain, true);
  assert.equal(tafA(D('TAF LFPG 221500Z 24010KT 9999 SCT030'), H(22, 20)), null);
  const d = D('TAF LFPG 221500Z 2215/2318 24010KT 9999 XYZ FM230000 24010KT CAVOK'); // un FM compris lève le doute
  assert.deepEqual([tafA(d, H(22, 20)).incertain, tafA(d, H(23, 1)).incertain], [true, false]);
});
test('TAF militaire américain : QNH, givrage, turbulence, mention LAST', () => {
  const r = D('TAF COR ETAD 221245Z 2213/2319 VRB06KT 9999 BKN025 620408 540009 QNH2969INS TX06/2214Z TN04/2305Z LAST NO AMDS AFT 2213 NEXT 2221');
  assert.deepEqual(r.inconnus, []);
  assert.match(texte(r, '620408'), /Givrage faible dans les nuages, base à 4\s000 ft, sur 8\s000 ft/);
  assert.match(texte(r, '540009'), /modérée occasionnelle dans les nuages, à partir du sol, sur 9\s000 ft/);
});
test('TAF nord-américain', () => {
  const r = D('TAF KJFK 221730Z 2218/2324 18012G20KT P6SM SCT040 WS020/22045KT FM230200 21008KT 1 1/2SM -RA OVC008');
  assert.deepEqual(r.inconnus, []);
  assert.equal(tafA(r, H(22, 20)).dominant.cisaillement, true);
  assert.equal(categorie(tafA(r, H(23, 3)).dominant).niveau, 2);
});

/* ---------- Texte collé, SIGMET ---------- */
test('texte collé avec plusieurs messages', () => {
  const l = separer(`METAR LFPG 221930Z 24015KT CAVOK 08/07 Q0998=\nLFPO 221930Z 24015KT CAVOK 08/07 Q0998\n${TAF}\nMETAR LFBO 221930Z 27009KT CAVOK 06/02 Q1021`);
  assert.deepEqual(l.map((s) => D(s)).map((r) => [r.type, r.station]), [['METAR', 'LFPG'], ['METAR', 'LFPO'], ['TAF', 'LFPG'], ['METAR', 'LFBO']]);
  assert.equal(separer('TAF\nLFPG 221700Z 2218/2324 24012KT CAVOK').length, 1);
});
test('SIGMET français', () => {
  const r = decoderSigmet('WSFR35 LFPW 221852\nLFRR SIGMET I02 VALID 221900/222200 LFPW-\nLFRR BREST FIR/UIR SEV ICE FCST WI N4345 W00300 - N4430 W00615 FL050/160\nMOV E 20KT NC=', REF);
  assert.deepEqual([r.phenomene, r.numero, r.debut, r.fin], ['Givrage fort', 'I02', H(22, 19), H(22, 22)]);
  assert.deepEqual(r.details, ['Phénomène prévu', 'Du FL050 au FL160', 'Se déplace vers l’est à 20 kt', 'Intensité sans changement']);
  assert.equal(decoderSigmet('LFFF SIGMET 3 VALID 312200/010200 LFPW- LFFF PARIS FIR EMBD TSGR FCST TOP FL350', H(31, 23)).fin, H(1, 2, 0, 0, 2027));
});
