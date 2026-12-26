// Paroles animées. Tout est calculé à partir de l'heure de la musique :
// pause, retour en arrière et changement de vitesse restent donc calés.
export const DUREE = 0.5, ECART = 0.16;       // secondes par mot, entre deux mots
const MONTEE = 16, ANGLE = 2.5;               // px et degrés, à force 1

export const POLICES = {
  space: { nom: 'Space Mono', css: "'Space Mono',monospace", w: 400, k: 1 },
  anton: { nom: 'Affiche', css: "'Anton',sans-serif", w: 400, k: 1.3 },
  syne: { nom: 'Large', css: "'Syne',sans-serif", w: 800, k: 1.05 },
  caveat: { nom: 'Feutre', css: "'Caveat Brush',cursive", w: 400, k: 1.35 },
  instrument: { nom: 'Poème', css: "'Instrument Serif',serif", w: 400, k: 1.35, i: 1 },
  unbounded: { nom: 'Ronde', css: "'Unbounded',sans-serif", w: 700, k: .9 },
  pixel: { nom: 'Pixel', css: "'Pixelify Sans',monospace", w: 600, k: 1.15 },
  shrikhand: { nom: 'Disco', css: "'Shrikhand',serif", w: 400, k: 1.1 },
  limelight: { nom: 'Cinéma', css: "'Limelight',serif", w: 400, k: 1.1 },
  glitch: { nom: 'Brouillée', css: "'Rubik Glitch',sans-serif", w: 400, k: 1.1 },
  gothique: { nom: 'Gothique', css: "'UnifrakturCook',serif", w: 700, k: 1.35 },
};
export const FORCES = [[.5, 'Douce'], [1, 'Normale'], [2, 'Forte'], [3.2, 'Extrême']];

const borne = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const doux = p => 1 - (1 - p) ** 3;
const rebond = p => {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + .75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + .9375;
  return n * (p -= 2.625 / d) * p + .984375;
};
const hasard = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// s : style du mot ou de la lettre, p : avancement 0 à 1, f : force, i : rang
export const EFFETS = {
  montee: { nom: 'Montée', fn(s, p, f) {
    const r = 1 - doux(p);
    s.opacity = doux(p);
    s.transform = `translateY(${r * MONTEE * f}px) rotate(${r * ANGLE * f}deg)`;
  } },
  flou: { nom: 'Mise au point', fn(s, p, f) {
    const r = 1 - doux(p);
    s.opacity = doux(p);
    s.filter = r > .01 ? `blur(${r * 9 * f}px)` : 'none';
    s.transform = `scale(${1 + r * .12 * f})`;
  } },
  impact: { nom: 'Impact', fn(s, p, f) {
    const e = p < .6 ? doux(p / .6) : 1, choc = p > .6 && p < 1 ? Math.sin((p - .6) / .4 * Math.PI) * .05 * f : 0;
    s.opacity = borne(p * 3);
    s.transform = `scale(${1 + (1 - e) * 1.1 * f - choc})`;
  } },
  rebond: { nom: 'Rebond', fn(s, p, f) {
    s.opacity = borne(p * 4);
    s.transform = `translateY(${-(1 - rebond(p)) * 30 * f}px)`;
  } },
  vague: { nom: 'Vague', lettres: 1, fn(s, p, f, i) {
    s.opacity = borne(p * 2);
    s.transform = `translateY(${Math.sin(p * Math.PI * 2 + i * .5) * (1 - p) * 13 * f}px)`;
  } },
  machine: { nom: 'Machine à écrire', lettres: 1, fn(s, p, f) {
    s.opacity = p > 0 ? 1 : 0;
    s.transform = `translateY(${p > 0 ? -(1 - p) * 5 * f : 0}px)`;
  } },
  parasite: { nom: 'Parasite', fn(s, p, f, i) {
    const n = Math.floor(p * 9) + i * 13, r = 1 - p, dx = (hasard(n) - .5) * 22 * f * r;
    s.opacity = p >= 1 ? 1 : p > 0 && hasard(n + 5) > .28 * r ? 1 : .15 * borne(p * 9);
    s.transform = `translateX(${dx}px) skewX(${(hasard(n + 2) - .5) * 26 * f * r}deg)`;
    s.textShadow = p < 1 ? `${3 * f * r}px 0 var(--fx1), ${-3 * f * r}px 0 var(--fx2)` : 'none';
  } },
  bascule: { nom: 'Bascule', fn(s, p, f) {
    const r = 1 - doux(p);
    s.opacity = borne(p * 2.5);
    s.transformOrigin = '50% 100%';
    s.transform = `perspective(${340 / f}px) rotateX(${-r * 92}deg)`;
  } },
  neon: { nom: 'Néon', fn(s, p, f, i) {
    const allume = p >= .75 || (p > 0 && hasard(Math.floor(p * 11) + i * 7) > .5);
    s.opacity = p <= 0 ? 0 : allume ? 1 : .22;
    s.textShadow = allume ? `0 0 ${4 * f}px var(--halo), 0 0 ${15 * f * (1.6 - .6 * p)}px var(--halo2)` : 'none';
  } },
  marqueur: { nom: 'Surligneur', fn(s, p, f) {
    s.opacity = borne(p * 3);
    const h = borne(28 * f, 14, 92);
    s.background = `linear-gradient(var(--fx1),var(--fx1)) 0 88%/${doux(p) * 100}% ${h}% no-repeat`;
    s.color = p > .35 && h > 70 ? 'var(--fxencre)' : '';
  } },
};
const FONDU = { fn(s, p) { s.opacity = p; } };

const toile = document.createElement('canvas').getContext('2d');
export const calme = matchMedia('(prefers-reduced-motion: reduce)');

/** Départ (s) de chaque mot et durée d'un mot, pour une ligne affichée `dispo` secondes. */
export function rythme(n, dispo) {
  const place = Math.max(.08, dispo - .04);   // finir juste avant la ligne suivante
  const duree = Math.min(DUREE, place);
  const ecart = n > 1 ? Math.min(ECART, (place - duree) / (n - 1)) : 0;
  return { duree, ecart };
}

export class Scene {
  constructor(el, { echelle = 1, haut = 2 } = {}) {
    this.el = el; this.echelle = echelle; this.max = haut;
    this.lignes = []; this.pages = []; this.cur = -2;
    el.classList.add('scene');
    this.obs = new ResizeObserver(() => { if (el.clientWidth !== this.large) this.ranger(); });
    this.obs.observe(el);
  }
  regler(lignes, style) {
    this.lignes = lignes; this.style = style;
    this.ranger();
    const p = POLICES[style.police];
    document.fonts.load(`${p.w} 25px ${p.css.split(',')[0]}`, 'aé').then(() => this.ranger(), () => {});
  }
  fin() { this.obs.disconnect(); }

  ranger() {
    this.large = this.el.clientWidth;
    this.pages = []; this.cur = -2;
    if (!this.style || !this.large) return;
    const L = this.lignes;
    L.forEach((l, i) => {
      const suite = L[i + 1]?.t ?? l.t + 12;
      if (l.mots.length) this.paginer(l.mots, l.t, Math.max(.05, suite - l.t));
      else this.pages.push({ t: l.t, d: 0, rangs: [] });
    });
  }
  // Deux lignes au plus : on réduit un peu la taille, puis on coupe en deux écrans.
  paginer(mots, t, d) {
    const p = POLICES[this.style.police], base = this.style.taille * this.echelle * p.k;
    const large = this.large - 12;
    toile.font = `${p.i ? 'italic ' : ''}${p.w} 100px ${p.css}`;
    const esp = toile.measureText(' ').width / 100;
    const lg = mots.map(m => toile.measureText(m.s).width / 100);
    const somme = (a, z) => { let s = 0; for (let k = a; k < z; k++) s += lg[k] + (k > a && !mots[k].colle ? esp : 0); return s; };
    const plusLong = Math.max(...lg);
    for (let px = base; px >= base * .74; px -= .5) {
      const m = large / px;
      if (plusLong > m) continue;
      if (somme(0, mots.length) <= m) return this.pages.push({ t, d, px, esp, rangs: [mots] });
      if (this.max < 2) continue;
      let coupe = 0, mieux = m + 1e-6;
      for (let k = 1; k < mots.length; k++) {
        const pire = Math.max(somme(0, k), somme(k, mots.length));
        if (pire < mieux) { mieux = pire; coupe = k; }
      }
      if (coupe) return this.pages.push({ t, d, px, esp, rangs: [mots.slice(0, coupe), mots.slice(coupe)] });
    }
    if (mots.length === 1) return this.pages.push({ t, d, px: large / plusLong, esp, rangs: [mots] });
    const k = Math.ceil(mots.length / 2), poids = a => a.reduce((s, m) => s + m.s.length + 1, 0);
    const d1 = mots[k].t !== undefined ? borne(mots[k].t - t, .05, d) : d * poids(mots.slice(0, k)) / poids(mots);
    this.paginer(mots.slice(0, k), t, d1);
    this.paginer(mots.slice(k), t + d1, d - d1);
  }

  monter(i) {
    this.cur = i;
    const pg = this.pages[i], p = POLICES[this.style.police];
    this.fx = calme.matches && !this.style.animer ? FONDU : EFFETS[this.style.effet];
    this.mots = [];
    this.el.textContent = '';
    if (!pg) return;
    for (const r of pg.rangs) {
      const div = document.createElement('div');
      div.className = 'rang';
      div.style.cssText = `font:${p.i ? 'italic ' : ''}${p.w} ${pg.px}px/1.28 ${p.css}`;
      r.forEach((m, k) => {
        const s = document.createElement('span');
        if (k && !m.colle) s.style.marginLeft = pg.esp * pg.px + 'px';
        let cibles = [s];
        if (this.fx.lettres) cibles = [...m.s].map(c => { const b = document.createElement('b'); b.textContent = c; s.append(b); return b; });
        else s.textContent = m.s;
        div.append(s);
        this.mots.push({ m, cibles, p: -1 });
      });
      this.el.append(div);
    }
  }

  /** t : temps de la musique, v : vitesse de lecture */
  dessiner(t, v = 1) {
    const P = this.pages;
    let i = P.length - 1;
    while (i >= 0 && P[i].t > t) i--;
    const pg = P[i];
    // une ligne sans suite proche ne reste pas affichée pendant tout le solo
    if (pg && t - pg.t > Math.max(8, this.mots?.length * .6 || 0) * v && t - pg.t < pg.d) i = -1;
    if (i !== this.cur) this.monter(i);
    if (i < 0 || !this.mots.length) return;
    const { duree, ecart } = rythme(this.mots.length, pg.d / v), ecoule = (t - pg.t) / v;
    this.mots.forEach((w, k) => {
      let dep = k * ecart;
      if (w.m.t !== undefined) dep = borne((w.m.t - pg.t) / v, 0, Math.max(0, pg.d / v - duree));
      const p = borne((ecoule - dep) / duree);
      if (p === w.p) return;
      w.p = p;
      const n = w.cibles.length, pas = n > 1 ? .6 / (n - 1) : 0;
      w.cibles.forEach((c, j) => this.fx.fn(c.style, n > 1 ? borne((p - j * pas) / .4) : p, this.style.force, n > 1 ? j : k));
    });
  }
}
