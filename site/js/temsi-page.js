// Onglet TEMSI : carte d'origine à l'heure du curseur, import, accès au dépôt privé.
import * as L from '../vendor/leaflet/leaflet-src.esm.js';
import { acces, depotValide, effacer, etat, importer, oublier, regler, synchroniser } from './temsi.js';

const H = 3600e3, SOFIA = 'https://sofia-briefing.aviation-civile.gouv.fr/sofia/pages/meteosearchtemsi.html';
const DWD = 'https://opendata.dwd.de/weather/charts/analysis/Z__C_EDZW_LATEST_tka01%2Cana_bwkman_dwdna_O_000000_000000_LATEST_WV12.png';
const d2 = (n) => String(n).padStart(2, '0'), hm = (t) => { const d = new Date(t); return `${d2(d.getUTCHours())}:${d2(d.getUTCMinutes())}`; }, jh = (t) => { const d = new Date(t); return `${d2(d.getUTCDate())}/${d2(d.getUTCMonth() + 1)} ${d2(d.getUTCHours())} UTC`; };
const puce = (t, m) => { const d = new Date(t); return `${d.getUTCDate() === new Date(m).getUTCDate() ? '' : `${['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'][d.getUTCDay()]} `}${d2(d.getUTCHours())} UTC`; };
const tag = (s, c = '') => `<span class="tag ${c}">${s}</span>`;

/** Première page d'un PDF ou image, en Blob affichable. Tout se passe sur l'appareil. */
export async function versImage(f) {
  const debut = new Uint8Array(await f.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...debut) !== '%PDF-') { const b = await createImageBitmap(f); if (!b.width) throw new Error('image'); b.close(); return f; }
  const p = await import('../vendor/pdfjs/pdf.min.mjs'); p.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await p.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise;
  try {
    const page = await doc.getPage(1), v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: Math.min(4, 2400 / Math.max(v0.width, v0.height)) }), k = document.createElement('canvas');
    k.width = Math.round(v.width); k.height = Math.round(v.height); await page.render({ canvas: k, canvasContext: k.getContext('2d'), viewport: v }).promise;
    return await new Promise((ok, non) => k.toBlob((b) => (b ? ok(b) : non(new Error('image'))), 'image/png'));
  } finally { doc.destroy?.(); }
}

export function creerPage(noeud, { heure, maintenant, aller, change }) {
  noeud.innerHTML = `<div id="t-barre"><div id="t-heures"></div><label class="bouton">Importer<input id="t-fichier" type="file" accept="application/pdf,image/*"></label><a class="bouton" href="${SOFIA}" target="_blank" rel="noopener">SOFIA ↗</a></div>
    <form id="t-valide" hidden><label>Validité <select id="t-quand"></select></label><button>Garder</button><button type="button" id="t-non">Annuler</button></form>
    <div id="t-carte"><div id="t-vue"></div><p id="t-vide"></p></div><p id="t-legende" aria-live="polite"></p>
    <details id="t-auto"><summary></summary><form><label>Dépôt privé <input id="t-depot" placeholder="compte/depot" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label>Jeton <input id="t-jeton" type="password" autocomplete="off"></label><button>Enregistrer</button><button type="button" id="t-oublier">Effacer le jeton</button></form><p id="t-etat"></p></details>`;
  const $ = (s) => noeud.querySelector(s);
  const m = L.map($('#t-vue'), { crs: L.CRS.Simple, attributionControl: false, zoomControl: false, minZoom: -4, maxZoom: 3, zoomSnap: 0 });
  if (matchMedia('(min-width:860px)').matches) L.control.zoom({ position: 'topright' }).addTo(m);
  let vue = null, dwd = false, attente = null, bloc = null, viser = null;
  const urls = new Map();
  // La carte reste entière quand la place change, sauf si elle a été déplacée ou agrandie à la main
  let libre = true, cible = null; const main = () => { libre = false; cible = null; }; m.on('dragstart', main); $('#t-vue').addEventListener('wheel', main, { passive: true }); m.on('zoomstart', () => { if (!cadrage) main(); });
  let cadrage = false; const visible = () => vue?.couche && $('#t-vue').clientWidth > 0, entiere = () => { if (!visible()) return; cadrage = true; m.invalidateSize({ pan: false }); m.fitBounds([[-vue.h, 0], [0, vue.w]], { animate: false }); cadrage = false; };
  new ResizeObserver(() => { if (!$('#t-vue').clientWidth) return; if (libre) entiere(); else if (cible) cadrer(cible); }).observe($('#t-vue'));
  function montrer(cle, url, extrait) {
    if (vue?.cle === cle) { if (extrait) cadrer(extrait); return; }
    vue?.couche?.remove(); vue = { cle }; const im = new Image();
    im.onload = () => {
      if (vue.cle !== cle) return;
      vue.w = im.naturalWidth; vue.h = im.naturalHeight; const b = [[-vue.h, 0], [0, vue.w]];
      vue.couche = L.imageOverlay(url, b).addTo(m); m.invalidateSize({ pan: false }); m.setMaxBounds(L.latLngBounds(b).pad(.3)); libre = !extrait; if (extrait) cadrer(extrait); else entiere();
    };
    im.onerror = () => { if (vue.cle === cle) { vue = null; $('#t-legende').innerHTML = tag('INDISPO', 'alerte'); } };
    im.src = url;
  }
  /** Rectangle [x, y, l, h] de l'image, avec de la marge. */
  function cadrer([x, y, l, h]) { libre = false; cible = [x, y, l, h]; if (!visible()) return; cadrage = true; m.invalidateSize({ pan: false }); m.fitBounds(L.latLngBounds([[-(y + h), x], [-y, x + l]]).pad(1.4), { animate: false }); cadrage = false; }
  async function peindre() {
    const t = heure(), l = etat.cartes.filter((c) => c.image || etat.exemple), c = l.reduce((a, b) => (!a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), null), a = acces(), s = etat.auto;
    $('#t-heures').innerHTML = l.map((x) => `<button type="button" data-t="${x.t}" aria-pressed="${!dwd && x === c}">${puce(x.t, maintenant())}</button>`).join('') + `<button type="button" data-dwd aria-pressed="${dwd}">Analyse DWD</button>`;
    const actif = $('#t-heures [aria-pressed=true]'); if (actif) $('#t-heures').scrollLeft = actif.offsetLeft - $('#t-heures').offsetLeft - 8;
    $('#t-auto').hidden = $('#t-barre label').hidden = !!etat.exemple;  // rien de réel ne se mêle aux données d'exemple
    $('#t-vide').textContent = !c && !dwd ? 'AUCUN TEMSI' : c && !c.image && !dwd ? 'CARTE D’EXEMPLE : PAS D’IMAGE' : ''; $('#t-vue').style.visibility = $('#t-vide').textContent ? 'hidden' : '';
    if (dwd) { montrer('dwd', DWD); $('#t-legende').innerHTML = '© Deutscher Wetterdienst'; } else if (c) {
      $('#t-legende').innerHTML = `TEMSI FRANCE <b>${jh(c.t)}</b> ${tag(c.origine)} ${c.origine === 'IMPORT' ? '' : c.geo ? '' : tag('NON LU', 'alerte')} ${etat.exemple ? '' : `reçu ${hm(c.recuperee)} · Source : Météo-France`}${c.cle && !etat.exemple ? ` <button type="button" id="t-effacer" data-cle="${c.cle}">Effacer</button>` : ''}`;
      if (c.image) { if (!urls.has(c.cle)) urls.set(c.cle, URL.createObjectURL(await c.image())); const e = viser; viser = null; montrer(c.cle, urls.get(c.cle), e); }
    } else $('#t-legende').textContent = '';
    if (!c && !dwd && vue) { vue.couche?.remove(); vue = null; }
    const refus = s.serveur?.resultat && s.serveur.resultat !== 'ok' ? { refus: 'REFUS SOURCE', echec: 'ÉCHEC SOURCE', vide: '' }[s.serveur.resultat] : '';
    $('#t-auto summary').innerHTML = `TEMSI automatique ${!a ? tag('ARRÊT') : s.etat === 'ok' ? tag(refus || `OK ${hm(s.essai)}`, refus ? 'alerte' : '') : s.etat === 'arret' ? tag('…') : tag(s.etat, 'alerte')}`;
    $('#t-etat').textContent = s.serveur?.motif || ''; $('#t-oublier').hidden = !a; $('#t-jeton').placeholder = a ? '••••••••' : 'github_pat_…';
    if (a && !$('#t-depot').value) $('#t-depot').value = a.depot;
    // Une carte encore jamais lue par l'accès automatique garde sa place dans la liste
    for (const k of [...urls.keys()]) if (!etat.cartes.some((x) => x.cle === k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
  }
  noeud.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) { dwd = false; aller(+b.dataset.t); } else if ('dwd' in b.dataset) { dwd = !dwd; peindre(); } else if (b.dataset.cle) { await effacer(b.dataset.cle); change(); }
    if (b.id === 't-non') { attente = null; $('#t-valide').hidden = true; }
    if (b.id === 't-oublier') { await oublier(); $('#t-depot').value = $('#t-jeton').value = ''; change(); }
  });
  $('#t-fichier').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { attente = await versImage(f); } catch { $('#t-legende').innerHTML = tag('FICHIER NON LU', 'alerte'); return; }
    const base = Math.round(maintenant() / (3 * H)) * 3 * H; $('#t-quand').innerHTML = Array.from({ length: 13 }, (_, i) => base + (i - 5) * 3 * H).map((t) => `<option value="${t}"${t === base ? ' selected' : ''}>${jh(t)}</option>`).join('');
    $('#t-valide').hidden = false; $('#t-quand').focus();
  });
  $('#t-valide').addEventListener('submit', async (e) => { e.preventDefault(); const t = +$('#t-quand').value; if (!attente) return; const cle = `M${t}`; if (urls.has(cle)) { URL.revokeObjectURL(urls.get(cle)); urls.delete(cle); if (vue?.cle === cle) { vue.couche?.remove(); vue = null; } } await importer(attente, t); attente = null; dwd = false; $('#t-valide').hidden = true; aller(t); });
  $('#t-auto form').addEventListener('submit', async (e) => {
    e.preventDefault(); const d = $('#t-depot').value.trim(), j = $('#t-jeton').value.trim() || acces()?.jeton;
    if (!depotValide(d) || !j) { $('#t-etat').innerHTML = tag(!j ? 'JETON ?' : 'DÉPÔT ?', 'alerte'); return; }
    try { regler(d, j); } catch { $('#t-etat').innerHTML = tag('STOCKAGE REFUSÉ', 'alerte'); return; }
    $('#t-jeton').value = ''; etat.auto.etat = '…'; peindre(); await synchroniser(); change();
  });
  return { peindre, montrerExtrait(x) { dwd = false; viser = x; if (vue?.couche) { m.invalidateSize({ pan: false }); peindre(); } } };
}
