import { db } from './db.js';
import { ic } from './icones.js';
import { lireTags } from './tags.js';
import { lireLRC, texteDe } from './lrc.js';
import { Moteur, PLAT, iOS } from './audio.js';
import { Scene, POLICES, EFFETS, FORCES, calme } from './paroles.js';
import { chercherAudius, chercherDeezer, topDeezer, extraitDeezer, fluxAudius, fichierAudius, analyserLien, lirePlaylist, trouverYouTube, trouverParoles, verifierCle, norm, PAR_PAGE } from './catalogue.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mmss = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const octets = n => n > 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' Go' : Math.max(1, Math.round(n / 1e6)) + ' Mo';
const signe = v => (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',');
const neuf = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const essai = window.top !== window;           // affichée dans une autre page : pas de hors ligne ni de réseau
const STYLE = { police: 'space', effet: 'montee', force: 1, taille: 25, animer: false };

const S = {
  pistes: new Map(), listes: [], vue: 'musique', liste: null, filtre: 'tout', tri: 'recent', q: '', res: {}, ctx: {},
  file: [], origine: null, idx: -1, alea: false, rep: 'non', eq: { ...PLAT }, style: { ...STYLE }, volume: 1,
  volet: 'lecture', pos: 0, attente: true, cleYT: '',
};
const passagers = new Map();                    // résultats de recherche pas encore ajoutés
const piste = id => S.pistes.get(id) || passagers.get(id);
const cours = () => piste(S.file[S.idx]);
const eqDe = t => t?.eq || S.eq;
const styleDe = t => t?.style || S.style;
const enLigne = t => t.kind !== 'file';
const moteur = new Moteur($('video'));
window.baladeur = { S, moteur };

/* ---------- enregistrement ---------- */
const attentes = new Map();
function plusTard(cle, fn, ms = 350) { clearTimeout(attentes.get(cle)); attentes.set(cle, setTimeout(fn, ms)); }
const garder = t => S.pistes.has(t.id) && plusTard(t.id, () => db.ecrire('tracks', t).catch(panne));
const garderTout = () => plusTard('reglages', () => {
  const { eq, style, tri, alea, rep, volume, origine, cleYT } = S, bons = a => a?.filter(id => S.pistes.has(id));
  const c = cours();
  db.ecrire('kv', { eq, style, tri, alea, rep, volume, cleYT, origine: bons(origine), file: bons(S.file), cours: c?.id, pos: moteur.type ? moteur.brut : S.pos }, 'reglages').catch(() => {});
});
function panne(e) {
  annoncer(e?.name === 'QuotaExceededError' ? 'Plus de place sur l’appareil : supprime quelques musiques.' : 'L’enregistrement a échoué. Vérifie la place libre et que tu n’es pas en navigation privée.');
}

/* ---------- pochettes ---------- */
const hache = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const TEINTES = [['#e6ff4f', '#2a0a18', '#ff5c93'], ['#8fc9ff', '#12284a', '#fff27a'], ['#ff7d4d', '#3a0d12', '#ffd9e2'], ['#f7ecdf', '#a80f45', '#2a0a18'], ['#ffc4d3', '#7d1240', '#e6ff4f'], ['#3f9f97', '#f7ecdf', '#ff7d4d']];
const teinte = t => TEINTES[hache(t.title + t.artist) % TEINTES.length];
function dessinee(t) {
  const [a, b, c] = teinte(t), v = (hache(t.artist + t.title) >>> 7) % 4;
  const f = [
    `<circle cx="66" cy="66" r="52" fill="${b}"/><circle cx="66" cy="66" r="18" fill="${c}"/>`,
    `<path d="M0 100V62h100v38zM0 46V34h100v12zM0 22v-7h100v7z" fill="${b}"/><circle cx="70" cy="34" r="19" fill="${c}"/>`,
    `<path d="M0 0a100 100 0 0 1 100 100H66A66 66 0 0 0 0 34z" fill="${b}"/><path d="M0 60a40 40 0 0 1 40 40H0z" fill="${c}"/>`,
    `<path d="M50 0h50v50a50 50 0 0 1-50-50zM0 50a50 50 0 0 1 50 50H0z" fill="${b}"/><circle cx="50" cy="50" r="14" fill="${c}"/>`][v];
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 100 100"><rect width="100" height="100" fill="${a}"/>${f}</svg>`);
}
const urls = new WeakMap();
function image(t) {
  if (t.cover) { if (!urls.has(t.cover)) urls.set(t.cover, URL.createObjectURL(t.cover)); return urls.get(t.cover); }
  return t.coverUrl || dessinee(t);
}
document.addEventListener('error', e => {        // image distante absente : on dessine la pochette
  const t = e.target.dataset?.poch && piste(e.target.dataset.poch);
  if (t && !e.target.src.startsWith('data:')) e.target.src = dessinee(t);
}, true);
const vignette = t => `<img alt="" loading="lazy" data-poch="${esc(t.id)}" src="${esc(image(t))}">`;

function cassette(t) {
  const [a, b] = t ? teinte(t) : ['#ffc4d3', '#7d1240'], nom = t ? t.title : 'Face A', court = nom.length > 25 ? nom.slice(0, 24).trim() + '…' : nom;
  const moyeu = `<circle r="15" fill="#fff6ee"/><circle r="9" fill="#1f0711"/>${[0, 60, 120, 180, 240, 300].map(r => `<rect x="-1.600" y="-10" width="3.200" height="5" fill="#fff6ee" transform="rotate(${r})"/>`).join('')}<rect x="-1.500" y="-14" width="3" height="3.500" fill="${b}"/>`;
  return `<svg viewBox="0 0 320 204" role="img" aria-label="Cassette : ${esc(nom)}"><defs><clipPath id="ce"><rect x="18" y="14" width="284" height="132" rx="9"/></clipPath><clipPath id="cf"><rect x="66" y="70" width="188" height="62" rx="31"/></clipPath></defs>
<rect width="320" height="204" rx="16" fill="${a}"/><path d="M0 158h320v30a16 16 0 0 1-16 16H16a16 16 0 0 1-16-16z" fill="${b}" opacity=".16"/>
<g clip-path="url(#ce)"><rect x="18" y="14" width="284" height="132" fill="${b}"/>${t ? `<image href="${esc(image(t))}" x="18" y="14" width="284" height="132" preserveAspectRatio="xMidYMid slice"/>` : ''}</g>
<rect x="28" y="23" width="264" height="34" rx="5" fill="#fff6ee"/><path d="M38 50h244" stroke="#2a0a18" stroke-opacity=".22"/><text x="40" y="47" font-family="Caveat Brush,cursive" font-size="24" fill="#2a0a18">${esc(court)}</text>
<rect x="66" y="70" width="188" height="62" rx="31" fill="#1f0711"/><g clip-path="url(#cf)"><circle id="bg" cx="100" cy="101" r="46" fill="#6b4334"/><circle id="bd" cx="220" cy="101" r="18" fill="#6b4334"/></g>
<rect x="136" y="82" width="48" height="38" rx="5" fill="#fff6ee" fill-opacity=".16"/><path d="M145 114v-6M153 114v-6M160 114v-10M167 114v-6M175 114v-6" stroke="#fff6ee" stroke-width="1.500"/>
<g transform="translate(100 101)"><g id="mg">${moyeu}</g></g><g transform="translate(220 101)"><g id="md">${moyeu}</g></g>
<path d="M66 204l13-42h162l13 42z" fill="${b}"/><circle cx="104" cy="186" r="6" fill="${a}"/><circle cx="216" cy="186" r="6" fill="${a}"/><circle cx="138" cy="190" r="4" fill="${a}"/><circle cx="182" cy="190" r="4" fill="${a}"/>
${[[11, 11], [309, 11], [11, 193], [309, 193]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${b}" opacity=".55"/>`).join('')}</svg>`;
}
let angG = 0, angD = 0;
function tourner(part, dt) {
  const g = $('bg'); if (!g) return;
  const r0 = 18, r1 = 46, r = x => Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * x), rg = r(1 - part), rd = r(part);
  g.setAttribute('r', rg.toFixed(2)); $('bd').setAttribute('r', rd.toFixed(2));
  angG -= dt * moteur.vitesse * 2900 / rg; angD -= dt * moteur.vitesse * 2900 / rd;
  $('mg').setAttribute('transform', `rotate(${(angG % 360).toFixed(1)})`); $('md').setAttribute('transform', `rotate(${(angD % 360).toFixed(1)})`);
}

/* ---------- messages ---------- */
let finAnnonce;
function annoncer(txt, bouton, fn) {
  const a = $('annonce'); clearTimeout(finAnnonce);
  a.innerHTML = `<span>${esc(txt)}</span>${bouton ? `<button id="btn-annonce">${esc(bouton)}</button>` : ''}`;
  try { a.hidePopover(); a.showPopover(); } catch { /* vieux navigateur : reste visible dans la page */ }
  if (bouton) $('btn-annonce').onclick = () => { try { a.hidePopover(); } catch { a.innerHTML = ''; } fn(); };
  finAnnonce = setTimeout(() => { try { a.hidePopover(); } catch { a.innerHTML = ''; } }, bouton ? 8000 : 4500);
}

/* ---------- lecture ---------- */
const lisible = t => t && (navigator.onLine || !enLigne(t));
function jouerListe(ids, id) {
  S.origine = null;
  S.file = [...ids]; S.idx = id === undefined ? 0 : S.file.indexOf(id);
  if (S.alea) melanger(id === undefined);
  changer();
}
function melanger(tout) {
  S.origine = [...S.file];
  const tete = tout ? [] : [S.file[S.idx]], reste = S.file.filter((_, i) => tout || i !== S.idx);
  for (let i = reste.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [reste[i], reste[j]] = [reste[j], reste[i]]; }
  S.file = [...tete, ...reste]; S.idx = 0;
}
function changer(jouer = true) { S.pos = 0; rendreCours(); charger(jouer); }
let nCharge = 0, tampon;
const blobDe = async id => tampon?.id === id ? tampon.blob : db.lire('blobs', id);
async function charger(jouer = true, a = 0) {
  const t = cours(), n = ++nCharge;
  if (!t) return;
  moteur.arreter(); S.attente = false;
  if (!lisible(t)) { S.attente = true; annoncer(`« ${t.title} » a besoin d’internet. Ajoute le fichier MP3 pour l’écouter partout.`); return; }
  let source;
  try {
    if (entiere(t)) {
      $('source').textContent = 'Recherche sur YouTube…';   // chanson du catalogue : on cherche sa vidéo YouTube, une seule fois
      try {
        const ids = await trouverYouTube(t, S.cleYT);
        if (!ids.length) t.introuvable = true, garder(t);
        if (!ids.length) throw new Error(`YouTube n’a pas « ${t.title} » en entier. Voici l’extrait.`);
        Object.assign(t, { kind: 'youtube', ref: ids[0], alt: ids.slice(1) }); garder(t);
      } catch (e) { if (n === nCharge) annoncer(e.message); }
      if (n !== nCharge) return;
      $('source').textContent = 'Extrait de 30 s';
      if (t.kind === 'youtube' || t.introuvable) { rendreCours(); if (S.vue === 'recherche') rendreRes(); else rendreVue(); }
    }
    if (t.kind === 'file') {
      const blob = await blobDe(t.id);
      if (!blob) throw new Error('Le fichier de cette musique a disparu de l’appareil. Ajoute-le à nouveau.');
      source = { type: 'el', blob, cle: t.id };
    } else if (t.kind === 'audius') source = { type: 'el', src: fluxAudius(t.ref) };
    else if (t.kind === 'extrait') source = { type: 'el', src: await extraitDeezer(t.ref).catch(() => { throw new Error('L’extrait ne répond pas. Réessaie dans un instant.'); }) };
    else source = { type: t.kind, ref: t.ref };
  } catch (e) { if (n === nCharge) { S.attente = true; annoncer(e.message); } return; }
  if (n !== nCharge) return;
  moteur.charger(source, { eq: eqDe(t), a, jouer, dur: t.kind === 'extrait' ? 30 : t.dur });
  garderTout();
  const s = piste(S.file[S.idx + 1]);            // la suivante est prête d'avance, utile écran éteint
  if (s?.kind === 'file') db.lire('blobs', s.id).then(blob => { tampon = { id: s.id, blob }; if (moteur.verrou) setTimeout(() => n === nCharge && moteur.preparer(blob, s.id, eqDe(s)).catch(() => {}), 6000); }, () => {});
}
function lecture() {
  if (!cours()) { const l = visibles(); if (l.length) jouerListe(l.map(t => t.id)); else dialogSource(); return; }
  if (S.attente) charger(true, S.pos); else if (moteur.joue) moteur.pause(); else moteur.jouer();
}
function decaler(d, auto) {
  const n = S.file.length; let i = S.idx;
  if (d < 0 && moteur.temps > 3) return moteur.aller(0);
  for (let k = 0; k < n; k++) {
    i += d;
    if (i >= n) { if (auto && S.rep !== 'tout') return; i = 0; }
    if (i < 0) i = S.rep === 'tout' ? n - 1 : 0;
    if (lisible(piste(S.file[i]))) { S.idx = i; return changer(); }
  }
  annoncer('Sans internet, seules les musiques « hors ligne » se lisent.');
}
moteur.addEventListener('fin', () => { if (S.rep === 'une') { moteur.aller(0); moteur.jouer(); } else decaler(1, true); });
moteur.addEventListener('erreur', e => {
  const t = cours();
  if (moteur.refus && t?.alt?.length) { t.ref = t.alt.shift(); garder(t); return charger(true); }   // vidéo bloquée : la suivante
  annoncer(essai && moteur.type !== 'el' ? 'YouTube et TikTok sont bloqués dans cet aperçu. Ils marchent dans l’appli installée.' : e.detail);
});
moteur.addEventListener('etat', etat);
moteur.addEventListener('duree', () => {
  const t = cours();
  if (t && t.kind !== 'extrait' && moteur.dur && Math.abs((t.dur || 0) - moteur.dur) > 1) { t.dur = moteur.dur; garder(t); }
  $('t-total').textContent = mmss(moteur.dur); session(); chercherParoles(t);
});
const essayees = new Set(), enRecherche = new Set();
async function chercherParoles(t, force) {
  if (!t || t.lrc || t.kind === 'extrait' || !t.artist || essai || !navigator.onLine || enRecherche.has(t.id) || (!force && (t.sansParoles || essayees.has(t.id)))) return;
  essayees.add(t.id); enRecherche.add(t.id);
  const montrer = () => cours() === t && ['lecture', 'style'].includes(S.volet) && rendreDeck();
  montrer();
  let r;
  try { r = await trouverParoles({ title: t.title, artist: t.artist, dur: cours() === t ? moteur.dur : t.dur }); } catch { essayees.delete(t.id); }
  enRecherche.delete(t.id);
  if (r && !t.lrc) {
    t.lrc = r.lrc; t.decal = 0; t.sansParoles = false; garder(t);
    if (r.ecart > 4 && cours() === t) annoncer('Paroles trouvées pour une version un peu différente. Si elles sont décalées, règle « Synchro » dans l’onglet Paroles.');
  } else if (force && !t.lrc) annoncer('Pas de paroles synchronisées pour cette chanson.');
  montrer();
}
const sansParoles = t => enRecherche.has(t.id) ? '<p class="doux">Recherche des paroles…</p>'
  : `<p class="doux">${essayees.has(t.id) ? 'Pas de paroles trouvées pour cette chanson' : 'Pas encore de paroles'}</p><div class="rangee"><button class="b" data-act="importer-lrc" data-id="${esc(t.id)}">Importer un .lrc</button>${t.artist && !essai ? `<button class="b" data-act="chercher-lrc" data-id="${esc(t.id)}">Chercher</button>` : ''}</div>`;
function etat() {
  const j = moteur.joue;
  for (const b of document.querySelectorAll('[data-act=lecture]')) { b.innerHTML = j ? ic.pause : ic.lecture; b.setAttribute('aria-label', j ? 'Pause' : 'Lecture'); }
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = j ? 'playing' : 'paused';
  session(); garderTout();
}
let fiche;
async function session() {
  if (!('mediaSession' in navigator)) return;
  const t = cours(), m = navigator.mediaSession;
  if (!t) return;
  if (fiche !== t.id + t.title + t.artist) {
    fiche = t.id + t.title + t.artist;
    const meta = { title: t.title, artist: t.artist, album: t.album || 'Baladeur' };
    m.metadata = new MediaMetadata(meta);
    const src = await png(image(t)).catch(() => png(dessinee(t))).catch(() => null);
    if (src && cours() === t) m.metadata = new MediaMetadata({ ...meta, artwork: [{ src, sizes: '512x512', type: 'image/png' }] });
  }
  try { if (moteur.dur) m.setPositionState({ duration: moteur.dur, position: Math.min(moteur.brut, moteur.dur), playbackRate: moteur.vitesse }); } catch { /* durée pas encore connue */ }
}
function png(src) {
  return new Promise((ok, ko) => {
    const i = new Image(); i.crossOrigin = 'anonymous'; i.onerror = ko;
    i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 512; const k = Math.max(512 / i.width, 512 / i.height); c.getContext('2d').drawImage(i, (512 - i.width * k) / 2, (512 - i.height * k) / 2, i.width * k, i.height * k); try { ok(c.toDataURL('image/png')); } catch (e) { ko(e); } };
    i.src = src;
  });
}
if ('mediaSession' in navigator) for (const [a, f] of Object.entries({ play: lecture, pause: () => moteur.pause(), previoustrack: () => decaler(-1), nexttrack: () => decaler(1), seekto: d => moteur.aller(d.seekTime) }))
  try { navigator.mediaSession.setActionHandler(a, f); } catch { /* action inconnue ici */ }

/* ---------- vues ---------- */
const entiere = t => t.kind === 'extrait' && !t.introuvable && S.cleYT && !essai;      // extrait que YouTube peut donner en entier
const sourceDe = t => entiere(t) ? 'en entier' : SOURCES[t.kind];
const SOURCES = { file: 'hors ligne', youtube: 'YouTube', tiktok: 'TikTok', audius: 'Audius', extrait: 'extrait 30 s' };
function ligne(t, ctx) {
  const dedans = S.pistes.has(t.id);
  const droite = !dedans ? `<button class="rond" data-act="prendre" data-id="${esc(t.id)}" aria-label="Ajouter ${esc(t.title)} à ma musique">${ic.plus}</button>`
    : (t.kind === 'extrait' && !entiere(t) ? `<button class="mince" data-act="source" data-id="${esc(t.id)}">Ajouter le son</button>` : '') + `<button class="rond" data-act="menu" data-id="${esc(t.id)}" aria-label="Options de ${esc(t.title)}">${ic.points}</button>`;
  return `<li class="ligne${cours()?.id === t.id ? ' cours' : ''}" data-l="${esc(t.id)}"><button class="corps" data-act="jouer" data-id="${esc(t.id)}" data-ctx="${ctx}">${vignette(t)}<span><strong>${esc(t.title)}</strong><small>${esc([t.artist, sourceDe(t)].filter(Boolean).join(' · '))}</small></span>${t.dur && !(dedans && t.kind === 'extrait') ? `<span class="duree">${mmss(t.dur)}</span>` : ''}</button>${droite}</li>`;
}
function lignes(l, ctx) { S.ctx[ctx] = l.map(t => t.id); return `<ul>${l.map(t => ligne(t, ctx)).join('')}</ul>`; }
const FILTRES = { tout: ['Tout', () => true], fav: ['Favoris', t => t.fav], hors: ['Hors ligne', t => t.kind === 'file'], afaire: ['À compléter', t => t.kind === 'extrait'] };
function visibles() {
  const l = [...S.pistes.values()].filter(FILTRES[S.filtre][1]);
  return S.tri === 'recent' ? l.sort((a, b) => b.added - a.added) : l.sort((a, b) => (S.tri === 'titre' ? 0 : (a.artist || 'zzz').localeCompare(b.artist || 'zzz', 'fr')) || a.title.localeCompare(b.title, 'fr'));
}
const total = l => { const m = Math.round(l.reduce((s, t) => s + (t.kind === 'extrait' && !entiere(t) ? 0 : t.dur || 0), 0) / 60); return `${l.length} ${l.length > 1 ? 'musiques' : 'musique'}${m ? `, ${m > 90 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`}` : ''}`; };

const VUES = {
  musique() {
    const l = visibles(), tout = S.pistes.size;
    return `${essai ? '<p class="essai">Aperçu : la recherche en ligne, YouTube, TikTok et le mode sans internet marchent seulement dans l’appli installée. Ne range pas toute ta musique ici.</p>' : ''}
<div class="entete"><div class="l1"><h1>Ma musique</h1><button class="b p" data-act="ajouter">${ic.plus}Ajouter</button></div>
<div class="puces">${Object.entries(FILTRES).map(([k, [n]]) => `<button class="puce" data-act="filtre" data-v="${k}" aria-pressed="${S.filtre === k}">${n}</button>`).join('')}</div></div>
${l.length ? `<div class="outils"><span class="doux">${total(l)}</span><select id="tri" aria-label="Trier"><option value="recent">Récentes</option><option value="titre">Par titre</option><option value="artiste">Par artiste</option></select></div>${lignes(l, 'musique')}`
    : `<div class="vide"><h2>${tout ? 'Rien dans ce filtre' : 'Ajoute ta première musique'}</h2><p class="doux">${tout ? 'Choisis « Tout » pour revoir ta musique.' : 'Un fichier MP3 ou MP4 marche partout, même en avion. Un lien YouTube ou TikTok marche avec internet.'}</p>${tout ? '' : `<button class="b" data-act="aller" data-v="recherche">Chercher une chanson</button>`}</div>`}`;
  },
  listes() {
    const L = S.listes.find(x => x.id === S.liste);
    if (L) {
      const l = L.ids.map(id => S.pistes.get(id)).filter(Boolean);
      return `<div class="entete"><div class="rangee"><button class="rond" data-act="liste" aria-label="Retour aux playlists" style="margin-left:-12px">${ic.retour}</button></div><div class="l1"><div><h1>${esc(L.nom)}</h1><p class="doux">${total(l)}</p></div></div>
<div class="rangee">${l.length ? `<button class="b p" data-act="lire-liste">${ic.lecture}Lire</button>` : ''}<button class="b" data-act="nommer-liste">Renommer</button><button class="b" data-act="suppr-liste">Supprimer</button></div></div>
${l.length ? lignes(l, 'liste') : '<p class="doux vide">Playlist vide. Dans « Ma musique », ouvre les options d’une musique puis « Ajouter à une playlist ».</p>'}`;
    }
    return `<div class="entete"><div class="l1"><h1>Playlists</h1><button class="b p" data-act="creer-liste">${ic.plus}Créer</button></div></div>
${S.listes.length ? `<div class="listes">${S.listes.map(x => { const l = x.ids.map(i => S.pistes.get(i)).filter(Boolean).slice(0, 2); return `<button data-act="liste" data-v="${esc(x.id)}"><span class="mosa${l.length < 2 ? ' une' : ''}">${l.map(vignette).join('') || ic.musique}</span><span><strong>${esc(x.nom)}</strong><small>${x.ids.length} ${x.ids.length > 1 ? 'musiques' : 'musique'}</small></span></button>`; }).join('')}</div>`
    : '<div class="vide"><h2>Pas encore de playlist</h2><p class="doux">Crées-en une, puis ajoute des musiques depuis leurs options.</p></div>'}`;
  },
  recherche: () => `<div class="entete"><h1>Recherche</h1><input type="search" id="q" placeholder="Titre ou artiste" aria-label="Titre ou artiste" autocomplete="off" enterkeyhint="search" value="${esc(S.q)}"></div><div id="res"></div>`,
  reglages: () => `<div class="entete"><h1>Réglages</h1></div>
<section class="reg"><h2>Chansons en entier</h2>${S.cleYT ? '<p class="doux">Activé : chaque chanson de la recherche se lit en entier, dans le lecteur YouTube.</p><div class="rangee"><button class="b" data-act="cle">Changer la clé</button><button class="b" data-act="oter-cle">Désactiver</button></div>'
    : '<p class="doux">Sans ça, la recherche donne des extraits de 30 s. Avec une clé YouTube gratuite, l’appli trouve et lit chaque chanson en entier.</p><div><button class="b p" data-act="cle">Activer</button></div>'}</section>
<section class="reg"><h2>Installer l’appli</h2>${installation()}</section>
<section class="reg"><h2>Ce qui marche sans internet</h2><table><tr><td></td><td>Sans internet</td><td>Basses, aigus</td><td>Vitesse</td></tr>
<tr><th>Fichier MP3, MP4</th><td>Oui</td><td>Oui</td><td>Oui</td></tr><tr><th>Audius</th><td>Non</td><td>Oui</td><td>Oui</td></tr><tr><th>Lien YouTube</th><td>Non</td><td>Non</td><td>Oui</td></tr><tr><th>Lien TikTok</th><td>Non</td><td>Non</td><td>Non</td></tr></table>
<p class="doux">YouTube et TikTok gardent leur son dans leur propre lecteur. Pour tout débloquer sur une musique, ajoute son fichier.</p></section>
<section class="reg"><h2>Réglages communs</h2><p class="doux">Pour toutes les musiques qui n’ont pas leur propre réglage.</p><div class="rangee"><button class="b" data-act="son-tous">Son et vitesse</button><button class="b" data-act="style-tous">Style des paroles</button></div></section>
<section class="reg"><h2>Paroles</h2><p class="doux">L’appli les cherche toute seule sur LRCLIB, une base ouverte remplie par ses utilisateurs, avec le titre et l’artiste. Sur une musique ajoutée, elles restent ensuite sur l’appareil. Tu peux aussi importer ton propre fichier .lrc.</p></section>
<section class="reg"><h2>Passer du PC au téléphone</h2><p class="doux">Chaque appareil garde sa propre musique. Exporte tout dans un fichier, envoie-le sur l’autre appareil, puis importe-le.</p><div class="rangee"><button class="b" data-act="exporter">Exporter</button><button class="b" data-act="importer">Importer</button></div></section>
<section class="reg"><h2>Place utilisée</h2><p class="doux" id="place">Calcul en cours</p></section>`,
};
let invite;
function installation() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return '<p class="doux">C’est fait : Baladeur est installé sur cet appareil.</p>';
  if (essai) return '<p class="doux">Impossible depuis cet aperçu : ouvre l’adresse de l’appli dans ton navigateur.</p>';
  if (invite) return '<p class="doux">Elle aura son icône et s’ouvrira sans internet.</p><div><button class="b p" data-act="installer">Installer</button></div>';
  return `<p class="doux">${iOS ? 'Dans Safari : bouton Partager, puis « Sur l’écran d’accueil ». Fais-le avant d’ajouter ta musique, sinon l’iPhone peut l’effacer au bout de quelques jours.' : 'Dans le menu de Chrome ou Edge, choisis « Installer » ou « Ajouter à l’écran d’accueil ».'}</p>`;
}
function rendreNav() {
  const N = [['musique', 'Musique'], ['listes', 'Playlists'], ['recherche', 'Recherche', 'chercher'], ['reglages', 'Réglages']];
  $('nav').innerHTML = '<div class="marque"><img src="icons/icone.svg" alt="">Baladeur</div>' + N.map(([k, n, i]) => `<button data-act="aller" data-v="${k}"${S.vue === k ? ' aria-current="page"' : ''}>${ic[i || k]}<span>${n}</span></button>`).join('') +
    (S.listes.length ? '<hr>' + S.listes.map(l => `<button class="nl" data-act="liste" data-v="${esc(l.id)}">${esc(l.nom)}</button>`).join('') : '');
}
function rendreVue(haut) {
  const v = $('vue'), y = v.scrollTop;
  v.innerHTML = VUES[S.vue]();
  v.scrollTop = haut ? 0 : y;
  if ($('tri')) $('tri').value = S.tri;
  if (S.vue === 'recherche') rendreRes();
  if (S.vue === 'reglages') place();
}
function aller(v) { S.vue = v; rendreNav(); rendreVue(true); if (v === 'recherche' && matchMedia('(min-width:1000px)').matches) $('q').focus(); }
async function place() {
  const e = await navigator.storage?.estimate?.().catch(() => null), sur = await navigator.storage?.persisted?.().catch(() => false);
  if ($('place') && e) $('place').textContent = `${octets(e.usage)} utilisés sur environ ${octets(e.quota)} possibles. ${sur ? 'Ta musique est protégée contre l’effacement automatique.' : 'Installe l’appli pour que l’appareil n’efface pas ta musique quand il manque de place.'}`;
}
function rendreRes() {
  const r = $('res'); if (!r) return;
  const q = norm(S.q), R = S.res;
  const activer = S.cleYT || essai ? '' : '<div class="rangee" style="margin:6px 0 10px"><button class="b p" data-act="cle">Avoir les chansons en entier</button></div>';
  if (!q) {
    if (essai || !navigator.onLine) { r.innerHTML = '<p class="doux">Cherche dans ta musique. Le catalogue en ligne demande l’appli installée et internet.</p>'; return; }
    if (S.top === undefined) { S.top = null; topDeezer().then(l => { l.forEach(t => passagers.has(t.id) || passagers.set(t.id, t)); S.top = l.map(t => t.id); }, () => { S.top = undefined; }).then(() => !norm(S.q) && S.top && rendreRes()); }
    r.innerHTML = `<section class="section" style="margin-top:0"><h2>Les plus écoutées en ce moment</h2><p class="doux">${S.cleYT ? 'En entier, dans le lecteur YouTube.' : 'Extraits de 30 s fournis par Deezer.'}</p>${activer}${S.top ? `<div class="rangee" style="margin-bottom:6px"><button class="b" data-act="tout-prendre" data-ctx="top">Tout ajouter</button><button class="b" data-act="playlist">Importer une playlist</button></div>${lignes(S.top.map(piste).filter(Boolean), 'top')}` : '<p>Chargement…</p>'}</section>`;
    return;
  }
  const mien = [...S.pistes.values()].filter(t => norm(`${t.title} ${t.artist} ${t.album || ''}`).includes(q));
  const bloc = (titre, note, l, ctx) => `<section class="section"><h2>${titre}</h2><p class="doux">${note}</p>${l === undefined ? '<p>Recherche…</p>' : l === null ? '<p>Pas de réponse. Vérifie ta connexion et réessaie.</p>' : l.length ? lignes(l, ctx) : '<p>Aucun résultat.</p>'}</section>`;
  const sauf = l => l && l.filter(t => !S.pistes.has(t.id));
  r.innerHTML = (mien.length ? `<section class="section" style="margin-top:0"><h2>Dans ma musique</h2>${lignes(mien, 'mien')}</section>` : '') +
    (essai || !navigator.onLine ? `<p class="doux section">${essai ? 'La recherche en ligne est bloquée dans cet aperçu.' : 'Tu es hors ligne : la recherche montre seulement ta musique.'}</p>`
      : bloc('Toutes les chansons', S.cleYT ? 'En entier, dans le lecteur YouTube.' : 'Extrait de 30 s fourni par Deezer. Ajoute la chanson, puis son fichier ou un lien.', sauf(R.deezer), 'deezer') + (R.deezer?.length ? activer : '') + (R.suite ? '<div class="rangee"><button class="b" data-act="plus-res">Voir plus de résultats</button></div>' : '') +
        bloc('En entier et gratuit', 'Morceaux publiés sur Audius par leurs artistes.', sauf(R.audius), 'audius'));
}
let nRech = 0;
const garderRes = l => l && l.map(t => { if (!passagers.has(t.id)) passagers.set(t.id, t); return passagers.get(t.id); });   // on garde la vidéo déjà trouvée
function chercher() {
  const q = S.q.trim(), n = ++nRech; S.res = {}; S.debut = 0; rendreRes();
  if (!q || essai || !navigator.onLine) return;
  plusTard('recherche', () => {
    if (n !== nRech) return;
    for (const [k, fn] of [['deezer', chercherDeezer], ['audius', chercherAudius]])
      fn(q).catch(() => null).then(l => { if (n !== nRech) return; S.res[k] = garderRes(l); if (k === 'deezer') S.res.suite = l?.length === PAR_PAGE; rendreRes(); });
  }, 450);
}

/* ---------- appareil ---------- */
let scene, scenePlein, apercus = [];
const videoIci = () => ['youtube', 'tiktok'].includes(cours()?.kind);
function rendreCours() {
  const t = cours();
  $('mini').hidden = !t;
  $('mini').innerHTML = t ? `<button class="corps" data-act="ouvrir-appareil" aria-label="Ouvrir le lecteur : ${esc(t.title)}">${vignette(t)}<span><strong>${esc(t.title)}</strong><small>${esc(t.artist || SOURCES[t.kind])}</small></span></button><button class="rond" data-act="lecture"></button><button class="rond" data-act="suivant" aria-label="Suivant">${ic.suivant}</button><i></i>` : '';
  $('titre').textContent = t?.title || 'Aucune musique'; $('artiste').textContent = t?.artist || (t ? 'Artiste inconnu' : 'Appuie sur lecture pour commencer');
  $('source').textContent = t ? { file: 'Marche sans internet', youtube: 'Depuis YouTube, internet requis', tiktok: 'Depuis TikTok, internet requis', audius: 'Depuis Audius, internet requis', extrait: entiere(t) ? 'Recherche sur YouTube' : 'Extrait de 30 s' }[t.kind] : 'Baladeur';
  $('btn-menu').style.visibility = $('btn-coeur').style.visibility = t && S.pistes.has(t.id) ? '' : 'hidden';
  $('btn-coeur').innerHTML = t?.fav ? ic.coeurP : ic.coeur; $('btn-coeur').setAttribute('aria-pressed', !!t?.fav);
  $('t-total').textContent = mmss(t?.kind === 'extrait' ? 30 : t?.dur);
  $('btn-alea').setAttribute('aria-pressed', S.alea); $('btn-rep').setAttribute('aria-pressed', S.rep !== 'non'); $('btn-rep').innerHTML = S.rep === 'une' ? ic.repeter1 : ic.repeter;
  $('btn-rep').setAttribute('aria-label', { non: 'Répéter', tout: 'Répéter tout', une: 'Répéter cette musique' }[S.rep]);
  const p = $('platine'); p.classList.toggle('video', videoIci()); p.innerHTML = videoIci() ? '' : cassette(t);
  document.querySelectorAll('.ligne').forEach(l => l.classList.toggle('cours', l.dataset.l === t?.id));
  rendreDeck(true); etat();
  if (!$('plein').hidden) { if (t?.lrc) ouvrirPlein(); else fermerPlein(); }
}
function rendreDeck(haut) {
  const t = cours(), d = $('deck'), y = d.scrollTop;
  $('appareil').dataset.volet = S.volet;
  $('volets').innerHTML = [['lecture', 'Lecture'], ['son', 'Son'], ['style', 'Paroles'], ['file', 'File']].map(([k, n]) => `<button role="tab" data-act="volet" data-v="${k}" aria-selected="${S.volet === k}">${n}</button>`).join('');
  scene?.fin(); scene = null; viderApercus(d);
  if (S.volet === 'son') d.innerHTML = panneauSon(t);
  else if (S.volet === 'style') { d.innerHTML = panneauStyle(t); animerStyle(d); }
  else if (S.volet === 'file') {
    const s = S.file.slice(S.idx + 1);
    d.innerHTML = `<div class="pan"><h3>À suivre</h3>${s.length ? `<ul>${s.slice(0, 100).map((id, i) => { const x = piste(id); return x ? `<li class="ligne"><button class="corps" data-act="sauter" data-v="${S.idx + 1 + i}">${vignette(x)}<span><strong>${esc(x.title)}</strong><small class="doux">${esc(x.artist)}</small></span></button><button class="rond" data-act="oter-file" data-v="${S.idx + 1 + i}" aria-label="Retirer ${esc(x.title)} de la file">${ic.croix}</button></li>` : ''; }).join('')}</ul>` : '<p class="doux">Rien après cette musique. Lance une playlist, ou choisis « Lire ensuite » dans les options d’une musique.</p>'}</div>`;
  } else if (!t) d.innerHTML = '';
  else if (t.kind === 'extrait') d.innerHTML = `<div class="sans"><p>Cette chanson n’est pas disponible en entier ici.<br>Ajoute son fichier, ou un lien YouTube ou TikTok.</p><button class="b p" data-act="source" data-id="${esc(t.id)}">Ajouter le son</button>${S.cleYT || essai ? '' : '<button class="b" data-act="cle">Avoir les chansons en entier</button>'}</div>`;
  else if (t.lrc) {
    d.innerHTML = `<div class="boite-paroles"><div id="scene"></div><button class="rond" data-act="plein" aria-label="Paroles en grand">${ic.grand}</button></div>`;
    scene = new Scene($('scene')); scene.regler(lireLRC(t.lrc), styleDe(t));
  } else d.innerHTML = `<div class="sans">${sansParoles(t)}</div>`;
  d.scrollTop = haut ? 0 : y;
}
function ouvrirPlein() {
  const t = cours(); if (!t?.lrc) return;
  $('plein').hidden = false; $('plein-titre').textContent = [t.title, t.artist].filter(Boolean).join(', ');
  scenePlein?.fin(); scenePlein = new Scene($('scene-plein'), { echelle: Math.min(2.6, Math.max(1.25, innerWidth / 480)) });
  scenePlein.regler(lireLRC(t.lrc), styleDe(t));
}
function fermerPlein() { $('plein').hidden = true; scenePlein?.fin(); scenePlein = null; }

/* ---------- son ---------- */
const PRESETS = { plat: ['Normal', {}], basses: ['Grosses basses', { basses: 8, aigus: 1 }], voix: ['Voix claire', { basses: -3, mediums: 4, aigus: 3 }], lent: ['Ralenti', { basses: 3, vitesse: .85, hauteur: false }], rapide: ['Accéléré', { aigus: 1, vitesse: 1.25, hauteur: false }] };
const memeEq = (a, b) => Object.keys(PLAT).every(k => a[k] === b[k]);
function panneauSon(t) {
  const e = eqDe(t), p = t ? 'une' : 'tous', bloque = t && videoIci();
  const m = (k, n) => `<label class="molette eq"><span>${n}</span><output data-o="${k}"></output><input type="range" id="${p}-${k}" data-eq="${k}" min="-12" max="12" step="1" value="${e[k]}"${bloque ? ' disabled' : ''}></label>`;
  setTimeout(() => document.querySelectorAll('[data-pan=son]').forEach(majSon));
  return `<div class="pan" data-pan="son" data-portee="${p}">${bloque ? `<p class="alerte">${t.kind === 'youtube' ? 'YouTube ne laisse pas toucher aux basses et aux aigus, seulement à la vitesse.' : 'TikTok ne laisse régler ni le son ni la vitesse.'} Avec le fichier MP3, tout se règle.<button class="b p" data-act="fichier-pour" data-id="${esc(t.id)}">Ajouter le fichier</button></p>` : ''}
<div class="puces">${Object.entries(PRESETS).map(([k, [n]]) => `<button class="puce" data-act="preset" data-v="${k}"${t?.kind === 'tiktok' ? ' disabled' : ''}>${n}</button>`).join('')}</div>
${m('basses', 'Basses')}${m('mediums', 'Médiums')}${m('aigus', 'Aigus')}
<label class="molette"><span>Vitesse</span><output data-o="vitesse"></output><input type="range" id="${p}-vitesse" data-eq="vitesse" min="0.5" max="2" step="0.05" value="${e.vitesse}"${t?.kind === 'tiktok' ? ' disabled' : ''}></label>
<label class="coche"><input type="checkbox" id="${p}-hauteur" data-eq="hauteur"${bloque ? ' disabled' : ''}>Garder la voix à la même hauteur quand la vitesse change</label>
${t ? `<div class="tous"><button class="b p" data-act="son-appliquer">Sauvegarder pour toutes les musiques</button><button class="b" data-act="son-zero">Réglage commun</button></div><p class="etat doux"></p>` : ''}
${iOS ? '' : `<label class="molette"><span>Volume</span><output data-o="volume"></output><input type="range" id="${p}-volume" data-volume min="0" max="1" step="0.01" value="${S.volume}"></label>`}</div>`;
}
function majSon(pan) {
  const t = pan.dataset.portee === 'une' ? cours() : null, e = eqDe(t);
  for (const k of ['basses', 'mediums', 'aigus', 'vitesse']) {
    const i = pan.querySelector(`[data-eq=${k}]`); i.value = e[k];
    const v = (e[k] - i.min) / (i.max - i.min) * 100;
    if (k === 'vitesse') i.style.setProperty('--v', v + '%'); else { i.style.setProperty('--a', Math.min(50, v) + '%'); i.style.setProperty('--z', Math.max(50, v) + '%'); }
    pan.querySelector(`[data-o=${k}]`).textContent = k === 'vitesse' ? '× ' + e[k].toFixed(2).replace('.', ',') : signe(e[k]) + ' dB';
  }
  pan.querySelector('[data-eq=hauteur]').checked = e.hauteur;
  const vol = pan.querySelector('[data-volume]'); if (vol) { vol.style.setProperty('--v', S.volume * 100 + '%'); pan.querySelector('[data-o=volume]').textContent = Math.round(S.volume * 100) + ' %'; }
  pan.querySelectorAll('[data-act=preset]').forEach(b => b.setAttribute('aria-pressed', memeEq(e, { ...PLAT, ...PRESETS[b.dataset.v][1] })));
  const s = pan.querySelector('.etat'); if (s) { s.textContent = t.eq ? 'Réglage enregistré pour cette musique seulement.' : 'Cette musique suit le réglage commun à toutes.'; pan.querySelector('[data-act=son-zero]').disabled = !t.eq; }
}
function changerEq(portee, c) {
  const t = portee === 'une' ? cours() : null;
  if (t) { t.eq = { ...eqDe(t), ...c }; garder(t); } else { S.eq = { ...S.eq, ...c }; garderTout(); }
  if (cours()) moteur.regler(eqDe(cours()));
  document.querySelectorAll('[data-pan=son]').forEach(majSon);
}

/* ---------- style des paroles ---------- */
const EXEMPLE = lireLRC('[00:00.25]Tes paroles arrivent comme ça\n[00:03.20]mot après mot, dans le rythme');
const police = k => { const p = POLICES[k]; return `font:${p.i ? 'italic ' : ''}${p.w} ${Math.round(24 * p.k)}px/1.1 ${p.css}`; };
function panneauStyle(t) {
  const s = styleDe(t), p = t ? 'une' : 'tous';
  const tuile = (type, v, nom, dedans) => `<button data-act="style" data-type="${type}" data-v="${v}" aria-pressed="${s[type] == v}">${dedans}<span>${nom}</span></button>`;
  return `<div class="pan" data-pan="style" data-portee="${p}"><div class="apercu"><div data-scene="grand"></div><p class="doux">${t?.lrc ? 'Tes paroles, en direct' : 'Exemple de style, pas les vraies paroles'}</p></div>
${t && !t.lrc && t.kind !== 'extrait' ? `<div class="alerte">${sansParoles(t)}</div>` : ''}
${calme.matches ? `<label class="coche"><input type="checkbox" id="${p}-animer" data-animer${s.animer ? ' checked' : ''}>Ton appareil demande moins d’animations. Animer les paroles quand même</label>` : ''}
<h3>Force d’apparition</h3><div class="tuiles f">${FORCES.map(([v, n]) => tuile('force', v, n, `<span data-scene="force" data-k="${v}"></span>`)).join('')}</div>
<h3>Effet</h3><div class="tuiles">${Object.entries(EFFETS).map(([k, e]) => tuile('effet', k, e.nom, `<span data-scene="effet" data-k="${k}"></span>`)).join('')}</div>
<h3>Police</h3><div class="tuiles">${Object.entries(POLICES).map(([k, x]) => tuile('police', k, x.nom, `<span class="mot" style="${esc(police(k))}">Été 98</span>`)).join('')}</div>
<label class="molette"><span>Taille</span><output data-o="taille">${s.taille} px</output><input type="range" id="${p}-taille" data-taille min="18" max="40" step="1" value="${s.taille}" style="--v:${(s.taille - 18) / 22 * 100}%"></label>
${t ? `<div class="tous"><button class="b p" data-act="style-appliquer">Appliquer à toutes les musiques</button><button class="b" data-act="style-zero"${t.style ? '' : ' disabled'}>Réglage commun</button></div><p class="etat doux">${etatStyle(t)}</p>` : ''}
${t?.lrc ? `<h3>Synchro</h3><div class="rangee"><button class="b" data-act="decal" data-v="0.1">Plus tôt</button><output data-o="decal">${signe(+(t.decal || 0).toFixed(1))} s</output><button class="b" data-act="decal" data-v="-0.1">Plus tard</button></div><div class="rangee"><button class="b" data-act="importer-lrc" data-id="${esc(t.id)}">Changer le .lrc</button><button class="b" data-act="oter-lrc">Retirer les paroles</button></div>` : ''}</div>`;
}
const etatStyle = t => t.style ? 'Style enregistré pour cette musique seulement.' : 'Cette musique suit le style commun à toutes.';
function viderApercus(racine) { apercus = apercus.filter(a => { if (racine && !racine.contains(a.el)) return true; a.scene.fin(); return false; }); }
function animerStyle(racine) {
  viderApercus(racine);
  const pan = racine.querySelector('[data-pan=style]'), s = styleDe(pan.dataset.portee === 'une' ? cours() : null);
  racine.querySelectorAll('[data-scene]').forEach((el, i) => {
    const type = el.dataset.scene, grand = type === 'grand';
    const sc = new Scene(el, { haut: grand ? 2 : 1 });
    const direct = grand && pan.dataset.portee === 'une' && cours()?.lrc;
    sc.regler(direct ? lireLRC(direct) : grand ? EXEMPLE : lireLRC(type === 'force' ? '[00:00.3]Écoute ça' : '[00:00.3]Allez viens'), grand ? s : { ...s, taille: 20, [type]: type === 'force' ? +el.dataset.k : el.dataset.k });
    apercus.push({ el, scene: sc, direct: !!direct, duree: grand ? 6.4 : 2.6, dec: grand ? performance.now() : performance.now() - i * 90 });
  });
}
function changerStyle(portee, c) {
  const t = portee === 'une' ? cours() : null;
  if (t) { t.style = { ...styleDe(t), ...c }; garder(t); } else { S.style = { ...S.style, ...c }; garderTout(); }
  document.querySelectorAll('[data-pan=style]').forEach(pan => {
    const x = pan.dataset.portee === 'une' ? cours() : null, s = styleDe(x);
    pan.querySelectorAll('[data-act=style]').forEach(b => b.setAttribute('aria-pressed', s[b.dataset.type] == b.dataset.v));
    pan.querySelector('[data-o=taille]').textContent = s.taille + ' px';
    const i = pan.querySelector('[data-taille]'); i.value = s.taille; i.style.setProperty('--v', (s.taille - 18) / 22 * 100 + '%');
    if (x) { pan.querySelector('.etat').textContent = etatStyle(x); pan.querySelector('[data-act=style-zero]').disabled = !x.style; }
    animerStyle(pan.parentElement);
  });
  if (scenePlein && cours()?.lrc) scenePlein.regler(lireLRC(cours().lrc), styleDe(cours()));
}
function pourToutes(cle, txt) {
  const t = cours(), avant = S[cle], perso = [...S.pistes.values()].filter(x => x[cle]).map(x => [x, x[cle]]);
  S[cle] = { ...(t[cle] || S[cle]) };
  perso.forEach(([x]) => { x[cle] = null; garder(x); }); garderTout(); apres();
  annoncer(txt, 'Annuler', () => { S[cle] = avant; perso.forEach(([x, v]) => { x[cle] = v; garder(x); }); garderTout(); apres(); });
}
function apres() { rendreDeck(); if (moteur.type) moteur.regler(eqDe(cours())); }

/* ---------- boucle d'affichage ---------- */
let avant = 0, dernier = 0, glisse = false;
function tic(n) {
  requestAnimationFrame(tic);
  if (document.hidden) return;
  const dt = Math.min(.1, (n - avant) / 1000); avant = n;
  const t = cours(), h = S.attente || !moteur.type ? S.pos : moteur.temps, dur = moteur.dur || t?.dur || 0;
  const l = h + (t?.decal || 0), v = moteur.vitesse;
  scene?.dessiner(l, v); scenePlein?.dessiner(l, v);
  for (const a of apercus) if (a.direct) a.scene.dessiner(l, v); else a.scene.dessiner(((n - a.dec) / 1000) % a.duree, 1);
  if (moteur.joue && S.volet === 'lecture') tourner(dur ? h / dur : 0, dt);
  placerVideo();
  if (n - dernier < 200) return;
  dernier = n;
  const part = dur ? Math.min(1, h / dur) : 0;
  if (!glisse) { const a = $('avance'); a.value = part * 1000; a.style.setProperty('--v', part * 100 + '%'); $('t-ecoule').textContent = mmss(h); if (!moteur.joue) tourner(part, 0); }
  const i = $('mini').querySelector('i'); if (i) i.style.transform = `scaleX(${part})`;
  if (moteur.joue && Math.floor(n / 5000) !== Math.floor((n - 200) / 5000)) garderTout();
}
// Le lecteur YouTube ou TikTok reste toujours visible : dans l'appareil, sinon en petit dans un coin.
function placerVideo() {
  const v = $('video'), la = videoIci() && $('video').childElementCount;
  if (v.hidden === !!la) v.hidden = !la;
  if (!la) return;
  const large = matchMedia('(min-width:1000px)').matches, dedans = (large || $('appareil').classList.contains('ouvert')) && $('plein').hidden;
  let r;
  if (dedans) r = $('platine').getBoundingClientRect();
  else { const w = 240, h = 200; r = { left: innerWidth - w - 10, top: innerHeight - h - (large || !$('plein').hidden ? 110 : 150), width: w, height: h }; }
  const css = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px${$('plein').hidden ? '' : ';z-index:41'}`;
  if (v.dataset.css !== css) { v.dataset.css = css; v.style.cssText = css; }
}

/* ---------- fenêtres ---------- */
const feuille = $('feuille');
function ouvrir(titre, html, coque) {
  viderApercus(feuille);
  feuille.className = coque ? 'coque' : '';
  feuille.innerHTML = `<div class="dedans"><div class="t"><h2>${esc(titre)}</h2><button class="rond" data-act="fermer" aria-label="Fermer">${ic.croix}</button></div>${html}</div>`;
  if (!feuille.open) feuille.showModal();
}
const fermer = () => feuille.open && feuille.close();
feuille.addEventListener('close', () => { viderApercus(feuille); feuille.innerHTML = ''; });
feuille.addEventListener('click', e => { if (e.target === feuille) fermer(); });
function demander(titre, champs, bouton, fn) {
  ouvrir(titre, `<form class="dedans" style="padding:0">${champs.map(([id, n, v]) => `<label class="champ">${esc(n)}<input type="text" id="${id}" value="${esc(v)}" autocomplete="off"></label>`).join('')}<button class="b p">${esc(bouton)}</button></form>`);
  feuille.querySelector('form').onsubmit = e => { e.preventDefault(); const r = champs.map(([id]) => $(id).value.trim()); if (!r[0]) return; fermer(); fn(...r); };
  feuille.querySelector('input').select();
}
function dialogSource(t) {
  const id = t ? ` data-id="${esc(t.id)}"` : '';
  ouvrir(t ? `Le son de « ${t.title} »` : 'Ajouter de la musique', `<div class="choix">
<button data-act="fichier-pour"${id}>${ic.fichier}<span>Fichier MP3 ou MP4<small>Marche sans internet, avec basses, aigus et vitesse</small></span></button>
<button data-act="lien" data-v="YouTube"${id}>${ic.lien}<span>Lien YouTube<small>Avec internet, dans le lecteur YouTube</small></span></button>
<button data-act="lien" data-v="TikTok"${id}>${ic.lien}<span>Lien TikTok<small>Avec internet, dans le lecteur TikTok</small></span></button>${t ? '' : `<button data-act="playlist">${ic.listes}<span>Playlist entière<small>Deezer ou YouTube, toutes les chansons d’un coup</small></span></button>`}</div>${t ? '' : '<p class="doux">Tu peux choisir plusieurs fichiers d’un coup, avec leurs .lrc : même nom, et les paroles se mettent toutes seules.</p>'}`);
}
function dialogLien(t, site) {
  const q = t ? encodeURIComponent(`${t.title} ${t.artist}`.trim()) : '', url = site === 'YouTube' ? 'https://www.youtube.com/results?search_query=' + q : 'https://www.tiktok.com/search?q=' + q;
  ouvrir('Lien ' + site, `<form class="dedans" style="padding:0"><label class="champ">Colle le lien ici<input type="text" id="lien" inputmode="url" autocomplete="off" placeholder="https://"></label><p class="err" id="err" role="alert" hidden></p><button class="b p">Ajouter</button>${t ? `<a class="b" href="${esc(url)}" target="_blank" rel="noopener">Chercher sur ${site}</a>` : ''}</form>`);
  $('lien').focus();
  feuille.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || e.target.querySelector('button'), txt = $('lien').value; b.disabled = true; $('err').hidden = true;
    try {
      const r = await analyserLien(txt);
      if (r.fichier) { fermer(); return importer([r.fichier], t); }
      const p = t || { id: neuf(), added: Date.now(), title: r.title || 'Vidéo ' + site, artist: r.artist || '', dur: 0 };
      if (t?.kind === 'file') await db.effacer('blobs', t.id);
      Object.assign(p, { kind: r.kind, ref: r.ref, alt: null, coverUrl: p.coverUrl || r.coverUrl, dur: 0 });
      await ranger(p); fermer(); apresAjout(p); annoncer(`« ${p.title} » est prête.`);
    } catch (x) { if (!$('err')) return; $('err').textContent = x.message; $('err').hidden = false; b.disabled = false; }
  };
}
function dialogPlaylist() {
  ouvrir('Importer une playlist', `<form class="dedans" style="padding:0"><label class="champ">Lien de la playlist<input type="text" id="lien" inputmode="url" autocomplete="off" placeholder="https://www.deezer.com/playlist/…"></label><p class="err" id="err" role="alert" hidden></p><button class="b p">Tout ajouter</button><p class="doux">Playlist ou album Deezer, ou playlist YouTube. Elle doit être publique. Pour Spotify ou Apple Music, transfère-la d’abord vers YouTube ou Deezer avec un service de transfert.</p></form>`);
  $('lien').focus();
  feuille.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Lecture de la playlist…'; $('err').hidden = true;
    try {
      if (essai) throw new Error('L’import est bloqué dans cet aperçu. Il marche dans l’appli installée.');
      const { nom, pistes } = await lirePlaylist($('lien').value, S.cleYT);
      if (!pistes.length) throw new Error('Cette playlist est vide.');
      const ids = await prendreTout(pistes), l = { id: neuf(), nom, ids };
      S.listes.push(l); await db.ecrire('lists', l); fermer(); S.liste = l.id; aller('listes');
      annoncer(`« ${nom} » importée : ${total(ids.map(piste))}.`);
    } catch (x) { if (!$('err')) return annoncer(x.message); $('err').textContent = x.message; $('err').hidden = false; b.disabled = false; b.textContent = 'Tout ajouter'; }
  };
}
async function prendreTout(l) {
  const ids = [...new Set(l.map(t => t.id))], n = Date.now();
  for (const [i, id] of ids.entries()) if (!S.pistes.has(id)) await ranger({ ...(passagers.get(id) || l.find(t => t.id === id)), added: n - i });
  return ids;
}
function dialogCle() {
  ouvrir('Chansons en entier', `<p>L’appli cherche chaque chanson sur YouTube et la lit en entier, avec internet. Il lui faut une clé Google, gratuite. Fais-le sur un PC, c’est plus simple.</p>
<ol class="etapes"><li>Ouvre <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a>, crée un projet si Google le demande, puis appuie sur « Activer ».</li><li>Ouvre <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Identifiants</a>, puis « Créer des identifiants » et « Clé API ».</li><li>Conseillé : limite la clé à « YouTube Data API v3 » et au site <code>${esc(location.origin)}</code></li><li>Copie la clé et colle-la ici.</li></ol>
<form class="dedans" style="padding:0"><label class="champ">Clé API<input type="text" id="cle-yt" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza…"></label><p class="err" id="err" role="alert" hidden></p><button class="b p">Vérifier et activer</button></form>
<p class="doux">La clé reste sur cet appareil. Compte environ 100 nouvelles chansons par jour. Une chanson déjà trouvée ne compte plus. <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">Conditions de YouTube</a></p>`);
  feuille.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector('button'), v = $('cle-yt').value.trim(); if (!v) return; b.disabled = true; $('err').hidden = true;
    try {
      if (essai) throw new Error('Impossible dans cet aperçu. Fais-le dans l’appli installée.');
      await verifierCle(v); S.cleYT = v; garderTout(); fermer(); rendreVue(); rendreDeck(); annoncer('C’est activé : les chansons de la recherche se lisent en entier.');
    } catch (x) { if (!$('err')) return; $('err').textContent = x.message; $('err').hidden = false; b.disabled = false; }
  };
}
async function ranger(t) { S.pistes.set(t.id, t); passagers.delete(t.id); await db.ecrire('tracks', t); }
function apresAjout(t) { rendreVue(); if (cours()?.id === t.id) changer(moteur.joue); }

function menu(t) {
  const a = (act, n, cl = '') => `<button class="${cl}" data-act="${act}" data-id="${esc(t.id)}">${n}</button>`, L = S.vue === 'listes' && S.listes.find(x => x.id === S.liste && x.ids.includes(t.id));
  ouvrir(t.title, `<div class="actions">${a('ensuite', 'Lire ensuite')}${a('vers-liste', 'Ajouter à une playlist')}${a('coeur', t.fav ? 'Retirer des favoris' : 'Mettre en favori')}
${L ? a('monter', 'Monter dans la playlist') + a('descendre', 'Descendre dans la playlist') + a('oter-liste', 'Retirer de la playlist') : ''}
${a('source', t.kind === 'file' ? 'Changer le son' : 'Ajouter le fichier ou un autre lien')}${t.telechargeable && t.kind === 'audius' ? a('garder-hl', 'Garder hors ligne') : ''}
${t.kind === 'youtube' && t.alt?.length ? a('autre', 'Essayer une autre vidéo YouTube') : ''}
${t.lrc || t.kind === 'extrait' || !t.artist ? '' : a('chercher-lrc', 'Chercher les paroles')}${a('importer-lrc', t.lrc ? 'Changer les paroles .lrc' : 'Importer les paroles .lrc')}${a('infos', 'Modifier le titre et l’artiste')}${a('pochette', 'Changer la pochette')}${a('supprimer', 'Supprimer', 'danger')}</div>`);
}

/* ---------- fichiers ---------- */
let cible;
function choisir(mode, id) { cible = { mode, id }; const f = $('fichiers'); f.value = ''; f.multiple = mode === 'musique' && !id; f.accept = mode === 'pochette' ? 'image/*' : ''; f.click(); }
$('fichiers').onchange = e => {
  const l = [...e.target.files], t = piste(cible.id);
  if (!l.length) return;
  if (cible.mode === 'lrc') return poserLRC(t, l[0]);
  if (cible.mode === 'pochette') { t.cover = l[0]; garder(t); fiche = null; rendreVue(); if (cours() === t) rendreCours(); return; }
  importer(l, t);
};
async function poserLRC(t, f, muet) {
  const txt = await texteDe(f);
  if (!lireLRC(txt).some(l => l.mots.length)) { annoncer(`« ${f.name} » n’a pas de repères de temps comme [00:12.50]. Il faut un vrai fichier .lrc.`); return false; }
  t.lrc = txt; t.decal = 0; t.sansParoles = false; t.added ||= Date.now(); await ranger(t);
  if (cours() === t) rendreDeck();
  if (!muet) annoncer(`Paroles ajoutées à « ${t.title} ».`);
  return true;
}
const duree = f => new Promise(ok => { const a = new Audio(), u = URL.createObjectURL(f), fin = v => { clearTimeout(d); URL.revokeObjectURL(u); ok(v); }, d = setTimeout(() => fin(0), 8000); a.preload = 'metadata'; a.onloadedmetadata = () => fin(isFinite(a.duration) ? a.duration : 0); a.onerror = () => fin(null); a.src = u; });
const sansExt = n => norm(n.replace(/\.[^.]+$/, ''));
async function importer(l, t) {
  const sauv = l.find(f => /\.baladeur$/i.test(f.name)); if (sauv) return restaurer(sauv);
  const lrc = l.filter(f => /\.lrc$/i.test(f.name)), son = l.filter(f => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|mp4|aac|ogg|opus|wav|flac|webm|mov)$/i.test(f.name)).filter(f => !lrc.includes(f));
  if (!lrc.length && !son.length) return annoncer('Aucun fichier MP3, MP4 ou .lrc dans ce que tu as choisi.');
  fermer(); navigator.storage?.persist?.().catch(() => {});
  let n = 0, refus = [];
  for (const [i, f] of son.entries()) {
    if (son.length > 3) annoncer(`Ajout en cours : ${i + 1} sur ${son.length}`);
    const d = await duree(f);
    if (d === null) { refus.push(f.name); continue; }
    try {
      if (t && !i) { await db.ecrire('blobs', f, t.id); tampon = null; Object.assign(t, { kind: 'file', ref: null, alt: null, dur: d, fichier: sansExt(f.name) }); await ranger(t); apresAjout(t); n++; continue; }
      const g = await lireTags(f), p = { id: neuf(), kind: 'file', title: g.titre, artist: g.artiste, album: g.album || '', cover: g.pochette || null, dur: d, added: Date.now() + i, fichier: sansExt(f.name) };
      await db.ecrire('blobs', f, p.id); await ranger(p); n++;
    } catch (e) { panne(e); break; }
  }
  let ok = 0, seuls = [];
  for (const f of lrc) {
    const k = sansExt(f.name), p = [...S.pistes.values()].find(x => x.fichier === k || norm(x.title) === k || norm(`${x.artist} ${x.title}`) === k);
    if (p) ok += await poserLRC(p, f, true); else seuls.push(f.name);
  }
  rendreVue(); rendreDeck();
  const pl = (x, m) => `${x} ${m}${x > 1 ? 's' : ''}`;
  annoncer([n && `${pl(n, 'musique')} ajoutée${n > 1 ? 's' : ''}.`, ok && `${pl(ok, 'parole')} associée${ok > 1 ? 's' : ''}.`, refus.length && `Illisible ici : ${refus.join(', ')}.`, seuls.length && `Pas de musique du même nom pour ${seuls.join(', ')} : importe-le depuis les options de la musique.`].filter(Boolean).join(' ') || 'Rien n’a été ajouté.');
}
const MAGIE = 'BALADEUR1\n';
async function exporter() {
  const pistes = [], corps = [];
  for (const t of S.pistes.values()) {
    const son = t.kind === 'file' ? await db.lire('blobs', t.id) : null;
    pistes.push({ ...t, cover: null, n: [son?.size || 0, t.cover?.size || 0], types: [son?.type, t.cover?.type] });
    if (son) corps.push(son); if (t.cover) corps.push(t.cover);
  }
  const tete = new TextEncoder().encode(JSON.stringify({ eq: S.eq, style: S.style, listes: S.listes, pistes }));
  const f = new File([MAGIE, new Uint32Array([tete.length]), tete, ...corps], 'ma-musique.baladeur', { type: 'application/octet-stream' });
  if (essai) return annoncer('L’export est bloqué dans cet aperçu.');
  if (iOS && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  annoncer(`Fichier « ${f.name} » enregistré, ${octets(f.size)}.`);
}
async function restaurer(f) {
  try {
    if (await f.slice(0, 10).text() !== MAGIE) throw 0;
    const n = new Uint32Array(await f.slice(10, 14).arrayBuffer())[0], d = JSON.parse(await f.slice(14, 14 + n).text()); let i = 14 + n;
    const vierge = [...S.pistes.keys()].every(id => id === 'demo');
    for (const { n: [a, b], types, ...t } of d.pistes) {
      if (a) { await db.ecrire('blobs', new Blob([await f.slice(i, i + a).arrayBuffer()], { type: types[0] || '' }), t.id); i += a; }
      if (b) { t.cover = new Blob([await f.slice(i, i + b).arrayBuffer()], { type: types[1] || '' }); i += b; }
      await ranger(t);
    }
    for (const l of d.listes) { S.listes = S.listes.filter(x => x.id !== l.id).concat(l); await db.ecrire('lists', l); }
    if (vierge) { S.eq = { ...PLAT, ...d.eq }; S.style = { ...STYLE, ...d.style }; }
    garderTout(); rendreNav(); rendreVue(); rendreDeck(); annoncer(`${d.pistes.length} musiques importées.`);
  } catch (e) { if (e?.name) panne(e); else annoncer('Ce fichier n’est pas un export de Baladeur.'); }
}
async function supprimer(t) {
  const blob = t.kind === 'file' ? await db.lire('blobs', t.id) : null, dans = S.listes.filter(l => l.ids.includes(t.id)).map(l => [l, [...l.ids]]), la = cours() === t;
  S.pistes.delete(t.id); await db.effacer('tracks', t.id); await db.effacer('blobs', t.id);
  dans.forEach(([l]) => { l.ids = l.ids.filter(x => x !== t.id); db.ecrire('lists', l); });
  const i = S.file.indexOf(t.id); if (i >= 0) { S.file.splice(i, 1); if (i < S.idx) S.idx--; }
  if (la) { moteur.arreter(); S.attente = true; S.pos = 0; if (S.idx >= S.file.length) S.idx = S.file.length - 1; rendreCours(); }
  rendreNav(); rendreVue(); garderTout();
  annoncer(`« ${t.title} » supprimée.`, 'Annuler', async () => { if (blob) await db.ecrire('blobs', blob, t.id); await ranger(t); for (const [l, ids] of dans) { l.ids = ids; await db.ecrire('lists', l); } rendreNav(); rendreVue(); });
}

/* ---------- actions ---------- */
const listeIci = () => S.listes.find(l => l.id === S.liste);
function deplacer(id, d) { const l = listeIci(), i = l.ids.indexOf(id), j = i + d; if (j < 0 || j >= l.ids.length) return; [l.ids[i], l.ids[j]] = [l.ids[j], l.ids[i]]; db.ecrire('lists', l); fermer(); rendreVue(); }
function creerListe(ids = []) { demander('Nouvelle playlist', [['nom', 'Nom', '']], 'Créer', nom => { const l = { id: neuf(), nom, ids }; S.listes.push(l); db.ecrire('lists', l).catch(panne); rendreNav(); if (ids.length) annoncer(`Ajoutée à « ${nom} ».`); rendreVue(); }); }
const A = {
  aller: b => { S.liste = null; aller(b.dataset.v); },
  liste: b => { S.liste = b.dataset.v || null; aller('listes'); },
  filtre: b => { S.filtre = b.dataset.v; rendreVue(); },
  jouer: (b, id) => { document.activeElement?.blur(); A['ouvrir-appareil'](); if (cours()?.id !== id || S.attente) jouerListe(S.ctx[b.dataset.ctx], id); else if (!moteur.joue) moteur.jouer(); },
  lecture, ajouter: () => dialogSource(), source: (b, id) => dialogSource(piste(id)),
  suivant: () => decaler(1), precedent: () => decaler(-1),
  alea() { S.alea = !S.alea; if (S.alea) { if (S.file.length) melanger(); } else if (S.origine) { const id = S.file[S.idx]; S.file = S.origine; S.idx = S.file.indexOf(id); S.origine = null; } $('btn-alea').setAttribute('aria-pressed', S.alea); if (S.volet === 'file') rendreDeck(); garderTout(); },
  repeter() { S.rep = { non: 'tout', tout: 'une', une: 'non' }[S.rep]; $('btn-rep').innerHTML = S.rep === 'une' ? ic.repeter1 : ic.repeter; $('btn-rep').setAttribute('aria-pressed', S.rep !== 'non'); $('btn-rep').setAttribute('aria-label', { non: 'Répéter', tout: 'Répéter tout', une: 'Répéter cette musique' }[S.rep]); garderTout(); },
  async prendre(b, id) {
    const t = { ...piste(id), added: Date.now() };
    try { await ranger(t); } catch (e) { return panne(e); }
    if (t.coverUrl) fetch(t.coverUrl).then(r => r.ok && r.blob()).then(c => { if (c) { t.cover = c; garder(t); } }).catch(() => {});
    rendreRes(); if (cours()?.id === id) rendreCours();
    if (t.kind === 'extrait' && !entiere(t)) dialogSource(t); else annoncer(`« ${t.title} » ajoutée à ta musique.`);
  },
  cle: dialogCle, playlist: dialogPlaylist,
  'oter-cle': () => { const v = S.cleYT; S.cleYT = ''; garderTout(); rendreVue(); annoncer('Désactivé.', 'Annuler', () => { S.cleYT = v; garderTout(); rendreVue(); }); },
  autre: (b, id) => { const t = piste(id); fermer(); t.alt.push(t.ref); t.ref = t.alt.shift(); garder(t); if (cours() === t) changer(); else jouerListe([id], id); },
  'tout-prendre': async b => { const l = S.ctx[b.dataset.ctx].map(piste), n = S.pistes.size; b.disabled = true; try { await prendreTout(l); } catch (e) { return panne(e); } rendreRes(); annoncer(`${S.pistes.size - n} musiques ajoutées.`); },
  'plus-res': async b => { const n = nRech, l0 = S.res.deezer; b.disabled = true; b.textContent = 'Recherche…'; const l = await chercherDeezer(S.q.trim(), S.debut = (S.debut || 0) + PAR_PAGE).catch(() => null); if (n !== nRech) return; if (l) { S.res.deezer = l0.concat(garderRes(l).filter(t => !l0.includes(t))); S.res.suite = l.length === PAR_PAGE; } else { S.debut -= PAR_PAGE; annoncer('Pas de réponse. Réessaie dans un instant.'); } rendreRes(); },
  menu: (b, id) => menu(piste(id)), 'menu-cours': () => menu(cours()),
  coeur: (b, id) => { const t = piste(id); t.fav = !t.fav; garder(t); fermer(); rendreVue(); if (cours() === t) { $('btn-coeur').innerHTML = t.fav ? ic.coeurP : ic.coeur; $('btn-coeur').setAttribute('aria-pressed', t.fav); } },
  'coeur-cours': () => A.coeur(null, cours().id),
  ensuite: (b, id) => { fermer(); if (S.idx < 0) return jouerListe([id], id); S.file.splice(S.idx + 1, 0, id); if (S.volet === 'file') rendreDeck(); garderTout(); annoncer(`« ${piste(id).title} » passe juste après.`); },
  'vers-liste': (b, id) => { if (!S.listes.length) return creerListe([id]); ouvrir('Ajouter à une playlist', `<div class="choix">${S.listes.map(l => `<button data-act="mettre" data-id="${esc(id)}" data-v="${esc(l.id)}">${ic.listes}<span>${esc(l.nom)}</span></button>`).join('')}<button data-act="mettre" data-id="${esc(id)}" data-v="">${ic.plus}<span>Nouvelle playlist</span></button></div>`); },
  mettre: (b, id) => { const l = S.listes.find(x => x.id === b.dataset.v); if (!l) return creerListe([id]); fermer(); if (l.ids.includes(id)) return annoncer(`Déjà dans « ${l.nom} ».`); l.ids.push(id); db.ecrire('lists', l).catch(panne); rendreVue(); annoncer(`Ajoutée à « ${l.nom} ».`); },
  monter: (b, id) => deplacer(id, -1), descendre: (b, id) => deplacer(id, 1),
  'oter-liste': (b, id) => { const l = listeIci(); l.ids = l.ids.filter(x => x !== id); db.ecrire('lists', l); fermer(); rendreVue(); },
  'creer-liste': () => creerListe(), 'lire-liste': () => jouerListe(S.ctx.liste),
  'nommer-liste': () => { const l = listeIci(); demander('Renommer', [['nom', 'Nom', l.nom]], 'Enregistrer', n => { l.nom = n; db.ecrire('lists', l); rendreNav(); rendreVue(); }); },
  'suppr-liste': () => { const l = listeIci(); S.listes = S.listes.filter(x => x !== l); db.effacer('lists', l.id); S.liste = null; rendreNav(); rendreVue(true); annoncer(`Playlist « ${l.nom} » supprimée.`, 'Annuler', () => { S.listes.push(l); db.ecrire('lists', l); rendreNav(); rendreVue(); }); },
  infos: (b, id) => { const t = piste(id); demander('Modifier', [['nom', 'Titre', t.title], ['art', 'Artiste', t.artist]], 'Enregistrer', (n, x) => { t.title = n; t.artist = x; garder(t); rendreVue(); if (cours() === t) rendreCours(); }); },
  pochette: (b, id) => { fermer(); choisir('pochette', id); },
  supprimer: (b, id) => { fermer(); supprimer(piste(id)).catch(panne); },
  'importer-lrc': (b, id) => { fermer(); choisir('lrc', id); },
  'chercher-lrc': (b, id) => { fermer(); if (!navigator.onLine) return annoncer('Il faut internet pour chercher les paroles.'); chercherParoles(piste(id), true); },
  'oter-lrc': () => { const t = cours(), v = t.lrc; t.lrc = null; t.sansParoles = true; garder(t); rendreDeck(); annoncer('Paroles retirées.', 'Annuler', () => { t.lrc = v; t.sansParoles = false; garder(t); if (cours() === t) rendreDeck(); }); },
  decal: b => { const t = cours(); t.decal = Math.round(((t.decal || 0) + +b.dataset.v) * 10) / 10; garder(t); $('deck').querySelector('[data-o=decal]').textContent = signe(t.decal) + ' s'; },
  'fichier-pour': (b, id) => choisir('musique', id), lien: (b, id) => dialogLien(piste(id), b.dataset.v),
  'garder-hl': async (b, id) => {
    const t = piste(id); fermer(); annoncer(`Téléchargement de « ${t.title} »…`);
    try { const r = await fetch(fichierAudius(t.ref)); if (!r.ok) throw 0; const f = await r.blob(); if (await duree(f) === null) throw 0; await db.ecrire('blobs', f, t.id); t.kind = 'file'; await ranger(t); apresAjout(t); annoncer(`« ${t.title} » marche maintenant sans internet.`); }
    catch (e) { if (e?.name === 'QuotaExceededError') panne(e); else annoncer('Le téléchargement a échoué. Réessaie avec une bonne connexion.'); }
  },
  'ouvrir-appareil': () => { S.volet = 'lecture'; rendreDeck(true); $('appareil').classList.add('ouvert'); }, 'fermer-appareil': () => $('appareil').classList.remove('ouvert'),
  volet: b => { S.volet = b.dataset.v; rendreDeck(true); }, plein: ouvrirPlein, 'fermer-plein': fermerPlein,
  sauter: b => { S.idx = +b.dataset.v; changer(); }, 'oter-file': b => { S.file.splice(+b.dataset.v, 1); rendreDeck(); garderTout(); },
  preset: b => changerEq(b.closest('[data-portee]').dataset.portee, { ...PLAT, ...PRESETS[b.dataset.v][1] }),
  'son-appliquer': () => pourToutes('eq', 'Ce son est appliqué à toutes les musiques.'), 'son-zero': () => { cours().eq = null; garder(cours()); apres(); },
  style: b => { const { type, v } = b.dataset; changerStyle(b.closest('[data-portee]').dataset.portee, { [type]: type === 'force' ? +v : v }); },
  'style-appliquer': () => pourToutes('style', 'Ce style est appliqué à toutes les musiques.'), 'style-zero': () => { cours().style = null; garder(cours()); rendreDeck(); },
  'son-tous': () => ouvrir('Son commun', panneauSon(null), true), 'style-tous': () => { ouvrir('Style commun', panneauStyle(null), true); animerStyle(feuille); },
  exporter: () => exporter().catch(panne), importer: () => choisir('musique'), fermer,
  installer: async () => { invite.prompt(); await invite.userChoice; invite = null; rendreVue(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) A[b.dataset.act]?.(b, b.dataset.id); });
document.addEventListener('input', e => {
  const i = e.target, p = i.closest('[data-portee]')?.dataset.portee;
  if (i.dataset.eq) changerEq(p, { [i.dataset.eq]: i.type === 'checkbox' ? i.checked : +i.value });
  else if ('volume' in i.dataset) { S.volume = +i.value; moteur.volume = S.volume; garderTout(); document.querySelectorAll('[data-pan=son]').forEach(majSon); }
  else if ('taille' in i.dataset) changerStyle(p, { taille: +i.value });
  else if ('animer' in i.dataset) changerStyle(p, { animer: i.checked });
  else if (i.id === 'q') { S.q = i.value; chercher(); }
  else if (i.id === 'tri') { S.tri = i.value; garderTout(); rendreVue(); }
  else if (i.id === 'avance') { glisse = true; i.style.setProperty('--v', i.value / 10 + '%'); $('t-ecoule').textContent = mmss(i.value / 1000 * (moteur.dur || cours()?.dur)); }
});
$('avance').addEventListener('change', e => { glisse = false; const t = e.target.value / 1000 * (moteur.dur || cours()?.dur || 0); if (S.attente) S.pos = t; else moteur.aller(t); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !feuille.open) { if (!$('plein').hidden) fermerPlein(); else $('appareil').classList.remove('ouvert'); }
  if (feuille.open || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,button,a')) return;
  if (e.key === ' ') { e.preventDefault(); lecture(); }
  else if (e.key === 'ArrowRight') moteur.aller(moteur.temps + 5); else if (e.key === 'ArrowLeft') moteur.aller(moteur.temps - 5);
});
let survol = 0;
addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { survol++; $('depot').hidden = false; } });
addEventListener('dragleave', () => { if (survol && !--survol) $('depot').hidden = true; });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); survol = 0; $('depot').hidden = true; if (e.dataTransfer.files.length) importer([...e.dataTransfer.files]); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; if (S.vue === 'reglages') rendreVue(); });
for (const e of ['online', 'offline']) addEventListener(e, () => S.vue === 'recherche' && chercher());
addEventListener('pagehide', garderTout);
document.addEventListener('pointerup', () => moteur.deverrouiller(), { once: true });
calme.addEventListener('change', () => rendreDeck());

/* ---------- départ ---------- */
async function demo() {
  const [son, txt] = await Promise.all(['demo/rembobine.mp3', 'demo/rembobine.lrc'].map(u => fetch(u).then(r => { if (!r.ok) throw 0; return r; })));
  const t = { id: 'demo', kind: 'file', title: 'Rembobine', artist: 'Démo Baladeur', album: 'Face A', dur: 73, added: Date.now(), lrc: await txt.text(), fichier: 'rembobine' };
  await db.ecrire('blobs', await son.blob(), t.id); await ranger(t); await db.ecrire('kv', true, 'demo');
}
for (const [id, i] of Object.entries({ 'btn-fermer': 'bas', 'btn-menu': 'points', 'btn-prec': 'precedent', 'btn-suiv': 'suivant', 'btn-alea': 'alea', 'btn-fermer-plein': 'croix' })) $(id).innerHTML = ic[i];
try {
  const [p, l, r, d] = await Promise.all([db.tout('tracks'), db.tout('lists'), db.lire('kv', 'reglages'), db.lire('kv', 'demo')]);
  p.forEach(t => S.pistes.set(t.id, t)); S.listes = l;
  if (r) { const { cours: c, ...x } = r; Object.assign(S, x, { eq: { ...PLAT, ...r.eq }, style: { ...STYLE, ...r.style }, file: r.file || [] }); S.idx = S.file.indexOf(c); if (S.idx < 0) S.pos = 0; }
  if (!d && !p.length) await demo();
  if (S.idx < 0 && S.pistes.has('demo')) { S.file = visibles().map(t => t.id); S.idx = 0; S.pos = 0; }
} catch { annoncer('Impossible d’enregistrer sur cet appareil. Quitte la navigation privée, sinon ta musique ne sera pas gardée.'); }
moteur.volume = S.volume;
rendreNav(); rendreVue(true); rendreCours();
requestAnimationFrame(tic);
if (!essai && 'serviceWorker' in navigator) {
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => annoncer('Une nouvelle version est prête.', 'Mettre à jour', () => { garderTout(); setTimeout(() => location.reload(), 450); }));
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
