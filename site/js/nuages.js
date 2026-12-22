// Nuages en volume (WebGL2, lancer de rayons dans un bruit 3D). Un seul contexte pour toute l'appli : chaque nuage est
// calculé une fois, gardé en image, puis posé par les scènes. Sans WebGL2 : volutes dessinées en 2D.
const VS = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0,1);}`;
const FS = `#version 300 es
precision highp float;precision highp sampler3D;
out vec4 O;uniform sampler3D N;uniform vec4 V;uniform vec4 C[16];uniform int nC,G;uniform vec3 S,sol,haut,bas;uniform float W,g,H,K;
// Unités : l'épaisseur de la couche. x vers la droite, y vers le haut depuis la base, z vers l'observateur.
vec4 cA,cB;float voile;
float cel(vec4 c,vec3 p){ // c = centre, demi-largeur, hauteur, graine
  vec3 q=vec3((p.x-c.x)/c.y,p.y/c.z,p.z/min(c.y,1.25));
  float l=c.y/c.z;q.x=mix(q.x,sign(q.x)*q.x*q.x*q.x*q.x,smoothstep(1.2,3.5,l)*.75);
  return 1.-length(q);}
float env(vec3 p){
  if(G==1){ // couche continue, amincie aux bords
    float b=min(p.x,W-p.x);voile=smoothstep(-.33,.55,b);float t=.80+.36*(texture(N,vec3(p.x*.045+g,.3,p.z*.03)).r-.5)-.42*exp(-max(b,0.)*.8);
    return min(min((t-p.y)*1.7,p.y*3.+.45),b*.8+.05+.5*(texture(N,vec3(p.y*.2,g,p.z*.1)).g-.5))*.9;}
  if(G==2){ // TCU : dômes empilés, de plus en plus étroits
    float d=-1.;for(int i=0;i<5;i++){float t=float(i)/4.,R=min(W*.42,H*.5)*mix(1.,.62,t)*(.92+.16*sin(g*40.+t*11.));
      vec3 c=vec3(W*.5+W*.09*sin(g*23.+t*7.),mix(R*.35,H-R*.95,t),R*.25*cos(g*9.+t*5.));d=max(d,(1.-length(p-c)/R)*R/W*3.2);}
    return d;}
  if(G==3){ // CB : tour qui s'évase, bourgeons sur les flancs, enclume fondue dans la tour et étirée sous le vent (K : -1 à 1)
    float h1=fract(g*7.13),h2=fract(g*13.7),h3=fract(g*29.3),T=H*(.90+.08*h1),sg=h3>.5?1.:-1.,d=-1.;
    float ax=W*(.5-.2*K),bx=W*(.02+.035*h2),t0=clamp(p.y/T,0.,1.);
    #define AXE(t) (ax+bx*sin((t)*(3.+4.*h1)+g*20.)+W*.06*K*(t)*(t))
    #define RAY(t) (W*(.125+.038*h2+.110*(t)*(t)+.035*exp(-(t)*8.)))
    d=(1.-length(vec2(p.x-AXE(t0),p.z))/(RAY(t0)*.86))*.9;
    for(int i=0;i<19;i++){float q=g*37.+float(i)*2.4,R;vec3 c;
      if(i<15){float t=.04+.78*float(i)/14.;R=RAY(t);c=vec3(AXE(t)+R*.55*sin(q),T*t,R*.55*cos(q));R*=.66+.17*sin(q*1.7+g*9.);}
      else{float k=float(i-15)/3.;R=W*(.113-.034*k)*(1.+.12*sin(q));c=vec3(ax+sg*W*(.18-.06*k+.02*sin(q)),T*(.04+(.13+.13*h2)*k),W*.05*cos(q));}  // tour secondaire
      d=max(d,(1.-length(p-c)/R)*R/(W*.15));}
    d-=smoothstep(.80,1.03,p.y/T)*.75;
    vec3 b=p+vec3(g*31.,g*17.,g*5.);  // bourgeons
    d+=(texture(N,b*.33).g-.55)*.55+(texture(N,b*.8).g-.55)*.28;
    float x=(p.x-ax-W*.06*K)/W,av=max(0.,K),re=max(0.,-K),L=x>0.?.46+.30*av-.20*re:.46+.30*re-.20*av,r=length(vec2(x/L,p.z/(W*.42)));
    float fi=texture(N,vec3(p.x*.09+g,p.y*.5,p.z*.25)).r-.5,ep=W*(.05+.17*exp(-r*r*5.)+.06*(1.-r)),yt=T-W*.03*r*r+W*.07*fi*r;
    float en=min(min((yt-p.y)/(W*.05),(p.y-(yt-ep))/(W*.04+ep*.45)),(1.-r)*1.8)-smoothstep(.25,1.,r)*(.36-fi*3.4);
    float k=clamp(.5+.5*(d-en*.5)/.3,0.,1.);
    voile=1.-.88*smoothstep(.35,1.,r)*(1.-k);voile*=smoothstep(-.13,.45,min(p.x,W-p.x));  // bords de l'enclume : translucides
    return mix(en*.5,d,k)+.22*k*(1.-k)-step(T,p.y)*(p.y-T)*3.-smoothstep(.10,-.10,min(p.x,W-p.x))*1.2;}
  return max(cel(cA,p),cel(cB,p));}
float dens(vec3 p,bool fin){
  if(p.y<-.06)return 0.;
  voile=1.;float e=env(p);if(e<(G==3?-.35:G==2?-.4:-.55))return 0.;
  float ec=G>1?.5:1.;vec3 q=p*ec*vec3(1.,1.12,1.);q+=vec3(g*31.,g*17.,g*5.);
  float gros=texture(N,q*.13).r,moy=texture(N,q*.29+.37).g;
  float d=e*1.25+(gros-.52)*(G==1?.9:G==3?.30:.7)+(moy-.45)*(G==3?.8:G>1?1.05:.62);
  if(fin){float f=texture(N,q*.71).b*.6+texture(N,q*1.55+.2).a*.4;d-=(1.-f)*.42*(1.-smoothstep(.25,1.1,d))-.10;}
  float base=G>1?smoothstep(-.03,.10,p.y):smoothstep(-.02,.11,p.y+(moy-.5)*.08);
  return clamp(d*3.2,0.,1.)*base*voile;}
void main(){
  vec2 u=gl_FragCoord.xy*V.zw+V.xy;
  cA=C[0];cB=C[0];float da=1e9,db=1e9;
  for(int i=0;i<nC;i++){float d=abs(u.x-C[i].x)/C[i].y;if(d<da){db=da;cB=cA;da=d;cA=C[i];}else if(d<db){db=d;cB=C[i];}}
  float Z=G>1?W*.47:1.35,n=G>1?56.:44.,dz=2.*Z/n;
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float T=1.;vec3 L=vec3(0);float sg=G>1?26./W*3.2:7.5;
  for(float i=0.;i<n;i++){
    vec3 p=vec3(u,Z-(i+j)*dz);float d=dens(p,true)*(1.-smoothstep(.72,1.,abs(p.z)/Z));if(d<=.004)continue;
    float o=0.,s=G>1?W*.022:.075;for(int k=0;k<6;k++){vec3 q=p+S*s;o+=dens(q,k<2)*s*(k==0?1.:.55);s*=1.72;}
    o*=sg*.62;
    float l=.62*exp(-o)+.26*exp(-o*.34)+.12*exp(-o*.1);l*=mix(1.,.72,exp(-d*3.));
    float h=clamp(p.y/(G>1?H:.95),0.,1.);
    vec3 c=sol*l*1.05+mix(bas,haut,smoothstep(0.,.9,h))*(.72+.28*exp(-d*1.5));c=1.-exp(-c*c*.75-c*1.42);
    float t=exp(-d*sg*dz);L+=T*(1.-t)*c;T*=t;if(T<.015)break;}
  float a=1.-T;O=vec4(min(L,vec3(a)),a);}`;

/** Bruit 3D périodique : Perlin-Worley, puis trois finesses de Worley. */
function bruit(n = 64) {
  let gr = 7; const al = () => { gr = Math.imul(gr ^ gr >>> 15, 1 | gr) + 0x6D2B79F5 | 0; return ((gr ^ gr >>> 14) >>> 0) / 4294967296; };
  const worley = (f) => {
    const p = Float32Array.from({ length: f * f * f * 3 }, al), out = new Float32Array(n * n * n), s = f / n;
    for (let z = 0, k = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
      const X = x * s, Y = y * s, Z = z * s, ix = X | 0, iy = Y | 0, iz = Z | 0; let m = 9;
      for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        const i = (((iz + c + f) % f * f + (iy + b + f) % f) * f + (ix + a + f) % f) * 3;
        const dx = ix + a + p[i] - X, dy = iy + b + p[i + 1] - Y, dz = iz + c + p[i + 2] - Z, d = dx * dx + dy * dy + dz * dz;
        if (d < m) m = d;
      }
      out[k] = Math.max(0, 1 - Math.sqrt(m));
    }
    return out;
  };
  const valeur = (f) => {
    const v = Float32Array.from({ length: f * f * f }, al), out = new Float32Array(n * n * n), s = f / n, e = (t) => t * t * t * (t * (t * 6 - 15) + 10), m = (a, b, t) => a + (b - a) * t;
    for (let z = 0, k = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
      const X = x * s, Y = y * s, Z = z * s, i = X | 0, j = Y | 0, l = Z | 0, u = e(X - i), w = e(Y - j), t = e(Z - l), q = (a, b, c) => v[((l + c) % f * f + (j + b) % f) * f + (i + a) % f];
      out[k] = m(m(m(q(0, 0, 0), q(1, 0, 0), u), m(q(0, 1, 0), q(1, 1, 0), u), w), m(m(q(0, 0, 1), q(1, 0, 1), u), m(q(0, 1, 1), q(1, 1, 1), u), w), t);
    }
    return out;
  };
  const a = valeur(4), b = valeur(8), c = valeur(16), w1 = worley(4), w2 = worley(8), w3 = worley(16), o = new Uint8Array(n * n * n * 4);
  for (let i = 0; i < n * n * n; i++) {
    const p = a[i] * .55 + b[i] * .3 + c[i] * .15, w = w1[i] * .6 + w2[i] * .3 + w3[i] * .1;
    o[i * 4] = 255 * Math.max(0, Math.min(1, (p * .5 + w * .5 - .5) * 1.7 + .5)); o[i * 4 + 1] = 255 * w1[i]; o[i * 4 + 2] = 255 * w2[i]; o[i * 4 + 3] = 255 * w3[i];
  }
  return o;
}

let gl;  // undefined : pas encore essayé ; null : absent
function moteur() {
  if (gl !== undefined) return gl;
  const k = document.createElement('canvas'), g = k.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!g) return (gl = null);
  try {
    const p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(h)); g.attachShader(p, h); }
    g.linkProgram(p); g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_3D, g.createTexture()); g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, 64, 64, 64, 0, g.RGBA, g.UNSIGNED_BYTE, bruit());
    for (const [a, b] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'REPEAT'], ['WRAP_T', 'REPEAT'], ['WRAP_R', 'REPEAT']]) g.texParameteri(g.TEXTURE_3D, g[`TEXTURE_${a}`], g[b]);
    const u = {}; for (const n of ['V', 'C', 'nC', 'G', 'S', 'sol', 'haut', 'bas', 'W', 'g', 'H', 'K']) u[n] = g.getUniformLocation(p, n);
    k.addEventListener('webglcontextlost', () => { gl = undefined; images.clear(); voisines.clear(); });
    gl = { k, g, u };
  } catch (e) { console.warn(e); gl = null; }
  return gl;
}

export const COUVERTURE = { FEW: .2, SCT: .44, BKN: .75, OVC: 1, VV: 1 };
export const alea = (g) => () => { g = Math.imul(g ^ g >>> 15, 1 | g) + 0x6D2B79F5 | 0; return ((g ^ g >>> 14) >>> 0) / 4294967296; };
/** Amas d'une couche morcelée : [centre, demi-largeur, hauteur, graine], en épaisseurs. */
function amas(couv, W, graine) {
  const r = alea(graine * 977 + 13), c = COUVERTURE[couv] ?? .5, pas = couv === 'BKN' ? 4.6 : couv === 'SCT' ? 4 : 5.4, n = Math.max(1, Math.min(16, Math.round(W / pas))), p = W / n, out = [];
  for (let i = 0; i < n; i++) { const hw = p * c * .5 * (.88 + .24 * r()); out.push([Math.max(hw, Math.min(W - hw, (i + .5 + (r() - .5) * (1 - c) * .8) * p)), hw * 1.12, Math.min(1.05, .4 + hw * .5) * (.82 + .3 * r()), r()]); }
  return out;
}

/** Amas d'une couche morcelée en px depuis x0, du plus large au plus étroit : [{ x, l, h }] ; vide pour une couche continue. */
export function amasDe({ couv, w, ep, graine }) {
  if (COUVERTURE[couv] === 1) return [];
  const W = Math.max(ep * 1.2, Math.round(w / 16) * 16) / ep;
  return amas(couv, W, graine || 1).map(([x, hw, h]) => ({ x: x * ep, l: 2 * hw * ep, h: h * ep })).sort((a, b) => b.l - a.l);
}

const images = new Map(), voisines = new Map();  // voisines : dernière image d'une même forme, montrée en attendant
let budget = Infinity, attente = false, cout = 0, faits = 0;
/** Limite le nombre de nuages calculés d'ici le prochain appel (curseur en mouvement) ; les autres attendent. */
export const limiter = (n) => { budget = n; attente = false; };
export const enAttente = () => attente;
/** Durée moyenne d'un nuage (ms), mesurée ; sert à choisir la finesse. */
export const lenteur = () => (faits > 2 ? cout / faits : 0);

/**
 * Image d'une couche. o = { couv, genre, w, ep, graine, vent } en px (vent : étirement de l'enclume d'un CB, de -1 à 1) ; lum = lumiere() ; ech = points par px.
 * Renvoie { c, x, y, w, h } : à poser à (x0 + x, base + y). Calcul remis à plus tard : image voisine, ou null.
 */
export function nuage(o, lum, ech = 1) {
  const G = o.genre === 'CB' ? 3 : o.genre === 'TCU' ? 2 : COUVERTURE[o.couv] === 1 ? 1 : 0;
  const w = G > 1 ? o.w : Math.max(o.ep * 1.2, Math.round(o.w / 16) * 16), ep = o.ep, forme = [G, G ? '' : o.couv, w, ep, o.graine, G === 3 ? o.vent || 0 : ''].join(), cle = `${forme},${ech},${lum.cle}`;
  const deja = images.get(cle);
  if (deja) { images.delete(cle); images.set(cle, deja); return deja; }
  if (budget <= 0) { attente = true; return voisines.get(forme) || null; }
  budget--; const debut = performance.now();
  const U = G > 1 ? w / 3 : ep, W = w / U, H = G > 1 ? ep / U : 1, mx = G > 1 ? .15 : .35, X0 = -mx, X1 = W + mx, Y0 = -.12, Y1 = G > 1 ? H * 1.06 : 1.5;
  const im = { x: X0 * U, y: -Y1 * U, w: (X1 - X0) * U, h: (Y1 - Y0) * U, c: document.createElement('canvas') };
  const pw = im.c.width = Math.max(1, Math.ceil(im.w * ech)), ph = im.c.height = Math.max(1, Math.ceil(im.h * ech)), m = moteur(), cells = G ? [[0, 1, 1, 0]] : amas(o.couv, W, o.graine || 1);
  if (m && pw <= 4096) {
    const { k, g, u } = m;
    if (k.width < pw || k.height < ph) { k.width = Math.max(k.width, pw); k.height = Math.max(k.height, ph); }
    g.viewport(0, 0, pw, ph); g.enable(g.SCISSOR_TEST); g.scissor(0, 0, pw, ph);
    g.uniform4f(u.V, X0, Y0, (X1 - X0) / pw, (Y1 - Y0) / ph); g.uniform4fv(u.C, cells.flat()); g.uniform1i(u.nC, cells.length); g.uniform1i(u.G, G);
    g.uniform3fv(u.S, lum.S); g.uniform3fv(u.sol, lum.soleil); g.uniform3fv(u.haut, lum.haut); g.uniform3fv(u.bas, lum.bas);
    g.uniform1f(u.W, W); g.uniform1f(u.H, H); g.uniform1f(u.K, o.vent || 0); g.uniform1f(u.g, ((o.graine || 1) * .6180339) % 1);
    g.drawArrays(g.TRIANGLES, 0, 3);
    im.c.getContext('2d').drawImage(k, 0, k.height - ph, pw, ph, 0, 0, pw, ph);
  } else volutes(im, G, cells, W, H, U, ech, lum, o.graine || 1);
  if (m) { im.c.getContext('2d').getImageData(0, 0, 1, 1); cout += performance.now() - debut; faits++; }
  images.set(cle, im); voisines.delete(forme); voisines.set(forme, im);
  if (voisines.size > 200) voisines.delete(voisines.keys().next().value);
  if (images.size > 420) images.delete(images.keys().next().value);
  return im;
}
const teinte = (c, f = 1) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, v * f))).join()})`;
function volutes(im, G, cells, W, H, U, ech, lum, graine) {  // secours sans WebGL2
  const g = im.c.getContext('2d'), r = alea(graine * 31 + 5); g.scale(ech * U, ech * U); g.translate(-im.x / U, -im.y / U);
  const bulle = (x, y, R) => { g.beginPath(); g.arc(x, -y, R, 0, 7); g.fill(); };
  g.save(); g.beginPath(); g.rect(-1, -H * 2, W + 2, H * 2); g.clip(); g.fillStyle = '#fff';
  if (G === 1) for (let x = .3; x < W - .3; x += .22) bulle(x, .28 + .1 * r(), .30 + .22 * r());
  else if (G > 1) { for (let i = 0; i < 90; i++) { const u = r(); bulle(W / 2 + (r() - .5) * W * (G === 3 ? .3 : .6), u * H * .85, W * (.09 + .06 * r())); } if (G === 3) { g.beginPath(); g.ellipse(W * .54, -H * .9, W * .47, H * .06, 0, 0, 7); g.fill(); } }
  else for (const [c, hw, h] of cells) for (let i = 0; i < 16; i++) { const t = r() * 2 - 1, e = Math.sqrt(1 - t * t * .8); bulle(c + t * hw * .8, h * e * .45 * r() + .12, h * e * (.24 + .16 * r())); }
  g.restore(); g.globalCompositeOperation = 'source-atop';
  const d = g.createLinearGradient(0, -H, 0, 0), s = lum.soleil.map((v, i) => v * .8 + lum.haut[i]); d.addColorStop(0, teinte(s)); d.addColorStop(1, teinte(lum.bas, 1.25)); g.fillStyle = d; g.fillRect(-1, -H * 2, W + 2, H * 2 + 1);
}
