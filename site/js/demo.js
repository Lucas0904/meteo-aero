// Données fabriquées, uniquement avec ?demo=1 (tout) ou ?demo=modele (modèle seul). Bandeau affiché en permanence.
import { NIVEAUX_HPA } from './modele.js';
const H = 3600e3, d2 = (n) => String(n).padStart(2, '0');
const j = (t) => { const d = new Date(t); return d2(d.getUTCDate()) + d2(d.getUTCHours()); };
export function donneesExemple(t) {
  const types = [['27008KT CAVOK 09/03 Q1021', '27010KT CAVOK'], ['24012KT 9999 SCT018 BKN035 08/05 Q1016', '24012KT 9999 SCT020 BKN035'], ['21015G26KT 6000 -RA BKN012 OVC025 07/06 Q1009', '22016G28KT 5000 RA BKN010 OVC020'], ['20006KT 0800 FG OVC002 04/04 Q1012', '20005KT 1200 BR OVC003'], ['25018G32KT 4000 +TSRA SCT010 BKN014CB 08/07 Q1006', '25018G30KT 5000 SHRA BKN015CB']];
  const codes = { LFBO: 0, LFBD: 1, LFRS: 2, LFRN: 2, LFRB: 4, LFPG: 1, LFPO: 1, LFLL: 0, LFML: 0, LFMN: 0, LFST: 3, LFQQ: 2, LFBZ: 1, LFLC: 1, LFMT: 0, LFKJ: 1, LFSB: 3, LFJL: 3, LFOB: 2, LFLS: 0 };
  const metar = {}, taf = {};
  for (const [c, k] of Object.entries(codes)) {
    metar[c] = Array.from({ length: 13 }, (_, i) => { const h = Math.floor(t / (H / 2)) * (H / 2) - (12 - i) * H / 2, d = new Date(h); return [h / 1000, `METAR ${c} ${j(h)}${d2(d.getUTCMinutes())}Z ${types[i < 5 ? (k + 1) % 5 : k][0]}`]; });
    const e = Math.floor(t / H) * H - 2 * H;
    taf[c] = [[e / 1000, `TAF ${c} ${j(e)}00Z ${j(e + H)}/${j(e + 30 * H)} ${types[k][1]} TEMPO ${j(e + 5 * H)}/${j(e + 9 * H)} ${types[(k + 1) % 5][1]} BECMG ${j(e + 12 * H)}/${j(e + 14 * H)} ${types[(k + 4) % 5][1]}`]];
  }
  return { exemple: true, metar: { maj: t / 1000, messages: metar }, taf: { maj: t / 1000, messages: taf }, sigmet: { maj: t / 1000, liste: [] } };
}
export function modeleExemple(points, t) {
  const h0 = Math.floor(t / H) - 7, time = Array.from({ length: 34 }, (_, i) => (h0 + i) * 3600), L = points.at(-1).d;
  return { recu: t, points: points.map((p) => p.d), series: points.map((p) => {
    const hourly = { time };
    for (const hpa of NIVEAUX_HPA) {
      const z = 44330 * (1 - (hpa / 1016) ** .1903);
      hourly[`geopotential_height_${hpa}hPa`] = time.map(() => z);
      hourly[`temperature_${hpa}hPa`] = time.map((_, i) => 9 - z * .0065 - 3 * p.d / L - i * .05);
      hourly[`cloud_cover_${hpa}hPa`] = time.map((_, i) => { const x = p.d / L - i / 34; return Math.max(0, Math.min(100, 130 * Math.exp(-(((z - 1500 - 1500 * x) / 700) ** 2)) * (.45 + .55 * Math.sin(5 * x + 1)))); });
      hourly[`wind_speed_${hpa}hPa`] = time.map((_, i) => 8 + z / 150 + i * .3);
      hourly[`wind_direction_${hpa}hPa`] = time.map((_, i) => 230 + z / 130 + i);
    }
    return { hourly };
  }) };
}
/** Trois TEMSI inventés autour de l'heure présente : front chaud, front froid, occlusion, zones et isothermes. */
export function temsiExemple(t) {
  const h0 = Math.floor(t / (3 * H)) * 3 * H;
  return [0, 1, 2].map((n) => {
    const k = n * 3, features = [], ajouter = (geometry, properties) => features.push({ type: 'Feature', id: features.length + 1, geometry, properties });
    const ligne = (p, dl) => ({ type: 'LineString', coordinates: p.map(([x, y]) => [x + dl * k, y]) });
    const zone = (p, q) => { const l = [...p, p[0]], fest = l.flatMap((a, i) => { if (!i) return []; const b = l[i - 1], m = Math.max(1, Math.round(Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.4) / .45)); return Array.from({ length: m * 4 }, (_, j) => { const f = j / (m * 4), s = Math.abs(Math.sin(f * m * Math.PI)) * .11, dx = a[0] - b[0], dy = a[1] - b[1], u = Math.hypot(dx, dy); return [b[0] + dx * f + dy / u * s, b[1] + dy * f - dx / u * s * .7]; }); }); fest.push(fest[0]); return [{ type: 'MultiPolygon', coordinates: [[fest]] }, { trace: [fest], contour_douteux: false, douteux: false, lieu: [], ...q }]; };
    ajouter(ligne([[-3.6, 51.2], [-2.6, 49.4], [-2.2, 47.6], [-2.9, 45.6], [-4.6, 43.9]], .42), { genre: 'front', sous_type: 'froid', symboles_a_droite: false, vitesse_kt: 25, lent: false, cap_deg: 95, fleche: [-2.2 + .42 * k, 47.2], douteux: false });
    ajouter(ligne([[-3.6, 51.2], [-.6, 50.4], [2, 49.1], [3.6, 47.2]], .34), { genre: 'front', sous_type: 'chaud', symboles_a_droite: false, vitesse_kt: 20, lent: false, cap_deg: 70, fleche: [1.4 + .34 * k, 49.5], douteux: false });
    ajouter(ligne([[-3.6, 51.2], [-5.6, 52.4], [-8, 52.9]], .4), { genre: 'front', sous_type: 'occlus', symboles_a_droite: false, vitesse_kt: null, lent: false, cap_deg: null, fleche: null, douteux: false });
    const d = .4 * k, dec = (p) => p.map(([x, y]) => [x + d, y]);
    const M = dec([[-4.4, 50.6], [-1.2, 50.2], [-.6, 47.8], [-1.6, 45.2], [-5.2, 44.6], [-5.8, 47.6]]), N = dec([[-.2, 50.4], [3.4, 49.6], [4.6, 47.4], [2.2, 46.4], [.4, 47.4]]);
    ajouter(...zone(M, { genre: 'danger', sous_type: 'givrage', force: 'modere', base: 45, sommet: 140, repere: [-3.4 + d, 49.2] }));
    ajouter(...zone(M, { genre: 'danger', sous_type: 'CB', force: null, base: 15, sommet: 'XXX', quantite: 'ISOL EMBD', repere: [-3.3 + d, 46.4] }));
    ajouter(...zone(N, { genre: 'danger', sous_type: 'givrage', force: 'fort', lieu: ['LOC'], base: 50, sommet: 110, repere: [2.2 + d, 48.4] }));
    ajouter(...zone([[3.8, 45.6], [5.4, 45.2], [5.6, 43.2], [4.2, 42.6], [3, 42.8], [3.6, 44.2]], { genre: 'danger', sous_type: 'turbulence', force: 'fort', base: 'SFC', sommet: 80, vent_surface_kt: 45, renvoi: '1', repere: [4.4, 44.2] }));
    ajouter(...zone([[5.6, 46.6], [7.6, 46.4], [7.8, 44.2], [6.4, 43.9], [5.8, 45]], { genre: 'danger', sous_type: 'ondes', force: null, base: null, sommet: null, renvoi: '2', repere: [6.8, 45.2] }));
    for (const c of [[6.5, 45.9], [.4, 42.9], [3, 45.4]]) ajouter({ type: 'Point', coordinates: c }, { genre: 'montagnes', douteux: false });
    for (const [x, y, z, m] of [[-4, 48, 65, 'XXX'], [0, 47, 55, 130], [2.5, 49.5, 50, 125], [5, 47, 45, 115], [5, 44, 60, 'XXX'], [1, 43.8, 70, 'XXX'], [9, 42, 75, 'XXX']]) ajouter({ type: 'Point', coordinates: [x, y] }, { genre: 'isotherme', zero: z - 2 * k, moins10: m, douteux: false });
    return { t: h0 + n * 3 * H, cle: `E${n}`, origine: 'EXEMPLE', recuperee: t, motif: null, image: null, geo: { type: 'FeatureCollection', features } };
  });
}
