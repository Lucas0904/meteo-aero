// Position GPS : lancée au toucher seulement, gardée en mémoire vive, jamais enregistrée ni envoyée.
const RAD = Math.PI / 180;
export const AGE_POSITION = 30e3;

/** Cap vrai (°) de a vers b. */
export function gisement([lo1, la1], [lo2, la2]) {
  const d = (lo2 - lo1) * RAD, y = Math.sin(d) * Math.cos(la2 * RAD), x = Math.cos(la1 * RAD) * Math.sin(la2 * RAD) - Math.sin(la1 * RAD) * Math.cos(la2 * RAD) * Math.cos(d);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

export function creerPosition(changer) {
  const P = { etat: 'arret', point: null, suivi: false };
  let montre = null, boussole = null, dernier = 0;
  const orienter = (e) => {
    const o = e.webkitCompassHeading ?? (e.absolute && e.alpha !== null ? (360 - e.alpha + (screen.orientation?.angle || 0)) % 360 : null);
    if (o === null || Number.isNaN(o)) return;
    boussole = o;
    if (P.point && Date.now() - dernier > 120) { dernier = Date.now(); changer(false); }
  };
  P.demarrer = () => {
    if (!navigator.geolocation) { P.etat = 'indispo'; return changer(true); }
    P.etat = P.point ? 'ok' : 'attente'; P.suivi = true;
    // iPhone : la boussole demande son propre accord, à obtenir dans le geste
    const O = globalThis.DeviceOrientationEvent;
    if (O?.requestPermission) O.requestPermission().then((r) => { if (r === 'granted') addEventListener('deviceorientation', orienter); }).catch(() => {});
    else { addEventListener('deviceorientationabsolute', orienter); }
    montre ??= navigator.geolocation.watchPosition((p) => {
      const c = p.coords;
      P.point = { lat: c.latitude, lon: c.longitude, precision: c.accuracy, route: c.heading, vitesse: c.speed, quand: p.timestamp || Date.now() };
      P.etat = 'ok'; changer(true);
    }, (e) => {
      if (e.code === 1) { P.arreter(); P.etat = 'refus'; } else P.etat = 'indispo';
      changer(true);
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    changer(true);
  };
  P.arreter = () => {
    if (montre !== null) navigator.geolocation.clearWatch(montre);
    montre = null; boussole = null; P.point = null; P.suivi = false; P.etat = 'arret';
    removeEventListener('deviceorientation', orienter); removeEventListener('deviceorientationabsolute', orienter);
    changer(true);
  };
  /** Direction à montrer : route GPS en mouvement (plus de 4 kt), sinon boussole. */
  P.direction = () => (P.point && P.point.vitesse > 2 && Number.isFinite(P.point.route) ? { deg: P.point.route, genre: 'route' } : boussole !== null ? { deg: boussole, genre: 'boussole' } : null);
  P.vieux = () => !!P.point && Date.now() - P.point.quand > AGE_POSITION;
  return P;
}
