// Rendu à la demande : un fond redessiné quand l'heure change, un calque animé (pluie, éclairs, manche à air).
// Curseur en mouvement : peu de nuages calculés par image, en taille réduite ; affinage dès l'arrêt.
import { enAttente, lenteur, limiter } from './nuages.js';
import { toile } from './dessin.js';

const calme = matchMedia('(prefers-reduced-motion: reduce)');
let glisse = 0;
/** À appeler quand le curseur bouge. */
export const mouvement = () => { glisse = performance.now(); };
const finesse = () => { const l = lenteur(), r = Math.min(2, devicePixelRatio || 1); return l > 220 ? Math.min(1, r) : l > 90 ? Math.min(1.5, r) : r; };

/** peindre(ech) → { animer(g, s), bouge } ou null. */
export function creerVue(fond, calque, peindre) {
  let rendu = null, demande = 0, boucle = 0, suite = 0, vu = true;
  const visible = () => fond.isConnected && fond.clientWidth > 0;
  const obs = new IntersectionObserver((l) => { vu = l.at(-1).isIntersecting; if (vu) animer(); }); obs.observe(fond);
  function image() {
    demande = 0; if (!visible()) return;
    const mobile = performance.now() - glisse < 260;
    limiter(mobile ? 1 : 3);
    rendu = peindre(mobile ? 1 : finesse());
    const reste = enAttente(); limiter(Infinity);
    clearTimeout(suite);
    if (reste && !mobile) demande = requestAnimationFrame(image); else if (mobile) suite = setTimeout(demander, 280);
    animer();
  }
  function calquer(s) { const t = toile(calque); rendu?.animer?.(t.g, s); }
  function animer() {
    if (!calque || boucle) return;
    calquer(calme.matches ? 0 : performance.now() / 1000);
    if (calme.matches || !rendu?.bouge) return;
    let avant = 0;
    const pas = (ms) => { boucle = 0; if (!visible() || !vu || document.hidden || !rendu?.bouge) return; if (ms - avant > 30) { avant = ms; calquer(ms / 1000); } boucle = requestAnimationFrame(pas); };
    boucle = requestAnimationFrame(pas);
  }
  const demander = () => { if (!demande) demande = requestAnimationFrame(image); };
  const reprise = () => { if (!document.hidden) animer(); }; document.addEventListener('visibilitychange', reprise);
  return { demander, animer, fermer() { obs.disconnect(); document.removeEventListener('visibilitychange', reprise); cancelAnimationFrame(demande); cancelAnimationFrame(boucle); clearTimeout(suite); } };
}
