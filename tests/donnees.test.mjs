import test from 'node:test';
import assert from 'node:assert/strict';
import { couches, etatA, etatSource, hhmm, sigmetsA, suite, tafPour, trancheSigmet, valeurs } from '../site/js/donnees.js';
import { NIVEAUX_HPA, distance, isotherme, octas, profils, route, valeur } from '../site/js/modele.js';
import { filtrerSigmet, identifier, ranger } from '../scripts/recuperer.mjs';

const T = Date.UTC(2026, 11, 22, 19, 40), H = 3600e3, s = (h, m = 0, j = 22) => Date.UTC(2026, 11, j, h, m) / 1000;
const B = {
  metar: { messages: { LFBO: [[s(19), 'METAR LFBO 221900Z 27006KT 9999 FEW049 05/02 Q1020'], [s(19, 30), 'METAR LFBO 221930Z 27009KT 3000 BR BKN004 06/05 Q1021']], LFXX: [[s(17), 'METAR LFXX 221700Z 27006KT CAVOK 05/02 Q1020']] } },
  taf: { messages: { LFBO: [[s(11), 'TAF LFBO 221100Z 2212/2312 28010KT 9999 SCT020'], [s(17), 'TAF LFBO 221700Z 2218/2324 28010KT 9999 SCT020 PROB30 TEMPO 2220/2302 3000 BR BECMG 2306/2308 2000 BKN003']] } },
};
test('présent et passé : METAR ; futur : TAF, jamais mélangés', () => {
  const m = etatA('LFBO', T, T, B);
  assert.equal(m.src, 'OBS'); assert.equal(m.cat.niveau, 3); assert.equal(m.perime, false);
  assert.equal(etatA('LFBO', T - 20 * 60e3, T, B).cat.niveau, 0);
  const f = etatA('LFBO', T + H, T, B);
  assert.equal(f.src, 'PREV'); assert.equal(f.cat.niveau, 0); assert.equal(f.temporaires.length, 1);
  assert.equal(etatA('LFXX', T + H, T, B), null);
  assert.equal(etatA('LFBO', T - 5 * H, T, B), null);
});
test('observation de plus de 75 min : périmée', () => assert.equal(etatA('LFXX', T, T, B).perime, true));
test('BECMG en cours : la catégorie la plus basse', () => assert.equal(etatA('LFBO', s(7, 0, 23) * 1000, T, B).cat.niveau, 3));
test('dernier TAF émis qui couvre l’heure', () => {
  assert.equal(tafPour('LFBO', s(20) * 1000, B)[0], s(17));
  assert.equal(tafPour('LFBO', s(15) * 1000, B)[0], s(11));
});
test('suite continue, sans trou ni recouvrement', () => {
  const l = suite('LFBO', T - 6 * H, T + 24 * H, T, B);
  assert.equal(l[0].debut, T - 6 * H); assert.equal(l.at(-1).fin, T + 24 * H);
  l.slice(1).forEach((x, i) => assert.equal(x.debut, l[i].fin));
  assert.ok(l.every((x) => !x.src || (x.src === 'OBS') === (x.debut < T)));
});
test('codes des couches et valeurs courtes', () => {
  assert.deepEqual(couches({ nuages: [{ couv: 'BKN', ft: 1400, genre: 'CB' }, { couv: 'OVC', ft: null }] }).map((c) => c.code), ['BKN014CB', 'OVC///']);
  const v = Object.fromEntries(valeurs(etatA('LFBO', T, T, B).etat));
  assert.equal(v.VENT, '270° 9 kt'); assert.equal(v.VIS, '3000 m'); assert.equal(v.NUAGES, 'BKN004'); assert.equal(v.TEMPS, 'BR');
});
test('source absente', () => assert.equal(etatSource('metar', T).mot, 'INDISPO'));
test('récupération : identification, historique sans doublon, limite', () => {
  assert.equal(identifier('TAF AMD LFBO 221700Z 2218/2324 28010KT', T)[1], s(17));
  assert.equal(identifier('n’importe quoi', T), null);
  const a = ranger({ LFBO: [[s(9), 'vieux'], [s(19), 'METAR LFBO 221900Z A']] }, ['METAR LFBO 221900Z A', 'METAR LFBO 221930Z B'], T, 8 * H);
  assert.deepEqual(a.LFBO.map((x) => x[0]), [s(19), s(19, 30)]);
});
test('SIGMET : zone, validité, tranche', () => {
  const q = (lon, o = {}) => ({ firId: 'LFBB', hazard: 'ICE', base: 5000, top: 16000, validTimeFrom: s(18), validTimeTo: s(22), coords: [{ lon, lat: 45 }, { lon: lon + 1, lat: 45 }, { lon, lat: 46 }], rawSigmet: 'X', ...o });
  const l = filtrerSigmet([q(1), q(100), q(1, { validTimeTo: s(2) })], T);
  assert.equal(l.length, 1); assert.equal(trancheSigmet(l[0]), 'FL050 – FL160');
  assert.equal(sigmetsA(T, { sigmet: { liste: l } }).length, 1);
  assert.equal(sigmetsA(T + 3 * H, { sigmet: { liste: l } }).length, 0);
  assert.equal(trancheSigmet({ base: null, sommet: null }), 'NON LU');
});
test('route et distances', () => {
  assert.ok(Math.abs(distance([0, 45], [0, 46]) - 60) < 0.3);
  const r = route([{ lon: 0, lat: 45 }, { lon: 0, lat: 46 }, { lon: 1, lat: 46 }], 11);
  assert.equal(r.points.length, 11); assert.equal(r.etapes.length, 3);
  assert.ok(Math.abs(r.points.at(-1).lon - 1) < 1e-9);
});
test('modèle : interpolation, isotherme, givrage, FL', () => {
  const h = { time: [s(19), s(20)] };
  NIVEAUX_HPA.forEach((p, i) => { const z = 44330 * (1 - (p / 1013.25) ** 0.1903); h[`geopotential_height_${p}hPa`] = [z, z]; h[`temperature_${p}hPa`] = [10 - z / 150, 10 - z / 150]; h[`cloud_cover_${p}hPa`] = i === 5 ? [100, 100] : [0, 0]; h[`wind_speed_${p}hPa`] = [20, 20]; h[`wind_direction_${p}hPa`] = [350, 10]; });
  const c = profils({ series: [{ hourly: h }, { hourly: h }] }, s(19, 30) * 1000);
  const v = valeur(c, [0, 50], 25, 5000);
  assert.ok(Math.abs(v.temp - (10 - 5000 / 3.28084 / 150)) < 0.2);
  assert.ok(v.dir > 359.9 || v.dir < 0.1); assert.ok(Math.abs(v.fl - 50) <= 1);
  assert.ok(Math.abs(isotherme(c, 0)[0][0] - 1500 * 3.28084) < 30);
  assert.equal(valeur(c, [0, 50], 25, c[0].find((n) => n.hpa === 800).ft).givrage, true);
  assert.equal(valeur(c, [0, 50], 25, 1000).givrage, false);
  assert.equal(valeur(c, [0, 50], 25, 30000), null);
  assert.deepEqual(profils({ series: [{ hourly: h }] }, T + 9 * H), [[]]);
  assert.equal(octas(90), 'OVC'); assert.equal(hhmm(T), '19:40');
});
