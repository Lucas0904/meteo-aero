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
