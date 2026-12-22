import test from 'node:test';
import assert from 'node:assert/strict';
import { apparier, carteA, dangersDe, dansZone, depotValide, frontsA, iso0A, nomDanger, repartir, surRoute, trancheDanger } from '../site/js/temsi.js';
import { temsiExemple } from '../site/js/demo.js';
import { route } from '../site/js/modele.js';

const H = 3600e3, T0 = Date.UTC(2026, 0, 5, 12);
const front = (x, o = {}) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[x, 50], [x, 48], [x, 45]] }, properties: { genre: 'front', sous_type: 'froid', symboles_a_droite: false, vitesse_kt: 20, lent: false, cap_deg: 90, fleche: [x, 48], ...o } });
const carte = (h, ...features) => ({ t: T0 + h * H, geo: { features } });

test('fronts : exacts à l’heure, interpolés entre deux cartes, rien après la dernière', () => {
  const l = [carte(0, front(0)), carte(3, front(1.5))];
  assert.equal(frontsA(T0, l).mode, 'EXACT');
  const m = frontsA(T0 + 1.5 * H, l);
  assert.equal(m.mode, 'INTERP'); assert.ok(m.fronts[0].interp); assert.ok(m.fronts[0].ligne.every((p) => Math.abs(p[0] - .75) < .01)); assert.ok(Math.abs(m.fronts[0].fleche[0] - .75) < .01);
  const f = frontsA(T0 + 4 * H, l); assert.equal(f.mode, 'PROCHE'); assert.equal(f.fronts[0].ligne[0][0], 1.5);  // gardé à sa place, jamais prolongé
  assert.equal(frontsA(T0 + 4.6 * H, l), null);
  assert.equal(frontsA(T0, []), null);
});
test('fronts : ni un autre genre, ni un déplacement impossible, sens de tracé inversé reconnu', () => {
  const un = (f) => ({ ligne: f.geometry.coordinates, ...f.properties }), a = [un(front(0))];
  assert.equal(apparier(a, [un(front(1, { sous_type: 'chaud' }))], 3).length, 0);
  assert.equal(apparier(a, [un(front(9))], 3).length, 0);
  const inverse = un(front(1, { symboles_a_droite: true })); inverse.ligne = [...inverse.ligne].reverse();
  assert.equal(apparier(a, [inverse], 3).length, 1);
  assert.equal(apparier(a, [un(front(1, { symboles_a_droite: true }))], 3).length, 0);
});
test('front présent sur une seule carte : à sa place, moins de 1 h 30', () => {
  const l = [carte(0, front(0)), carte(3)];
  assert.equal(frontsA(T0 + H, l).fronts[0].fixe, T0); assert.equal(frontsA(T0 + 2 * H, l).fronts.length, 0);
});
test('points répartis', () => { const p = repartir([[0, 0], [0, 1], [0, 3]], 4); assert.deepEqual(p.map((x) => Math.round(x[1] * 100) / 100), [0, 1, 2, 3]); });
test('dangers : noms, tranches, contour incertain jamais rempli', () => {
  const carre = [[[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]]], f = (p) => ({ type: 'Feature', id: 1, geometry: { type: 'MultiPolygon', coordinates: carre }, properties: { genre: 'danger', sous_type: 'givrage', force: 'fort', lieu: ['LOC'], base: 50, sommet: 'XXX', repere: [1, 1], ...p } });
  const [a, b, c] = dangersDe(carte(0, f({}), f({ contour_douteux: true }), f({ base: null, sommet: null, douteux: true })));
  assert.equal(nomDanger(a), 'ICE SEV LOC'); assert.equal(trancheDanger(a), '050 – XXX'); assert.equal(trancheDanger(c), 'NON LU'); assert.ok(c.nl);
  assert.ok(dansZone(a, 1, 1)); assert.ok(!dansZone(a, 3, 1)); assert.ok(!dansZone(b, 1, 1));
});
test('zones : échéance la plus proche, 1 h 30 au plus', () => {
  const l = [carte(0), carte(3)]; assert.equal(carteA(T0 + 2 * H, l), l[1]); assert.equal(carteA(T0 + 5 * H, l), null);
});
test('coupe : front coupé, zone traversée, isotherme', () => {
  const l = temsiExemple(T0), r = route([{ lon: -4.4, lat: 48.4 }, { lon: 2.4, lat: 47 }, { lon: 5.2, lat: 43.4 }], 50), s = surRoute(r, T0, l);
  assert.ok(s.fronts.some((f) => f.front.sous_type === 'froid' && f.avant)); assert.ok(s.zones.some((z) => z.z.genre === 'CB')); assert.ok(s.iso.every((x) => x === null || (x > 3000 && x < 8000)));
  assert.equal(iso0A(2.5, 49.4, T0, l).ft, 5000);
});
test('nom de dépôt', () => { assert.ok(depotValide('a-b/c.d')); assert.ok(!depotValide('https://github.com/a/b')); assert.ok(!depotValide('a/b?x=1')); });
