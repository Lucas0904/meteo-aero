import test from 'node:test';
import assert from 'node:assert/strict';
import { cellulesDe, dansCellule, eclairsDans, eclairsDe, foyers, niveau, oragesRoute } from '../site/js/orages.js';
import { route } from '../site/js/modele.js';

// Réponse réelle abrégée du service, géométrie simplifiée
const F = (p = {}) => ({ features: [{ id: 'rdt.1', geometry: { type: 'MultiPolygon', coordinates: [[[[1, 47], [2, 47], [2, 48], [1, 48], [1, 47]]]] }, properties: { CTPressure: 201, MvtDirecti: 45, MvtSpeed: 62.26, PhaseLife: 'Growing', Duration: 150, point: { coordinates: [1.59, 47.74] }, ...p } }] });
test('cellule RDT', () => {
  const [c] = cellulesDe(F()); assert.equal(c.kt, 34); assert.equal(c.cap, 45); assert.equal(c.phase, 'EN DÉVELOPPEMENT'); assert.equal(c.duree, 150);
  assert.ok(dansCellule(c, 1.5, 47.5)); assert.ok(!dansCellule(c, 2.5, 47.5));
  const [v] = cellulesDe(F({ CTPressure: -9999, MvtSpeed: -9999, MvtDirecti: -9999, PhaseLife: 'Autre', Duration: -9999 })); assert.deepEqual([v.fl, v.kt, v.cap, v.phase, v.duree], [null, null, null, null, null]);
});
test('sommet en niveau de vol (atmosphère standard)', () => { assert.equal(niveau(500), 180); assert.equal(niveau(300), 300); assert.equal(niveau(200), 390); assert.equal(niveau(100), 530); assert.equal(niveau(-9999), null); });
test('éclairs : couleurs de la légende', () => {
  assert.equal(eclairsDe(0, 0, 0, 0), 0); assert.equal(eclairsDe(255, 255, 201), 1); assert.equal(eclairsDe(253, 149, 63), 10); assert.equal(eclairsDe(232, 38, 31), 15); assert.equal(eclairsDe(134, 0, 29), 20);
  let p = 0; for (const [r, v, b] of [[255, 251, 193], [255, 236, 159], [254, 214, 116], [254, 178, 76], [252, 97, 47], [213, 16, 31], [188, 0, 37], [140, 0, 38]]) { const n = eclairsDe(r, v, b); assert.ok(n >= p); p = n; }
});
test('foyers', () => { const n = new Uint8Array(400); n[21] = 3; n[22] = 7; n[399] = 1; assert.deepEqual(foyers(n, 20, 20, 10), [{ x: 2, y: 1, n: 7 }, { x: 19, y: 19, n: 1 }]); });
test('route : cellule coupée, éclairs, source absente', () => {
  const cellules = cellulesDe(F()), r = route([{ lon: 0, lat: 47.5 }, { lon: 3, lat: 47.5 }], 20), li = { etat: 'ok', compte: (x) => (x > 1.4 && x < 1.6 ? 5 : 0), tous: () => [{ lon: 1.5, lat: 47.5, n: 5 }, { lon: 5, lat: 47, n: 9 }] };
  const o = oragesRoute({ rdt: { etat: 'ok', cellules }, li }, r); assert.equal(o.cellules.length, 1); assert.ok(Math.abs(o.cellules[0].d0 / r.total - 1 / 3) < .02 && Math.abs(o.cellules[0].d1 / r.total - 2 / 3) < .02); assert.ok(o.foyers.length > 5);
  assert.equal(eclairsDans(cellules[0], li), 5); assert.equal(eclairsDans(cellules[0], { etat: 'indispo' }), null);
  assert.deepEqual(oragesRoute({ rdt: { etat: 'indispo' }, li: null }, r), { cellules: [], foyers: [] });
});
