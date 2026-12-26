// Lecture : fichiers et flux passent par <audio>, YouTube et TikTok par leur lecteur officiel.
export const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const PLAT = { basses: 0, mediums: 0, aigus: 0, vitesse: 1, hauteur: true };
const plat = e => !e.basses && !e.mediums && !e.aigus;

// Même chaîne pour l'écoute en direct et pour le rendu « écran verrouillé ».
function chaine(ctx, entree, sortie) {
  const n = {
    marge: ctx.createGain(), b: ctx.createBiquadFilter(), m: ctx.createBiquadFilter(), a: ctx.createBiquadFilter(),
    limite: ctx.createDynamicsCompressor(),
  };
  n.b.type = 'lowshelf'; n.b.frequency.value = 160;
  n.m.type = 'peaking'; n.m.frequency.value = 1100; n.m.Q.value = .7;
  n.a.type = 'highshelf'; n.a.frequency.value = 4500;
  n.limite.threshold.value = -2; n.limite.knee.value = 0; n.limite.ratio.value = 20;
  n.limite.attack.value = .003; n.limite.release.value = .15;
  entree.connect(n.marge).connect(n.b).connect(n.m).connect(n.a);
  let etat;
  n.regler = (e, net) => {
    const t = ctx.currentTime;
    const mettre = (p, v) => net ? (p.value = v) : p.setTargetAtTime(v, t, .02);
    mettre(n.b.gain, e.basses); mettre(n.m.gain, e.mediums); mettre(n.a.gain, e.aigus);
    // on baisse un peu l'ensemble quand on pousse, sinon ça sature
    mettre(n.marge.gain, 10 ** (-Math.max(0, e.basses, e.mediums, e.aigus) * .45 / 20));
    if (etat === plat(e)) return;
    etat = plat(e);
    n.a.disconnect(); n.limite.disconnect();
    if (etat) n.a.connect(sortie); else n.a.connect(n.limite).connect(sortie);
  };
  return n;
}

function wav(buf) {
  const n = buf.length, c = Math.min(2, buf.numberOfChannels), v = new DataView(new ArrayBuffer(44 + n * c * 2));
  const mot = (o, s) => [...s].forEach((x, i) => v.setUint8(o + i, x.charCodeAt(0)));
  mot(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); mot(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, buf.sampleRate, true);
  v.setUint32(28, buf.sampleRate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true);
  mot(36, 'data'); v.setUint32(40, n * c * 2, true);
  const pcm = new Int16Array(v.buffer, 44);
  for (let k = 0; k < c; k++) {
    const d = buf.getChannelData(k);
    for (let i = 0, j = k; i < n; i++, j += c) pcm[j] = Math.max(-1, Math.min(1, d[i])) * 32767;
  }
  return new Blob([v.buffer], { type: 'audio/wav' });
}
async function cuire(blob, eq) {
  const son = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await blob.arrayBuffer());
  const off = new OfflineAudioContext(son.numberOfChannels, son.length, son.sampleRate);
  const s = off.createBufferSource(); s.buffer = son;
  chaine(off, s, off.destination).regler(eq, true);
  s.start();
  return wav(await off.startRendering());
}

let apiYT;
const chargerYT = () => apiYT ??= new Promise((ok, ko) => {
  window.onYouTubeIframeAPIReady = () => ok(window.YT);
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { apiYT = null; s.remove(); ko(new Error('YouTube ne répond pas. Vérifie ta connexion.')); };
  document.head.append(s);
});

export class Moteur extends EventTarget {
  /** video : élément où placer les lecteurs YouTube et TikTok */
  constructor(video) {
    super();
    this.video = video;
    this.type = null; this.joue = false; this.dur = 0; this.eq = { ...PLAT }; this.jeton = 0;
    // iPhone : le son traité en direct se coupe quand l'écran se verrouille. On garde donc
    // un lecteur simple (a) et un lecteur avec égaliseur (b), et on prépare une version
    // déjà égalisée du fichier pour le lecteur simple.
    this.verrou = iOS;
    this.a = this.lecteur(); this.b = this.lecteur();
    this.el = this.a;
    this.cuits = new Map();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.verrou && this.joue && this.type === 'el' && this.el === this.b) this.passer(this.a, this.src);
    });
  }
  dire(t, d) { this.dispatchEvent(new CustomEvent(t, { detail: d })); }
  lecteur() {
    const el = new Audio();
    el.crossOrigin = 'anonymous'; el.preload = 'auto';
    const si = (ev, fn) => el.addEventListener(ev, () => this.type === 'el' && el === this.el && !this.bascule && fn());
    si('play', () => this.etat(true)); si('pause', () => this.etat(false));
    si('loadedmetadata', () => { this.dur = isFinite(el.duration) ? el.duration : this.dur; this.dire('duree'); });
    si('ended', () => { this.etat(false); this.dire('fin'); });
    si('error', () => el.getAttribute('src') && this.dire('erreur', navigator.onLine || el.src.startsWith('blob:') ? 'Ce fichier ne se lit pas : il est abîmé ou dans un format non pris en charge.' : 'Pas de connexion : cette musique a besoin d’internet.'));
    return el;
  }
  etat(j) { if (j !== this.joue) { this.joue = j; this.dire('etat'); } }

  graphe() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ch = chaine(this.ctx, this.ctx.createMediaElementSource(this.b), this.ctx.destination);
    this.ch.regler(this.eq, true);
  }
  // Au premier toucher : l'iPhone n'autorise ensuite que les lecteurs déjà lancés une fois à la main.
  deverrouiller() {
    const vide = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
    if (iOS) this.graphe();
    for (const el of [this.a, this.b]) if (!el.getAttribute('src')) { el.src = vide; el.play().then(() => el.src === vide && el.pause(), () => {}); }
  }
  reveiller() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }

  arreter() {
    this.jeton++;
    this.a.pause(); this.b.pause();
    clearTimeout(this.cuisson);
    // On garde le lecteur YouTube d'une chanson à l'autre : l'iPhone ne laisse enchaîner que celui déjà touché.
    if (this.yt) { this.ytActif = 0; if (this.ytPret) this.yt.pauseVideo(); }
    else this.video.replaceChildren();
    if (this.surTT) { removeEventListener('message', this.surTT); this.surTT = null; }
    this.etat(false); this.temps0 = 0;
  }

  // source : { type:'el', src, blob, cle } | { type:'youtube'|'tiktok', ref }
  async charger(source, { eq, a = 0, jouer = true, dur = 0 }) {
    this.arreter();
    const j = this.jeton;
    this.type = source.type; this.eq = { ...PLAT, ...eq }; this.dur = dur;
    if (source.type !== 'youtube' && this.yt) { if (this.ytPret) this.yt.destroy(); this.yt = null; this.ytPret = false; this.video.replaceChildren(); }
    if (source.type === 'youtube') return this.chargerYouTube(source.ref, a, jouer, j);
    if (source.type === 'tiktok') return this.chargerTikTok(source.ref, a, jouer);
    if (this.url) URL.revokeObjectURL(this.url);
    this.blob = source.blob; this.cle = source.cle;
    this.url = source.blob ? URL.createObjectURL(source.blob) : null;
    this.src = this.url || source.src;
    let el = this.a, src = this.src;
    if (!this.verrou) el = this.b;
    else if (!plat(this.eq)) {
      const c = this.cuits.get(this.cleCuite());
      if (c) src = c; else if (!document.hidden) el = this.b;
    }
    if (el === this.b) { this.graphe(); this.ch.regler(this.eq, true); }
    this.el = el;
    el.src = src;
    this.appliquerVitesse();
    if (a) el.currentTime = a;
    if (jouer) { this.reveiller(); await el.play().catch(e => { if (e.name === 'NotAllowedError') this.etat(false); }); }
    if (this.verrou && el === this.b) this.programmerCuisson();
  }

  appliquerVitesse() {
    const v = this.eq.vitesse;
    for (const el of [this.a, this.b]) {
      el.preservesPitch = el.webkitPreservesPitch = this.eq.hauteur;
      el.defaultPlaybackRate = v; el.playbackRate = v;
    }
    this.yt?.setPlaybackRate?.(v);
  }
  regler(eq) {
    this.eq = { ...PLAT, ...eq };
    this.appliquerVitesse();
    if (this.type !== 'el') return;
    if (this.verrou) {
      clearTimeout(this.cuisson);
      if (plat(this.eq)) { if (this.ch) this.ch.regler(this.eq); if (this.el === this.a && this.a.src !== this.src) this.passer(this.a, this.src); return; }
      this.graphe();
      if (this.el === this.a) this.passer(this.b, this.src);
      this.programmerCuisson();
    }
    this.ch?.regler(this.eq);
  }

  // --- iPhone, écran verrouillé ---
  cleCuite(cle = this.cle, e = this.eq) { return [cle, e.basses, e.mediums, e.aigus].join('|'); }
  async preparer(blob, cle, eq) {
    if (!this.verrou || !blob || plat(eq) || blob.size > 25e6) return null;
    const k = this.cleCuite(cle, eq);
    if (!this.cuits.has(k)) {
      const url = URL.createObjectURL(await cuire(blob, eq));
      this.cuits.set(k, url);
      while (this.cuits.size > 3) {
        const [v, u] = [...this.cuits].find(([, u]) => u !== this.a.src) || [];
        if (!v) break;
        URL.revokeObjectURL(u); this.cuits.delete(v);
      }
    }
    return this.cuits.get(k);
  }
  programmerCuisson() {
    clearTimeout(this.cuisson);
    const j = this.jeton;
    this.cuisson = setTimeout(async () => {
      const k = this.cleCuite();
      try {
        const url = await this.preparer(this.blob, this.cle, this.eq);
        if (url && j === this.jeton && k === this.cleCuite()) await this.passer(this.a, url);
      } catch { /* trop long ou format refusé : on reste sur l'égaliseur en direct */ }
      this.dire('cuit');
    }, 900);
  }
  async passer(vers, src) {
    const de = this.el, joue = !de.paused, j = this.jeton, n = this.nPasse = (this.nPasse || 0) + 1;
    if (vers === this.b) { this.graphe(); this.reveiller(); }
    if (vers === de) { // même lecteur, autre version du fichier
      const t = de.currentTime; this.bascule = true;
      de.src = src; this.appliquerVitesse(); de.currentTime = t;
      if (joue) await de.play().catch(() => {});
      this.bascule = false; this.etat(!de.paused);
      return;
    }
    if (vers.src !== src) vers.src = src;
    this.appliquerVitesse();
    vers.currentTime = de.currentTime;
    if (joue) { vers.muted = true; await vers.play().catch(() => {}); }
    if (j !== this.jeton || n !== this.nPasse) { vers.muted = false; if (vers !== this.el) vers.pause(); return; }
    vers.currentTime = de.currentTime;
    vers.muted = false;
    this.el = vers;
    de.pause();
    this.etat(!vers.paused);
  }

  // --- YouTube ---
  async chargerYouTube(id, a, jouer, j) {
    let YT;
    try { YT = await chargerYT(); } catch (e) { if (j === this.jeton) this.dire('erreur', e.message); return; }
    if (j !== this.jeton) return;
    this.ytActif = j; this.voulu = { id, a, jouer };
    if (this.yt) { if (this.ytPret) this.lancerYT(); return; }
    const d = document.createElement('div');
    this.video.replaceChildren(d);
    this.yt = new YT.Player(d, {
      videoId: id, width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, autoplay: jouer ? 1 : 0, start: Math.floor(a) },
      events: {
        onReady: () => {
          this.ytPret = true;
          if (this.ytActif !== this.jeton) return;
          if (this.voulu.id !== id) return this.lancerYT();
          this.appliquerVitesse(); this.dur = this.yt.getDuration() || this.dur; this.dire('duree');
          if (this.voulu.jouer) this.yt.playVideo();
        },
        onStateChange: e => {
          if (this.ytActif !== this.jeton) return;
          if (e.data === 0) { this.etat(false); this.dire('fin'); }
          else if (e.data === 1) { this.etat(true); this.dur = this.yt.getDuration(); this.dire('duree'); this.appliquerVitesse(); }
          else if (e.data === 2) this.etat(false);
        },
        onError: e => { if (this.ytActif === this.jeton) { this.refus = [5, 100, 101, 150, 153].includes(e.data); this.dire('erreur', e.data === 101 || e.data === 150
          ? 'Le propriétaire de cette vidéo interdit la lecture hors de YouTube. Essaie un autre lien ou un fichier.'
          : 'YouTube ne peut pas lire cette vidéo.'); this.refus = false; } },
      },
    });
  }

  lancerYT() {
    const { id, a, jouer } = this.voulu, v = { videoId: id, startSeconds: a };
    if (jouer) this.yt.loadVideoById(v); else this.yt.cueVideoById(v);
    this.appliquerVitesse();
  }

  // --- TikTok ---
  chargerTikTok(id, a, jouer) {
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media; fullscreen'; f.title = 'Lecteur TikTok';
    f.src = `https://www.tiktok.com/player/v1/${id}?controls=1&music_info=1&description=0&rel=0&autoplay=${jouer ? 1 : 0}`;
    this.ttT = a;
    this.surTT = e => {
      if (e.source !== f.contentWindow) return;
      let m = e.data;
      if (typeof m === 'string') try { m = JSON.parse(m); } catch { return; }
      if (!m?.['x-tiktok-player']) return;
      const v = m.value;
      if (m.type === 'onPlayerReady') { if (a) this.tt('seekTo', a); if (jouer) { this.tt('unMute'); this.tt('play'); } }
      else if (m.type === 'onCurrentTime') { this.ttT = v.currentTime; this.ttPerf = performance.now(); if (v.duration && v.duration !== this.dur) { this.dur = v.duration; this.dire('duree'); } }
      else if (m.type === 'onStateChange') { if (v === 0) { this.etat(false); this.dire('fin'); } else if (v === 1 || v === 2) this.etat(v === 1); }
      else if (m.type === 'onError' || m.type === 'onPlayerError') this.dire('erreur', 'TikTok ne peut pas lire cette vidéo : elle est privée, supprimée ou bloquée ici.');
    };
    addEventListener('message', this.surTT);
    this.video.replaceChildren(f);
    this.ttCadre = f;
  }
  tt(type, value) { this.ttCadre?.contentWindow?.postMessage({ type, value, 'x-tiktok-player': true }, 'https://www.tiktok.com'); }

  // --- commandes communes ---
  jouer() {
    if (this.type === 'el') { this.reveiller(); return this.el.play().catch(() => {}); }
    if (this.type === 'youtube') this.yt?.playVideo?.(); else this.tt('play');
  }
  pause() {
    if (this.type === 'el') this.el.pause();
    else if (this.type === 'youtube') this.yt?.pauseVideo?.(); else this.tt('pause');
  }
  aller(t) {
    t = Math.max(0, Math.min(t, this.dur ? this.dur - .05 : t));
    if (this.type === 'el') this.el.currentTime = t;
    else if (this.type === 'youtube') this.yt?.seekTo?.(t, true);
    else { this.ttT = t; this.ttPerf = performance.now(); this.tt('seekTo', t); }
    this.lisse = null;
  }
  get brut() {
    if (this.type === 'el') return this.el.currentTime;
    if (this.type === 'youtube') return this.yt?.getCurrentTime?.() || 0;
    return this.ttT || 0;
  }
  get vitesse() { return this.type === 'tiktok' ? 1 : this.eq.vitesse; }
  // Les lecteurs n'actualisent leur heure que par à-coups : on lisse entre deux.
  get temps() {
    const b = this.brut, n = performance.now(), l = this.lisse;
    if (!this.joue) { this.lisse = null; return b; }
    if (!l || l.b !== b) {
      const est = l ? l.t + (n - l.n) / 1000 * this.vitesse : b;
      this.lisse = { b, n, t: Math.abs(est - b) < .3 && l ? est + (b - est) * .15 : b };
      return this.lisse.t;
    }
    return Math.min(l.t + (n - l.n) / 1000 * this.vitesse, b + 1.2);
  }
  set volume(v) { this.a.volume = this.b.volume = v; this.yt?.setVolume?.(v * 100); }
}
