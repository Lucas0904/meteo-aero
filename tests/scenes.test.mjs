import test from 'node:test';
import assert from 'node:assert/strict';
import { hauteur } from '../site/js/sat.js';
import { lumiere, soleil } from '../site/js/lumiere.js';
import { imageRadar, teinter } from '../site/js/radar.js';
import { etendues, repere, zones } from '../site/js/coupe.js';
import { route } from '../site/js/modele.js';
import { force, precipitation } from '../site/js/dessin.js';
import { decoder } from '../site/js/decodeur.js';

const T = [{ lon: 5, lat: 45 }, { lon: 5, lat: 46 }, { lon: 5, lat: 47 }];
test('satellite : couleur → hauteur du sommet, croissante, rien hors échelle', () => {
  assert.equal(hauteur(0, 0, 255), 3776);
  assert.ok(hauteur(0, 211, 100) < hauteur(255, 255, 0));
  assert.equal(hauteur(0, 0, 0, 0), null);
  assert.equal(hauteur(60, 60, 60), null);
});
test('soleil : midi et nuit à Paris le 22 décembre', () => {
  const p = [48.85, 2.35], midi = soleil(Date.UTC(2026, 11, 22, 11, 50), ...p);
  assert.ok(Math.abs(midi.h - 17.7) < .5, `${midi.h}`); assert.ok(Math.abs(midi.az - 180) < 3, `${midi.az}`);
  assert.equal(lumiere(Date.UTC(2026, 11, 22, 0), ...p).nuit, 1);
  assert.equal(lumiere(Date.UTC(2026, 5, 21, 12), ...p).nuit, 0);
});
test('radar : jamais une image future ni trop vieille', () => {
  const i = { pas: 300, images: [[1000, 'a.png'], [1300, 'b.png']] };
  assert.equal(imageRadar(1299e3, i).url, 'a.png');
  assert.equal(imageRadar(1800e3, i).t, 1300e3);
  assert.equal(imageRadar(2000e3, i), null); assert.equal(imageRadar(900e3, i), null); assert.equal(imageRadar(1e6, null), null);
});
test('radar : bruine en bleu pâle, pluie inchangée, vide intact', () => {
  assert.deepEqual([...teinter([124, 117, 101, 62, 255, 224, 0, 255, 0, 0, 0, 0])].map(Math.round), [122, 186, 222, 65, 255, 224, 0, 255, 0, 0, 0, 0]);
});
test('satellite dans la coupe : étendues, trous, saut de sommet', () => {
  const r = route(T, 50), v = { lire: (lon, lat) => ({ nuage: lat < 45.5 || lat > 46, sommet: lat > 46.5 ? 30000 : 8000 }) }, e = etendues(v, r, 0, r.total);
  assert.deepEqual(e.map((x) => x.sommet), [8000, 8000, 30000]);
  assert.ok(e[0].d1 < 32 && e[1].d0 > 58);
});
test('zones METAR : ne se recouvrent pas', () => {
  const r = route(T, 50), z = zones(repere(390, 400, r), r, 390);
  assert.ok(z[0][1] <= z[1][0] && z[1][1] <= z[2][0]);
});
test('repère : altitude aller et retour', () => {
  const q = repere(800, 500, route(T, 50));
  for (const ft of [500, 3000, 9000]) assert.ok(Math.abs(q.ft(q.y(ft)) - ft) < 1);
});
test('temps dessiné : intensité, averse, voisinage', () => {
  const e = (s) => decoder(`METAR LFPG 221930Z 26007KT ${s} BKN014 05/03 Q1017`, Date.UTC(2026, 11, 22, 20)).etat.temps, p = (s) => precipitation(e(s));
  assert.equal(p('4000 +SHRA').code, '+SHRA'); assert.ok(p('4000 +SHRA').averse); assert.ok(p('4000 +RA').force > p('4000 -RA').force);
  assert.equal(p('9999 VCSH'), null); assert.equal(p('4000 -SN').genre, 'SN');
  assert.equal(force(9999), 0); assert.ok(force(300) > force(4000));
});
