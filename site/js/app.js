import { NIVEAUX, categorie, decoder, separer } from './decodeur.js';
import { H, MIN, base, charger, rafraichir, duree, etatA, etatSource, hhmm, lire, metarA, nomSigmet, sigmetsA, suite, tafPour, trancheSigmet, valeurs } from './donnees.js';
import { COULEURS, creerCarte } from './carte.js';
import { dessinerCoupe, repere } from './coupe.js';
import { soleil } from './lumiere.js';
import { Quota, colonnes, distance, isotherme0, octas, route, valeur } from './modele.js';
import { eclairsDans, orages, oragesRoute } from './orages.js';
import { creerPosition, gisement } from './position.js';
import { chargerRadar, imageRadar, radarConnu } from './radar.js';
import { altitude, panorama, preparer } from './relief.js';
import { satellite } from './sat.js';
import { coupeTemps, sceneTerrain } from './terrain.js';
import { image as imageSigne } from './signes.js';
import { acces, carteA, dangersDe, etat as temsi, frontsA, iso0A, lues, nomDanger, relire, surRoute, synchroniser, trancheDanger } from './temsi.js';
import { creerPage } from './temsi-page.js';
import { creerVue, mouvement } from './vue.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const AVANT = 6 * H, APRES = 24 * H, PAS = 10 * MIN;
const demo = new URLSearchParams(location.search).get('demo');
const rejeu = demo === 'orage' ? Date.UTC(2026, 6, 15, 15, 20) : 0, fabrique = demo === '1' || !!rejeu, horloge = () => rejeu || Date.now();
const S = { t: horloge(), suivi: true, choisi: null, danger: null, proches: false, trajet: [], coupe: null };
const JOURS = ['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'];
let terrains = [], parCode = new Map(), carte = null, pageTemsi = null, gps = null, maint = horloge();

/* ---------- Heure ---------- */
const actuelle = () => (S.suivi ? maint : S.t);
function regler(t, suivi = false) {
  mouvement(); S.suivi = suivi; S.t = Math.max(maint - AVANT, Math.min(maint + APRES, t));
  tout();
}
let jeu = 0;
function lecture(oui) {
  clearInterval(jeu); jeu = 0; $('#lire').classList.toggle('joue', oui); $('#lire').setAttribute('aria-label', oui ? 'Pause' : 'Lecture');
  if (!oui) return;
  if (actuelle() >= maint + APRES - PAS) regler(maint - AVANT);
  jeu = setInterval(() => { if (actuelle() >= maint + APRES - PAS) return lecture(false); regler(actuelle() + PAS); }, 160);
}
function frise() {
  const c = $('#piste canvas'), w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
  c.width = w * r; c.height = h * r;
  const g = c.getContext('2d'); g.scale(r, r);
  const t0 = maint - AVANT, X = (t) => (t - t0) / (AVANT + APRES) * w, a = parCode.get(S.choisi) || { lat: 46.6, lon: 2.4 };
  for (let x = 0; x < w; x += 2) { g.fillStyle = soleil(t0 + x / w * (AVANT + APRES), a.lat, a.lon).h > -.83 ? '#8fb6d3' : '#2f4860'; g.fillRect(x, 18, 2, 8); }
  g.font = '10.5px B612'; g.textAlign = 'center'; g.fillStyle = '#c3cfda';
  const pas = w > 560 ? 3 : 6;
  for (let t = Math.ceil(t0 / H) * H; t <= maint + APRES; t += H) {
    const u = new Date(t).getUTCHours();
    g.fillRect(X(t), 26, 1, u % pas ? 3 : 6);
    if (u % pas === 0 && X(t) > 12 && X(t) < w - 12) g.fillText(u ? String(u).padStart(2, '0') : JOURS[new Date(t).getUTCDay()], X(t), h - 1);
  }
  for (const c of temsi.cartes) if (c.t >= t0 && c.t <= maint + APRES) { const v = X(c.t); g.fillStyle = '#ff9fb4'; g.beginPath(); g.moveTo(v, 17); g.lineTo(v + 5, 22); g.lineTo(v, 27); g.lineTo(v - 5, 22); g.fill(); }  // échéances TEMSI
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
/** Isotherme écrit sur le TEMSI le plus proche, sinon celui du modèle. */
function texteIso(a, t) {
  const i = iso0A(a.lon, a.lat, t);
  return i ? `0 °C ${i.ft ? `${i.ft} ft` : 'SFC'} ${tag(`TEMSI ${hhmm(i.t).slice(0, 2)}`)}` : texteIsoModele(a, t);
}
function texteIsoModele(a, t) {
  const v = iso0.get(a.oaci);
  if (!v || (v.erreur && Date.now() - v.quand > 10 * MIN)) {
    iso0.set(a.oaci, {});
    if (!demo) isotherme0(a).then((r) => iso0.set(a.oaci, r), (e) => iso0.set(a.oaci, { erreur: e instanceof Quota ? 'QUOTA' : 'INDISPO', quand: Date.now() })).then(fiche);
    return '';
  }
  if (v.erreur) return `0 °C ${tag(v.erreur, 'alerte')}`;
  if (!v.heures) return '';
  const i = v.heures.findIndex((x) => x * 1000 > t) - 1, x = i >= 0 ? v.valeurs[i] : null;
  return x === null ? '' : `0 °C ${Math.round(x / 100) * 100} ft ${tag('MODÈLE')}`;
}
const FERMER = '<button type="button" class="fermer" aria-label="Fermer">×</button>';
let vues = [], ouverte = '', brut = '';
function fiche() {
  const f = $('#fiche'), t = actuelle(), haut = f.scrollTop, ouvert = !!(S.choisi || S.danger || S.proches) && ['carte', 'coupe'].includes(document.body.dataset.page);
  document.body.classList.toggle('ouvert', ouvert); f.hidden = !ouvert; f.classList.toggle('terrain', ouvert && !!S.choisi);
  const cle = ouvert && S.choisi ? S.choisi : '';
  if (cle !== ouverte) { vues.forEach((v) => v.fermer()); vues = []; ouverte = cle; brut = ''; if (cle) ouvrirTerrain(f, parCode.get(cle)); }
  if (!ouvert) return;
  if (cle) return majTerrain(t);
  f.innerHTML = S.danger ? `<div class="fiche-tete"><h2>Dangers</h2>${FERMER}</div>${S.danger.cellules.map((c) => htmlCellule(c, S.danger.orages)).join('')}${S.danger.zones.map((z) => htmlZone(z, S.danger.carte)).join('')}${S.danger.sigmets.map(htmlSigmet).join('')}` : htmlProches(t);
  f.scrollTop = haut;
}
const panos = new Map();
function ouvrirTerrain(f, a) {
  f.innerHTML = `<div class="fiche-tete"><h2>${a.oaci}</h2><span>${esc(a.nom)} · ${a.altitude ?? '///'} ft</span>${FERMER}</div>
    <div id="scene" role="img"><canvas></canvas><canvas></canvas><p id="etat-terrain"></p></div>
    <div id="fil"><canvas></canvas></div>
    <div class="actions"><button type="button" data-brut="metar" aria-expanded="false">METAR</button><button type="button" data-brut="taf" aria-expanded="false">TAF</button><button type="button" data-coupe="${a.oaci}">+ Coupe</button><span id="iso"></span></div><div id="brut"></div>`;
  const [fond, calque] = f.querySelectorAll('#scene canvas'), fil = f.querySelector('#fil canvas');
  if (!panos.has(a.oaci)) { panos.set(a.oaci, null); panorama(a).then((p) => { panos.set(a.oaci, p); if (ouverte === a.oaci) vues[0].demander(); }, () => panos.delete(a.oaci)); }
  vues = [creerVue(fond, calque, (ech) => sceneTerrain(fond, { terrain: a, e: etatA(a.oaci, actuelle(), maint), t: actuelle(), pano: panos.get(a.oaci), haut: 50 }, ech)),
    creerVue(fil, null, (ech) => { coupeTemps(fil, { terrain: a, t: actuelle(), maint, t0: maint - AVANT, t1: maint + APRES }, Math.min(ech, 1.5)); return null; })];
  const glisser = (e) => { if (e.type === 'pointermove' && !e.buttons) return; const r = fil.getBoundingClientRect(); lecture(false); const x = maint - AVANT + (e.clientX - r.left) / r.width * (AVANT + APRES); regler(x, Math.abs(x - maint) < PAS / 2); };
  fil.addEventListener('pointerdown', (e) => { fil.setPointerCapture(e.pointerId); glisser(e); }); fil.addEventListener('pointermove', glisser);
}
function majTerrain(t) {
  const e = etatA(S.choisi, t, maint), a = parCode.get(S.choisi);
  $('#etat-terrain').innerHTML = e ? `${tag(e.perime ? 'PÉRIMÉ' : e.src, e.perime ? 'alerte' : '')} ${hhmm(e.heure)} · ${duree(e.age)}${e.incertain || e.message.inconnus.length ? ` ${tag('NON LU', 'alerte')}` : ''}${pastille(niveauDe(e))}` : `${t <= maint ? 'METAR' : 'TAF'} ${tag('INDISPO', 'alerte')}`;
  $('#scene').setAttribute('aria-label', e ? valeurs(e.etat).map((x) => x.join(' ')).join(', ') : 'INDISPO');
  $('#iso').innerHTML = texteIso(a, t);
  const m = brut === 'metar' ? metarA(S.choisi, Math.min(t, maint)) : brut === 'taf' ? tafPour(S.choisi, Math.max(t, maint)) : null, d = m && lire(m);
  document.querySelectorAll('[data-brut]').forEach((b) => b.setAttribute('aria-expanded', b.dataset.brut === brut));
  $('#brut').innerHTML = !brut ? '' : m ? `<pre>${esc(brut === 'taf' ? m[1].replace(/ (?=(?:FM\d{6}|BECMG|TEMPO|PROB\d\d))(?<!PROB\d\d )/g, '\n  ') : m[1])}</pre>${nonLus(d)}` : tag('INDISPO', 'alerte');
  vues.forEach((v) => v.demander());
}
function htmlZone(z, c) {
  const tr = trancheDanger(z), mal = [z.nl && tr !== 'NON LU' ? tag('NON LU', 'alerte') : '', !z.contour && z.polys.length ? tag('CONTOUR NON LU', 'alerte') : ''].join(' ');
  return `<div class="section zone">${imageSigne(z)}<div><b>${esc(nomDanger(z))}</b> ${tr ? tag(tr, tr === 'NON LU' ? 'alerte' : '') : ''} ${mal}${z.vent ? `<br>SFC ${z.vent} kt` : ''}<br>TEMSI ${hhmm(c.t)}</div>${c.image && z.extrait ? `<button type="button" data-extrait="${z.extrait.join()}">Carte</button>` : ''}</div>`;
}
const MOTS = { rdt: 'RDT', li: 'LI' };
/** Heure de chaque source d'orages ; NIL quand l'image est là et vide. */
const tagsOrages = (o) => Object.keys(MOTS).filter((k) => o?.[k]).map((k) => { const v = o[k]; return v.etat === 'ok' ? tag(`${MOTS[k]} ${hhmm(v.quand)}${(k === 'rdt' ? v.cellules : v.foyers).length ? '' : ' NIL'}`) : v.etat === 'attente' ? tag(`${MOTS[k]} …`) : tag(`${MOTS[k]} INDISPO`, 'alerte'); });
function htmlCellule(c, o) {
  const n = eclairsDans(c, o.li);
  return `<div class="section"><b>CB RDT</b> ${c.fl ? tag(`TOP FL${c.fl}`) : ''} ${c.phase || ''}<br>${[c.cap && c.kt ? `→ ${String(c.cap).padStart(3, '0')}° ${c.kt} kt` : '', c.duree ? `${duree(c.duree * MIN)}` : ''].filter(Boolean).join(' · ')}<br>RDT ${hhmm(o.rdt.quand)}${n === null ? '' : ` · LI ${hhmm(o.li.quand)} ${n ? `${n >= 20 ? '20+' : n} éclairs/5 min` : 'NIL'}`}</div>`;
}
function htmlSigmet(s) {
  return `<div class="section"><b>SIGMET ${esc(nomSigmet(s))}</b> ${tag(trancheSigmet(s))}<br>${esc(s.fir || '')} ${esc(s.numero || '')} · ${hhmm(s.debut * 1000)} – ${hhmm(s.fin * 1000)}${s.vers && s.kt ? ` · ${esc(s.vers)} ${s.kt} kt` : ''}${s.evol ? ` · ${esc(s.evol)}` : ''}<details><summary>Brut</summary><pre>${esc(s.brut)}</pre></details></div>`;
}
function htmlProches(t) {
  const p = gps.point;
  const l = p ? terrains.filter((a) => a.connu).map((a) => ({ a, d: distance([p.lon, p.lat], [a.lon, a.lat]) })).sort((x, y) => x.d - y.d).slice(0, 15) : [];
  return `<div class="fiche-tete"><h2>Proches</h2>${gps.vieux() ? tag('PÉRIMÉ', 'alerte') : ''}${FERMER}</div>${l.map(({ a, d }) => { const e = etatA(a.oaci, t, maint); return `<button type="button" class="etape" data-oaci="${a.oaci}">${pastille(niveauDe(e))}<b>${a.oaci}</b><span><em>${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} NM · ${String(Math.round(gisement([p.lon, p.lat], [a.lon, a.lat])) || 360).padStart(3, '0')}°</em> ${esc(a.nom)}<br>${court(e)}</span></button>`; }).join('')}`;
}
function choisir(code, centrer) {
  Object.assign(S, { choisi: code, danger: null, proches: false }); $('#fiche').innerHTML = '';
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
  const c = S.coupe = { trajet: route(S.trajet, 200), modele: null, relief: false, erreurs: {} };
  const pts = route(S.trajet, Math.max(6, Math.min(16, Math.round(c.trajet.total / 20) + 2))).points;
  tout();
  await Promise.all([
    preparer(Array.from({ length: 240 }, (_, i) => c.trajet.point((i / 239 * 1.4 - .2) * c.trajet.total))).then(() => { c.relief = true; }, () => { c.erreurs.relief = 'INDISPO'; }),
    (demo ? import('./demo.js').then((d) => d.modeleExemple(pts, maint)) : colonnes(pts)).then((m) => { c.modele = m; }, (e) => { c.erreurs.modele = e instanceof Quota ? 'QUOTA' : 'INDISPO'; }),
  ]);
  if (S.coupe === c) coupe();
}
/** Comble les entailles de moins de 7 px sans abaisser aucun sommet. */
function fermer(v, r = 3) { const f = (l, m) => l.map((_, i) => m(...l.slice(Math.max(0, i - r), i + r + 1))); return f(f(v, Math.max), Math.min); }
/** Relief sous la coupe, un point par pixel ; la plus haute altitude dans un demi-pixel de part et d'autre. */
function solCoupe(c) {
  const k = $('#dessin'), w = k.clientWidth, h = k.clientHeight;
  if (!c.relief || !w) return null;
  if (c.sol?.w !== w) { const q = repere(w, h, c.trajet), v = []; for (let x = 0; x <= w; x++) v.push(Math.max(0, ...[0, .5].map((d) => { const p = c.trajet.point(q.d(x + d)); return altitude(p.lon, p.lat) ?? 0; }))); c.sol = { w, v: fermer(v) }; }
  return c.sol.v;
}
let vise = null, vueCoupe = null;
function coupe() {
  if (document.body.dataset.page !== 'coupe') return;
  const c = S.coupe, t = actuelle();
  $('#toile').hidden = !c;
  if (!c) return;
  const o = demo === '1' ? null : orages(t, maint, coupe); c.orages = o;
  c.sat = demo === '1' ? null : t <= maint ? satellite(t, coupe) : null;
  vueCoupe ??= creerVue($('#dessin'), $('#mouvant'), (ech) => {
    const c = S.coupe, t = actuelle(); if (!c) return null;
    c.vue = dessinerCoupe($('#dessin'), { trajet: c.trajet, sol: solCoupe(c), modele: c.modele, sat: c.sat, t, futur: t > maint, temsi: surRoute(c.trajet, t), orages: oragesRoute(c.orages, c.trajet), etats: S.trajet.map((a) => ({ terrain: a, etat: etatA(a.oaci, t, maint) })) }, ech);
    viser(); return c.vue;
  });
  vueCoupe.demander();
  $('#dessin').setAttribute('aria-label', S.trajet.map((a) => { const e = etatA(a.oaci, t, maint); return `${a.oaci} ${e ? valeurs(e.etat).map((x) => x.join(' ')).join(', ') : 'INDISPO'}`; }).join(' ; '));
}
function viser() {
  const c = S.coupe, v = $('#viseur'), l = $('#lecture'), t = actuelle();
  if (!c?.vue) return;
  const sat = demo === '1' || t > maint ? '' : c.sat?.etat === 'ok' ? tag(`SAT ${hhmm(c.sat.quand)}`) : c.sat?.etat === 'attente' ? tag('SAT …') : tag('SAT INDISPO', 'alerte');
  const src = [...new Set(S.trajet.map((a) => etatA(a.oaci, t, maint)).filter(Boolean).map((e) => (e.src === 'OBS' ? 'METAR' : 'TAF')))].map((x) => tag(x)).join(' ');
  const ct = carteA(t);
  const etats = [src, sat, ...tagsOrages(c.orages), ct ? tag(`TEMSI ${hhmm(ct.t).slice(0, 2)}`) : '', c.erreurs.modele ? `${tag('MODÈLE')} ${tag(c.erreurs.modele, 'alerte')}` : c.modele ? tag(demo ? 'MODÈLE · EXEMPLE' : `MODÈLE ${hhmm(c.modele.recu)}`) : '', c.erreurs.relief ? `RELIEF ${tag('INDISPO', 'alerte')}` : ''].filter(Boolean).join(' ');
  v.hidden = !vise;
  if (!vise) { l.innerHTML = etats; return; }
  const { q, cols, altSol } = c.vue, d = q.d(vise.x), ft = q.ft(vise.y), sol = c.sol ? altSol(vise.x) : undefined, x = cols && valeur(cols, c.modele.points, d, ft);
  v.style.left = `${vise.x}px`; v.style.top = `${vise.y}px`;
  l.innerHTML = [`<b>${Math.round(ft / 100) * 100} ft</b>`, `${Math.round(d)} NM`, sol !== undefined ? `SOL ${Math.round(sol / 10) * 10} ft` : '', ...(x && (sol === undefined || ft > sol) ? [`FL${String(x.fl).padStart(3, '0')}`, `${Math.round(x.temp)} °C`.replace('-', '−'), `${String(Math.round(x.dir / 10) * 10 || 360).padStart(3, '0')}° ${Math.round(x.kt)} kt`, octas(x.nuage)] : []), etats].filter(Boolean).join(' · ');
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
  $('#sources').innerHTML = FERMER + ['metar', 'taf', 'sigmet'].map((f) => { const e = etatSource(f, maint); return `<h2>${f.toUpperCase()} ${e.mot ? tag(e.mot, 'alerte') : ''}</h2><p>${e.age === null ? '' : `${hhmm(base[f].maj * 1000)} UTC · ${duree(e.age)} · `}${lien('https://aviationweather.gov/', 'NOAA, Aviation Weather Center')}</p>`; }).join('')
    + `<h2>SAT, RDT, LI</h2><p>${lien('https://view.eumetsat.int/', '© EUMETSAT' + ` ${new Date().getUTCFullYear()}`)}</p>
    <h2>TEMSI</h2><p>Météo-France · ${lien('https://sofia-briefing.aviation-civile.gouv.fr/', 'SOFIA-Briefing')} · Analyse des fronts : ${lien('https://opendata.dwd.de/', '© Deutscher Wetterdienst')}</p>
    ${radarConnu() ? `<h2>RADAR</h2><p>${lien('https://www.rainviewer.com/', 'Weather data by RainViewer')}</p>` : ''}<h2>MODÈLE</h2><p>${lien('https://open-meteo.com/', 'Weather data by Open-Meteo.com')} · ${lien('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}</p>
    <h2>Relief</h2><p>${lien('https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'Terrain Tiles : ArcticDEM, SRTM, GMTED2010, ETOPO1, EU-DEM (Copernicus) et autres')}</p>
    <h2>Fond, terrains</h2><p>${lien('https://www.naturalearthdata.com/', 'Natural Earth')} · ${lien('https://ourairports.com/data/', 'OurAirports')}</p>
    <h2>Carte, polices</h2><p>${lien('https://leafletjs.com/', 'Leaflet')} · ${lien('https://b612-font.com/', 'B612')} · ${lien('https://mozilla.github.io/pdf.js/', 'PDF.js')}</p>
    <h2>SIGMET ${hhmm(actuelle())} UTC</h2>${sigmetsA(actuelle()).map(htmlSigmet).join('') || (base.sigmet ? '<p>NIL</p>' : '')}`;
}

/* ---------- Ensemble ---------- */
function etatHaut() {
  const l = ['metar', 'taf', 'sigmet'].map((f) => [f, etatSource(f, maint)]), mal = l.filter(([, e]) => e.mot), b = $('#etat');
  b.classList.toggle('vieux', mal.length > 0);
  b.innerHTML = mal.length === 3 && mal.every(([, e]) => e.mot === mal[0][1].mot) ? `${mal[0][1].mot}${l[0][1].age === null ? '' : `<br>${duree(l[0][1].age)}`}` : mal.length ? mal.map(([f, e]) => `${f.toUpperCase()} ${e.mot}`).join('<br>') : `${hhmm(base.metar.maj * 1000)} UTC<br>${duree(l[0][1].age)}`;
}
const PAGES = ['carte', 'coupe', 'temsi', 'decoder', 'sources'];
let retour = 'carte';  // page affichée avant Sources
function page() {
  const p = location.hash.slice(1), v = PAGES.includes(p) ? p : 'carte';
  if (v !== 'sources') retour = v;
  document.body.dataset.page = v;
  document.querySelectorAll('nav a').forEach((a) => { if (a.getAttribute('href') === `#${v}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v === 'coupe' && !S.coupe && !S.trajet.length) tracer(memoire.split(/\s+/).filter(Boolean)); else tout();
}
function tout() {
  const p = document.body.dataset.page, t = actuelle();
  afficherHeure(); frise(); etatHaut(); fiche();
  if (p === 'carte') {
    $('[data-couche=pluie]').hidden = !radarConnu(); const pluie = imageRadar(t);
    $('#heure-pluie').hidden = !pluie || !carte.etat.montre.pluie; $('#heure-pluie').textContent = pluie ? `RADAR ${hhmm(pluie.t)}` : '';
    const c = carteA(t), f = frontsA(t), l = lues(), q = $('#heure-temsi'); if (S.danger && S.danger.carte !== c && S.danger.zones.length) { S.danger = null; fiche(); }
    $('[data-couche=fronts]').hidden = !l.length; q.hidden = !(f && carte.etat.montre.fronts) && !(c && carte.etat.montre.dangers); const h2 = (x) => hhmm(x).slice(0, 2);
    q.textContent = f?.mode === 'INTERP' && carte.etat.montre.fronts ? `TEMSI ${f.heures.map(h2).join('–')} INTERP` : c ? `TEMSI ${h2(c.t)}` : '';
    if (q.textContent === '') q.hidden = true;
    const or = demo === '1' ? null : orages(t, maint, tout); if (S.danger?.cellules.length && S.danger.orages.rdt !== or?.rdt) { S.danger = null; fiche(); }
    $('#heure-orages').innerHTML = carte.etat.montre.dangers ? tagsOrages(or).join('') : '';
    Object.assign(carte.etat, { t, pluie, orages: or, vif: S.danger ? [...S.danger.zones, ...S.danger.cellules] : null, choisi: S.choisi, trajet: S.trajet, etatDe: (id) => etatA(id, t, maint) });
    carte.m.invalidateSize({ pan: false }); carte.dessiner();
  }
  if (p === 'coupe') coupe();
  if (p === 'sources') sources();
  if (p === 'temsi') pageTemsi.peindre();
}
async function actualiser() {
  const montrer = () => { for (const a of terrains) a.connu = !!(base.metar?.messages[a.oaci] || base.taf?.messages[a.oaci]); maint = horloge(); tout(); };
  if (!fabrique) await charger();
  if (!fabrique && acces() && Date.now() - (temsi.auto.essai || 0) > 10 * MIN) synchroniser().then(tout);
  montrer();
  if (!fabrique) { rafraichir(montrer); chargerRadar().then(montrer); }
}

function brancher() {
  $('#legende').innerHTML = NIVEAUX.map((n, i) => `<li><i style="background:${COULEURS[i]}"></i>${['≥ 8 km · ≥ 3000 ft', '5 – 8 km · 1500 – 3000 ft', '1,5 – 5 km · 500 – 1500 ft', '&lt; 1,5 km · &lt; 500 ft'][i]}</li>`).join('');
  $('#curseur').addEventListener('input', (e) => { lecture(false); regler(maint - AVANT + e.target.value * PAS, +e.target.value === AVANT / PAS); });
  $('#maintenant').addEventListener('click', () => { lecture(false); regler(maint, true); });
  $('#lire').addEventListener('click', () => lecture(!jeu));
  $('#heure-temsi').addEventListener('click', () => { const c = carteA(actuelle()) || frontsA(actuelle()) && lues().find((x) => x.t === frontsA(actuelle()).heures[0]); if (c) { lecture(false); regler(c.t); } });
  $('#etat').addEventListener('click', () => { location.hash = document.body.dataset.page === 'sources' ? retour : 'sources'; });  // même bouton pour ouvrir et refermer
  $('#sources').addEventListener('click', (e) => { if (e.target.closest('.fermer')) location.hash = retour; });
  document.querySelectorAll('[data-couche]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.couche, v = !carte.etat.montre[k]; carte.etat.montre[k] = v; b.setAttribute('aria-pressed', v); tout(); }));
  $('#ici').addEventListener('click', () => { if (gps.etat === 'ok' && !gps.suivi) { gps.suivi = true; position(); } else if (gps.etat === 'ok' || gps.etat === 'attente') gps.arreter(); else gps.demarrer(); });
  $('#proches').addEventListener('click', () => { Object.assign(S, { choisi: null, danger: null, proches: true }); tout(); });
  $('#fiche').addEventListener('click', (e) => {
    const o = e.target.closest('[data-oaci]'), c = e.target.closest('[data-coupe]')?.dataset.coupe;
    if (e.target.closest('.fermer')) return choisir(null);
    const x = e.target.closest('[data-extrait]'); if (x) { const t = S.danger.carte.t; S.danger = null; location.hash = 'temsi'; regler(t); pageTemsi.montrerExtrait(x.dataset.extrait.split(',').map(Number)); return; }
    if (o) return choisir(o.dataset.oaci, true);
    const n = e.target.closest('[data-brut]')?.dataset.brut; if (n) { brut = brut === n ? '' : n; majTerrain(actuelle()); $('#brut').scrollIntoView({ block: 'nearest' }); return; }
    if (!c) return;
    const l = S.trajet.map((a) => a.oaci);
    if (l.at(-1) !== c) l.push(c);
    choisir(null);
    if (l.length > 1) tracer(l); else { S.trajet = [parCode.get(c)]; $('#codes').value = `${c} `; }
    location.hash = 'coupe';
  });
  $('#trajet').addEventListener('submit', (e) => { e.preventDefault(); vise = null; $('#codes').blur(); tracer($('#codes').value.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)); });
  const bouge = (e) => { const r = $('#dessin').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, q = S.coupe?.vue?.q; vise = q && q.d(x) >= 0 && q.d(x) <= S.coupe.trajet.total && q.ft(y) > 0 && q.ft(y) <= 12000 ? { x, y } : null; viser(); };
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
  // Au retour dans l'appli : nouvelle version publiée → rechargement, sinon simple mise à jour des données
  const version = () => fetch('version.txt', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : null)).catch(() => null), lancee = version();
  document.addEventListener('visibilitychange', async () => { if (document.hidden) return; actualiser(); const [a, b] = await Promise.all([lancee, version()]); if (a && b && a !== b) location.reload(); });
  setInterval(actualiser, 2 * MIN);
  setInterval(() => { maint = horloge(); if (gps.point) position(); tout(); }, 30e3);
}

let memoire = 'LFBO LFBD LFRN';
try { memoire = localStorage.getItem('trajet') || memoire; } catch { /* sans importance */ }
$('#codes').value = memoire;
terrains = (await (await fetch('fixe/terrains.json')).json()).terrains.map(([oaci, nom, lat, lon, altitude, taille]) => ({ oaci, nom, lat, lon, altitude, taille }));
parCode = new Map(terrains.map((a) => [a.oaci, a]));
if (demo) {
  $('#exemple').hidden = false; $('#exemple').textContent = rejeu ? '15/07/2026 · RDT, LI, SAT RÉELS · METAR, TAF, TEMSI, MODÈLE D’EXEMPLE' : fabrique ? 'DONNÉES D’EXEMPLE' : 'MODÈLE : DONNÉES D’EXEMPLE';
  if (fabrique) { const d = await import('./demo.js'); Object.assign(base, d.donneesExemple(maint, !!rejeu)); temsi.exemple = true; temsi.cartes = d.temsiExemple(maint, !!rejeu); }
}
await relire();
carte = creerCarte($('#map'), terrains, {
  toucher: (c) => choisir(c),
  danger: (zones, sigmets, cellules) => { Object.assign(S, { choisi: null, proches: false, danger: { zones, sigmets, cellules, orages: carte.etat.orages, carte: carteA(actuelle()) } }); tout(); },
  bouger: () => { if (gps.suivi) { gps.suivi = false; position(); } },
});
pageTemsi = creerPage($('#temsi'), { heure: actuelle, maintenant: () => maint, aller: (t) => { lecture(false); regler(t); }, change: tout });
gps = creerPosition((complet) => { position(); if (complet && S.proches) fiche(); });
await (fabrique ? null : charger());
brancher(); page();
await actualiser();
document.fonts?.ready.then(tout);
if ('serviceWorker' in navigator && !demo && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
