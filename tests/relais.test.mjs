import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import relais, { adresses } from '../relais/index.js';
import { TERRAINS } from '../relais/terrains.js';
import { fondre } from '../site/js/donnees.js';

const appel = (chemin, o) => relais.fetch(new Request(`https://r.test${chemin}`, o), {}, { waitUntil() {} });
test('relais : routes fixes, tous les terrains, aucun terrain inconnu', async () => {
  const connus = new Set(JSON.parse(await readFile(new URL('../site/fixe/terrains.json', import.meta.url))).terrains.map((t) => t[0]));
  assert.ok(TERRAINS.length > 200 && TERRAINS.every((t) => connus.has(t)));
  for (const [c, h] of [['/metar', 2], ['/metar', 9], ['/taf', 2]]) assert.equal(adresses(c, h).flatMap((u) => u.split('ids=')[1].split(',')).length, TERRAINS.length);
  assert.ok(adresses('/metar', 9).length < 50); assert.equal(adresses('/autre', 2), null);
  assert.equal((await appel('/https://exemple.fr')).status, 404); assert.equal((await appel('/metar', { method: 'POST' })).status, 405);
});
test('relais : cache, heure de lecture, panne partielle', async () => {
  const vrai = globalThis.fetch; let n = 0;
  try {
    globalThis.fetch = async () => { n++; return new Response('METAR LFBO 231030Z 27010KT CAVOK 10/05 Q1020'); };
    const r = await appel('/metar'); assert.equal(r.status, 200); assert.ok(+r.headers.get('X-Maj') > 1e9); const k = n; await appel('/metar'); assert.equal(n, k);
    let i = 0; globalThis.fetch = async () => (i++ ? new Response('TAF') : new Response('', { status: 503 }));
    const p = await appel('/taf'); assert.equal(p.status, 502); assert.equal(p.headers.get('Cache-Control'), 'no-store');
  } finally { globalThis.fetch = vrai; }
});
test('relais : ajout à l\'historique, jamais plus frais que la lecture', () => {
  const t = Date.UTC(2026, 11, 23, 11), m = (h) => `METAR LFBO 23${h}Z 27010KT CAVOK 10/05 Q1020`, vieux = { maj: t / 1000 - 3600, messages: { LFBO: [[t / 1000 - 3600, m('1000')]] } };
  const lot = Array.from({ length: 20 }, (_, i) => `METAR LF${String.fromCharCode(65 + i)}A 231030Z 27010KT CAVOK 10/05 Q1020`);
  const n = fondre('metar', vieux, [m('1030'), ...lot].join('\n'), t / 1000, t); assert.equal(n.maj, t / 1000); assert.deepEqual(n.messages.LFBO.map((x) => x[1]), [m('1000'), m('1030')]);
  assert.equal(fondre('metar', vieux, m('1030'), t / 1000, t), vieux); assert.equal(fondre('metar', vieux, lot.join('\n'), vieux.maj, t), vieux);
});
