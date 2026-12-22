import { NIVEAUX, categorie, decoder, separer } from './decodeur.js';
import { H, MIN, base, charger, duree, etatA, etatSource, hhmm, lire, metarA, nomSigmet, sigmetsA, suite, tafPour, trancheSigmet, valeurs } from './donnees.js';
import { COULEURS, creerCarte } from './carte.js';
import { dessinerCoupe } from './coupe.js';
import { Quota, colonnes, distance, isotherme0, octas, relief, route, valeur } from './modele.js';
import { creerPosition, gisement } from './position.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const AVANT = 6 * H, APRES = 24 * H, PAS = 10 * MIN;
const demo = new URLSearchParams(location.search).get('demo');
const S = { t: Date.now(), suivi: true, choisi: null, sigmet: null, proches: false, trajet: [], plafond: 10000, coupe: null };
const JOURS = ['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'];
let terrains = [], parCode = new Map(), carte = null, gps = null, maint = Date.now();

/* ---------- Heure ---------- */
const actuelle = () => (S.suivi ? maint : S.t);
function regler(t, suivi = false) {
  S.suivi = suivi; S.t = Math.max(maint - AVANT, Math.min(maint + APRES, t));
  tout();
}
let jeu = 0;
function lecture(oui) {
  clearInterval(jeu); jeu = 0; $('#lire').classList.toggle('joue', oui); $('#lire').setAttribute('aria-label', oui ? 'Pause' : 'Lecture');
  if (!oui) return;
  if (actuelle() >= maint + APRES - PAS) regler(maint - AVANT);
  jeu = setInterval(() => { if (actuelle() >= maint + APRES - PAS) return lecture(false); regler(actuelle() + PAS); }, 160);
}
function soleil(t, lat, lon) {  // hauteur du soleil (°), pour la nuit sur la frise
  const j = t / 864e5 + 2440587.5 - 2451545, r = Math.PI / 180, g = (357.529 + .98560028 * j) * r, L = (280.459 + .98564736 * j + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, o = 23.439 * r;
  const dec = Math.asin(Math.sin(o) * Math.sin(L)), ra = Math.atan2(Math.cos(o) * Math.sin(L), Math.cos(L)), th = ((280.46061837 + 360.98564736629 * j + lon) * r) - ra;
  return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(th)) / r;
}
function frise() {
  const c = $('#piste canvas'), w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
  c.width = w * r; c.height = h * r;
  const g = c.getContext('2d'); g.scale(r, r);
  const t0 = maint - AVANT, X = (t) => (t - t0) / (AVANT + APRES) * w, a = parCode.get(S.choisi) || { lat: 46.6, lon: 2.4 };
  for (let x = 0; x < w; x += 2) { g.fillStyle = soleil(t0 + x / w * (AVANT + APRES), a.lat, a.lon) > -.83 ? '#8fb6d3' : '#2f4860'; g.fillRect(x, 18, 2, 8); }
  g.font = '10.5px B612'; g.textAlign = 'center'; g.fillStyle = '#c3cfda';
  const pas = w > 560 ? 3 : 6;
  for (let t = Math.ceil(t0 / H) * H; t <= maint + APRES; t += H) {
    const u = new Date(t).getUTCHours();
    g.fillRect(X(t), 26, 1, u % pas ? 3 : 6);
    if (u % pas === 0 && X(t) > 12 && X(t) < w - 12) g.fillText(u ? String(u).padStart(2, '0') : JOURS[new Date(t).getUTCDay()], X(t), h - 1);
  }
  g.fillStyle = '#ffd27d'; g.fillRect(X(maint) - 1, 12, 2, 18);
  const x = Math.max(6, Math.min(w - 6, X(actuelle())));
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - 6, 2); g.lineTo(x + 6, 2); g.lineTo(x + 6, 10); g.lineTo(x, 17); g.lineTo(x - 6, 10); g.fill(); g.fillRect(x - 1, 14, 2, 16);
}
function afficherHeure() {
  const t = actuelle(), d = new Date(t), ecart = Math.round((t - maint) / MIN);
  $('#heure b').textContent = `${hhmm(t)} UTC`;
  $('#heure small').innerHTML = `<span class="tag">${t <= maint ? 'OBS' : 'PREV'}</span> ${JOURS[d.getUTCDay()]} ${d.getUTCDate()}${ecart ? ` · ${ecart > 0 ? '+' : '−'}${duree(Math.abs(ecart) * MIN)}` : ''}`;
  const c = $('#curseur'); c.min = 0; c.max = (AVANT + APRES) / PAS; c.value = Math.round((t - maint + AVANT) / PAS); c.setAttribute('aria-valuetext', `${hhmm(t)} UTC`);
  $('#maintenant').classList.toggle('actif', S.suivi);
}

/* ---------- Fiche (présentation provisoire) ---------- */
const tag = (s, c = '') => `<span class="tag ${c}">${s}</span>`;
const pastille = (n) => `<i class="pastille" style="background:${n === null || n === undefined ? '#e6eaec' : COULEURS[n]}"></i>`;
const niveauDe = (e) => (e && !e.perime ? e.cat.niveau : null);
const liste = (e) => `<dl>${valeurs(e).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
const court = (e) => (e ? `${tag(e.perime ? 'PÉRIMÉ' : e.src, e.perime ? 'alerte' : '')} ${esc(valeurs(e.etat).slice(0, 5).map((x) => x[1]).join(' · '))}` : tag('INDISPO', 'alerte'));
const creneau = (s) => `${new Date(s.debut).getUTCDate()}/${hhmm(s.debut)}${s.fin ? ` – ${new Date(s.fin).getUTCDate()}/${hhmm(s.fin)}` : ''}`;
const titre = (s) => ({ BASE: 'BASE', FM: 'FM', BECMG: 'BECMG', TEMPO: 'TEMPO', PROB: `PROB${s.proba}`, PROBTEMPO: `PROB${s.proba} TEMPO` }[s.type]);
const nonLus = (d) => (d.inconnus?.length ? `<p>${tag('NON LU', 'alerte')} <span class="brut">${esc(d.inconnus.join(' '))}</span></p>` : '');
function htmlTaf(d, t) {
  if (d.annule || d.nil) return tag(d.annule ? 'CNL' : 'NIL', 'alerte');
  return d.sections.map((s) => `<div class="section ${s.debut <= t && (!s.fin || t < s.fin) ? 'actif' : ''}">${tag(titre(s))} ${s.invalide ? tag('NON LU', 'alerte') : creneau(s)} ${pastille(categorie(s.etat).niveau)}${liste(s.etat)}</div>`).join('') + nonLus(d);
}
const iso0 = new Map();
function htmlIso(a, t) {
  const v = iso0.get(a.oaci);
  if (!v || (v.erreur && Date.now() - v.quand > 10 * MIN)) {
    iso0.set(a.oaci, {});
    if (!demo) isotherme0(a).then((r) => iso0.set(a.oaci, r), (e) => iso0.set(a.oaci, { erreur: e instanceof Quota ? 'QUOTA' : 'INDISPO', quand: Date.now() })).then(fiche);
    return '';
  }
  if (v.erreur) return `<dl><dt>ISO 0 °C</dt><dd>${tag('MODÈLE')} ${tag(v.erreur, 'alerte')}</dd></dl>`;
  if (!v.heures) return '';
  const i = v.heures.findIndex((x) => x * 1000 > t) - 1, x = i >= 0 ? v.valeurs[i] : null;
  return x === null ? '' : `<dl><dt>ISO 0 °C</dt><dd>${Math.round(x / 100) * 100} ft ${tag('MODÈLE')}</dd></dl>`;
}
const FERMER = '<button type="button" class="fermer" aria-label="Fermer">×</button>';
function fiche() {
  const f = $('#fiche'), t = actuelle(), haut = f.scrollTop, ouvert = !!(S.choisi || S.sigmet || S.proches) && ['carte', 'coupe'].includes(document.body.dataset.page);
  document.body.classList.toggle('ouvert', ouvert);
  f.hidden = !ouvert;
  if (!ouvert) return;
  const ouverts = [...f.querySelectorAll('details')].map((d) => d.open);
  f.innerHTML = S.choisi ? htmlTerrain(t) : S.sigmet ? `<div class="fiche-tete"><h2>SIGMET</h2>${FERMER}</div>${S.sigmet.map(htmlSigmet).join('')}` : htmlProches(t);
  f.querySelectorAll('details').forEach((d, i) => { d.open = !!ouverts[i]; });
  f.scrollTop = haut;
}
function htmlTerrain(t) {
  const a = parCode.get(S.choisi), e = etatA(S.choisi, t, maint), pc = (x) => (x - maint + AVANT) / (AVANT + APRES) * 100;
  const m = metarA(S.choisi, Math.min(t, maint)), taf = tafPour(S.choisi, Math.max(t, maint));
  return `<div class="fiche-tete"><h2>${a.oaci}</h2><span>${esc(a.nom)} · ${a.altitude ?? '///'} ft</span>${FERMER}</div>
    <div class="bande">${suite(S.choisi, maint - AVANT, maint + APRES, maint).map((x) => `<i style="width:${pc(x.fin) - pc(x.debut)}%;background:${x.src && niveauDe(x) !== null ? COULEURS[x.cat.niveau] : 'transparent'}"></i>`).join('')}<b style="left:${pc(t)}%"></b></div>
    ${e ? `${tag(e.src, e.src === 'OBS' ? 'obs' : '')} ${hhmm(e.heure)} · ${duree(e.age)} ${e.perime ? tag('PÉRIMÉ', 'alerte') : ''} ${e.incertain || e.message.inconnus.length ? tag('NON LU', 'alerte') : ''} ${pastille(niveauDe(e))}${liste(e.etat)}` : `<p>${t <= maint ? 'METAR' : 'TAF'} ${tag('INDISPO', 'alerte')}</p>`}
    ${[...(e?.transitions || []), ...(e?.temporaires || [])].map((x) => `<div class="section">${tag(titre(x.section))} ${creneau(x.section)} ${pastille(categorie(x.etat).niveau)}${liste(x.section.etat)}</div>`).join('')}
    ${htmlIso(a, t)}
    <div class="actions"><button type="button" data-coupe="${a.oaci}">+ Coupe</button></div>
    <details><summary>METAR ${m ? hhmm(m[0] * 1000) : ''}</summary>${m ? `<pre>${esc(m[1])}</pre>${nonLus(lire(m))}` : tag('INDISPO', 'alerte')}</details>
    <details><summary>TAF ${taf ? hhmm(taf[0] * 1000) : ''}</summary>${taf ? `<pre>${esc(taf[1])}</pre>${htmlTaf(lire(taf), t)}` : tag('INDISPO', 'alerte')}</details>`;
}
function htmlSigmet(s) {
  return `<div class="section"><b>${esc(nomSigmet(s))}</b> ${tag(trancheSigmet(s))}<br>${esc(s.fir || '')} ${esc(s.numero || '')} · ${hhmm(s.debut * 1000)} – ${hhmm(s.fin * 1000)}${s.vers && s.kt ? ` · ${esc(s.vers)} ${s.kt} kt` : ''}${s.evol ? ` · ${esc(s.evol)}` : ''}<details><summary>Brut</summary><pre>${esc(s.brut)}</pre></details></div>`;
}
function htmlProches(t) {
  const p = gps.point;
  const l = p ? terrains.filter((a) => a.connu).map((a) => ({ a, d: distance([p.lon, p.lat], [a.lon, a.lat]) })).sort((x, y) => x.d - y.d).slice(0, 15) : [];
  return `<div class="fiche-tete"><h2>Proches</h2>${gps.vieux() ? tag('PÉRIMÉ', 'alerte') : ''}${FERMER}</div>${l.map(({ a, d }) => { const e = etatA(a.oaci, t, maint); return `<button type="button" class="etape" data-oaci="${a.oaci}">${pastille(niveauDe(e))}<b>${a.oaci}</b><span><em>${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} NM · ${String(Math.round(gisement([p.lon, p.lat], [a.lon, a.lat])) || 360).padStart(3, '0')}°</em> ${esc(a.nom)}<br>${court(e)}</span></button>`; }).join('')}`;
}
function choisir(code, centrer) {
  Object.assign(S, { choisi: code, sigmet: null, proches: false }); $('#fiche').innerHTML = '';
  if (code && gps.suivi) { gps.suivi = false; position(); }
  tout(); $('#fiche').scrollTop = 0;
  if (code && centrer) { carte.m.invalidateSize(); carte.aller(parCode.get(code)); }
}

/* ---------- Position ---------- */
function position() {
  const p = gps.point, vieux = gps.vieux(), b = $('#ici'), e = $('#gps-etat');
  carte.position(p, vieux ? null : gps.direction(), gps.suivi, vieux);
  b.setAttribute('aria-pressed', gps.suivi && gps.etat === 'ok'); b.classList.toggle('actif', gps.etat === 'ok' || gps.etat === 'attente');
  const s = { refus: 'GPS REFUSÉ', indispo: 'GPS INDISPO', attente: 'GPS …' }[gps.etat] || (vieux ? 'GPS PÉRIMÉ' : p ? `± ${p.precision < 1000 ? `${Math.round(p.precision)} m` : `${Math.round(p.precision / 1000)} km`}` : '');
  e.textContent = s; e.hidden = !s; e.classList.toggle('alerte', ['refus', 'indispo'].includes(gps.etat) || vieux);
  $('#proches').hidden = !p;
  if (!p && S.proches) S.proches = false;
}

/* ---------- Coupe ---------- */
async function tracer(codes) {
  const l = codes.map((c) => parCode.get(c)), faux = codes.filter((c, i) => !l[i]);
  S.trajet = l.filter((x, i) => x && x !== l[i - 1]);
  $('#codes').value = codes.join(' ');
  try { localStorage.setItem('trajet', codes.join(' ')); } catch { /* sans importance */ }
  $('#lecture').innerHTML = faux.length ? `${tag('INCONNU', 'alerte')} ${esc(faux.join(' '))}` : '';
  if (S.trajet.length < 2 || faux.length) { S.coupe = null; return tout(); }
  const c = S.coupe = { trajet: route(S.trajet, 200), modele: null, sol: null, erreurs: {} };
  const pts = route(S.trajet, Math.max(6, Math.min(16, Math.round(c.trajet.total / 20) + 2))).points;
  tout();
  await Promise.all([
    relief(c.trajet.points).then((s) => { c.sol = s; }, () => { c.erreurs.relief = 'INDISPO'; }),
    (demo ? import('./demo.js').then((d) => d.modeleExemple(pts, maint)) : colonnes(pts)).then((m) => { c.modele = m; }, (e) => { c.erreurs.modele = e instanceof Quota ? 'QUOTA' : 'INDISPO'; }),
  ]);
  if (S.coupe === c) coupe();
}
let vise = null;
function coupe() {
  if (document.body.dataset.page !== 'coupe') return;
  const c = S.coupe, t = actuelle();
  $('#toile').hidden = !c;
  $('#etapes').innerHTML = S.trajet.map((a) => { const e = etatA(a.oaci, t, maint); return `<button type="button" class="etape" data-oaci="${a.oaci}">${pastille(niveauDe(e))}<b>${a.oaci}</b><span>${court(e)}</span></button>`; }).join('');
  if (!c) return;
  c.vue = dessinerCoupe($('#dessin'), { ...c, t, plafond: S.plafond, etats: S.trajet.map((a) => { const e = etatA(a.oaci, t, maint); return { terrain: a, etat: e?.perime ? null : e }; }) });
  viser();
}
function viser() {
  const c = S.coupe, v = $('#viseur'), l = $('#lecture');
  if (!c?.vue) return;
  const etats = [c.erreurs.modele ? `${tag('MODÈLE')} ${tag(c.erreurs.modele, 'alerte')}` : c.modele ? tag(demo ? 'MODÈLE · EXEMPLE' : `MODÈLE ${hhmm(c.modele.recu)}`) : '', c.erreurs.relief ? `RELIEF ${tag('INDISPO', 'alerte')}` : ''].join(' ');
  v.hidden = !vise;
  if (!vise) { l.innerHTML = etats; return; }
  const { q, cols } = c.vue, d = q.d(vise.x), ft = q.ft(vise.y);
  v.style.left = `${vise.x}px`; v.style.top = `${vise.y}px`;
  const sol = c.sol?.[Math.round(d / c.trajet.total * (c.trajet.points.length - 1))], x = cols && valeur(cols, c.modele.points, d, ft);
  l.innerHTML = [`<b>${Math.round(ft / 100) * 100} ft</b>`, `${Math.round(d)} NM`, sol !== undefined ? `SOL ${Math.round(sol / 10) * 10} ft` : '', ...(x && (sol === undefined || ft > sol) ? [`FL${String(x.fl).padStart(3, '0')}`, `${Math.round(x.temp)} °C`.replace('-', '−'), `${String(Math.round(x.dir / 10) * 10 || 360).padStart(3, '0')}° ${Math.round(x.kt)} kt`, octas(x.nuage), x.givrage ? 'ICE' : ''] : []), etats].filter(Boolean).join(' · ');
}

/* ---------- Décoder, sources ---------- */
function decoderColle() {
  $('#decode').innerHTML = separer($('#colle').value.toUpperCase()).map((s) => {
    const d = decoder(s, Date.now());
    if (d.erreur) return `<div class="section">${tag('NON LU', 'alerte')}<pre>${esc(s)}</pre></div>`;
    return `<div class="section"><b>${esc(d.station || '')}</b> ${tag(d.type)} ${d.heure ? `${new Date(d.heure).getUTCDate()}/${hhmm(d.heure)}` : ''} ${d.type === 'TAF' ? htmlTaf(d, -1) : `${pastille(categorie(d.etat).niveau)}${liste(d.etat)}${(d.tendances || []).map((x) => `${tag(x.type)}${liste(x.etat)}`).join('')}${nonLus(d)}`}<pre>${esc(d.brut)}</pre></div>`;
  }).join('');
}
const lien = (u, s) => `<a href="${u}" target="_blank" rel="noopener">${s}</a>`;
function sources() {
  $('#sources').innerHTML = ['metar', 'taf', 'sigmet'].map((f) => { const e = etatSource(f, maint); return `<h2>${f.toUpperCase()} ${e.mot ? tag(e.mot, 'alerte') : ''}</h2><p>${e.age === null ? '' : `${hhmm(base[f].maj * 1000)} UTC · ${duree(e.age)} · `}${lien('https://aviationweather.gov/', 'NOAA, Aviation Weather Center')}</p>`; }).join('')
    + `<h2>MODÈLE</h2><p>${lien('https://open-meteo.com/', 'Weather data by Open-Meteo.com')} · ${lien('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}</p>
    <h2>Relief</h2><p>${lien('https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'Terrain Tiles : ArcticDEM, SRTM, GMTED2010, ETOPO1, EU-DEM (Copernicus) et autres')}</p>
    <h2>Fond, terrains</h2><p>${lien('https://www.naturalearthdata.com/', 'Natural Earth')} · ${lien('https://ourairports.com/data/', 'OurAirports')}</p>
    <h2>Carte, polices</h2><p>${lien('https://leafletjs.com/', 'Leaflet')} · ${lien('https://b612-font.com/', 'B612')}</p>
    <h2>SIGMET ${hhmm(actuelle())} UTC</h2>${sigmetsA(actuelle()).map(htmlSigmet).join('') || (base.sigmet ? '<p>NIL</p>' : '')}`;
}

/* ---------- Ensemble ---------- */
function etatHaut() {
  const l = ['metar', 'taf', 'sigmet'].map((f) => [f, etatSource(f, maint)]), mal = l.filter(([, e]) => e.mot), b = $('#etat');
  b.classList.toggle('vieux', mal.length > 0);
  b.innerHTML = mal.length ? mal.map(([f, e]) => `${f.toUpperCase()} ${e.mot}`).join('<br>') : `${hhmm(base.metar.maj * 1000)} UTC<br>${duree(l[0][1].age)}`;
}
const PAGES = ['carte', 'coupe', 'decoder', 'sources'];
function page() {
  const p = location.hash.slice(1), v = PAGES.includes(p) ? p : 'carte';
  document.body.dataset.page = v;
  document.querySelectorAll('nav a').forEach((a) => { if (a.getAttribute('href') === `#${v}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v === 'coupe' && !S.coupe && !S.trajet.length) tracer(memoire.split(/\s+/).filter(Boolean)); else tout();
}
function tout() {
  const p = document.body.dataset.page, t = actuelle();
  afficherHeure(); frise(); etatHaut(); fiche();
  if (p === 'carte') {
    Object.assign(carte.etat, { t, choisi: S.choisi, trajet: S.trajet, etatDe: (id) => etatA(id, t, maint) });
    carte.m.invalidateSize({ pan: false }); carte.dessiner();
  }
  if (p === 'coupe') coupe();
  if (p === 'sources') sources();
}
async function actualiser() {
  if (demo !== '1') await charger();
  for (const a of terrains) a.connu = !!(base.metar?.messages[a.oaci] || base.taf?.messages[a.oaci]);
  maint = Date.now(); tout();
}

function brancher() {
  $('#legende').innerHTML = NIVEAUX.map((n, i) => `<li><i style="background:${COULEURS[i]}"></i>${['≥ 8 km · ≥ 3000 ft', '5 – 8 km · 1500 – 3000 ft', '1,5 – 5 km · 500 – 1500 ft', '&lt; 1,5 km · &lt; 500 ft'][i]}</li>`).join('');
  $('#curseur').addEventListener('input', (e) => { lecture(false); regler(maint - AVANT + e.target.value * PAS, +e.target.value === AVANT / PAS); });
  $('#maintenant').addEventListener('click', () => { lecture(false); regler(maint, true); });
  $('#lire').addEventListener('click', () => lecture(!jeu));
  $('#etat').addEventListener('click', () => { location.hash = 'sources'; });
  document.querySelectorAll('[data-couche]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.couche, v = !carte.etat.montre[k]; carte.etat.montre[k] = v; b.setAttribute('aria-pressed', v); tout(); }));
  $('#ici').addEventListener('click', () => { if (gps.etat === 'ok' && !gps.suivi) { gps.suivi = true; position(); } else if (gps.etat === 'ok' || gps.etat === 'attente') gps.arreter(); else gps.demarrer(); });
  $('#proches').addEventListener('click', () => { Object.assign(S, { choisi: null, sigmet: null, proches: true }); $('#fiche').innerHTML = ''; tout(); });
  $('#fiche').addEventListener('click', (e) => {
    const o = e.target.closest('[data-oaci]'), c = e.target.closest('[data-coupe]')?.dataset.coupe;
    if (e.target.closest('.fermer')) return choisir(null);
    if (o) return choisir(o.dataset.oaci, true);
    if (!c) return;
    const l = S.trajet.map((a) => a.oaci);
    if (l.at(-1) !== c) l.push(c);
    choisir(null);
    if (l.length > 1) tracer(l); else { S.trajet = [parCode.get(c)]; $('#codes').value = `${c} `; }
    location.hash = 'coupe';
  });
  $('#etapes').addEventListener('click', (e) => { const o = e.target.closest('[data-oaci]'); if (o) choisir(o.dataset.oaci); });
  $('#trajet').addEventListener('submit', (e) => { e.preventDefault(); vise = null; $('#codes').blur(); tracer($('#codes').value.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)); });
  $('#plafonds').addEventListener('click', (e) => { const f = +e.target.dataset.ft; if (!f) return; S.plafond = f; vise = null; document.querySelectorAll('#plafonds button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.ft === f)); coupe(); });
  const bouge = (e) => { const r = $('#dessin').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, q = S.coupe?.vue?.q; vise = q && q.d(x) >= 0 && q.d(x) <= S.coupe.trajet.total && q.ft(y) >= 0 && q.ft(y) <= S.plafond ? { x, y } : null; viser(); };
  $('#dessin').addEventListener('pointermove', bouge); $('#dessin').addEventListener('pointerdown', bouge);
  $('#dessin').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { vise = null; viser(); } });
  $('#colle').addEventListener('input', decoderColle);
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), q = $('#q'), ul = $('#trouves');
  const chercher = () => { const s = norm(q.value.trim()), l = s ? terrains.filter((a) => a.connu && (a.oaci.startsWith(s) || norm(a.nom).includes(s))).sort((a, b) => b.oaci.startsWith(s) - a.oaci.startsWith(s) || a.taille - b.taille).slice(0, 7) : []; ul.innerHTML = l.map((a) => `<li><button type="button" data-oaci="${a.oaci}"><b>${a.oaci}</b> ${esc(a.nom)}</button></li>`).join(''); ul.hidden = !l.length; return l; };
  const ouvrir = (c) => { q.value = ''; ul.hidden = true; q.blur(); if (document.body.dataset.page !== 'carte') { history.pushState(null, '', '#carte'); page(); } choisir(c, true); };
  q.addEventListener('input', chercher);
  $('#recherche').addEventListener('submit', (e) => { e.preventDefault(); const l = chercher(); if (l.length) ouvrir(l[0].oaci); });
  ul.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) ouvrir(b.dataset.oaci); });
  document.addEventListener('click', (e) => { if (!e.target.closest('#recherche')) ul.hidden = true; });
  addEventListener('hashchange', page); addEventListener('resize', tout);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) actualiser(); });
  setInterval(actualiser, 2 * MIN);
  setInterval(() => { maint = Date.now(); if (gps.point) position(); tout(); }, 30e3);
}

let memoire = 'LFBO LFBD LFRN';
try { memoire = localStorage.getItem('trajet') || memoire; } catch { /* sans importance */ }
$('#codes').value = memoire;
terrains = (await (await fetch('fixe/terrains.json')).json()).terrains.map(([oaci, nom, lat, lon, altitude, taille]) => ({ oaci, nom, lat, lon, altitude, taille }));
parCode = new Map(terrains.map((a) => [a.oaci, a]));
if (demo) {
  $('#exemple').hidden = false; $('#exemple').textContent = demo === '1' ? 'DONNÉES D’EXEMPLE' : 'MODÈLE : DONNÉES D’EXEMPLE';
  if (demo === '1') Object.assign(base, (await import('./demo.js')).donneesExemple(maint));
}
carte = creerCarte($('#map'), terrains, {
  toucher: (c) => choisir(c),
  sigmet: (l) => { Object.assign(S, { choisi: null, proches: false, sigmet: l }); $('#fiche').innerHTML = ''; tout(); },
  bouger: () => { if (gps.suivi) { gps.suivi = false; position(); } },
});
gps = creerPosition((complet) => { position(); if (complet && S.proches) fiche(); });
await (demo === '1' ? null : charger());
brancher(); page();
await actualiser();
document.fonts?.ready.then(tout);
if ('serviceWorker' in navigator && !demo && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
