// Recherche en ligne et reconnaissance des liens.
const AUDIUS = 'https://api.audius.co/v1/tracks/';
const APP = 'app_name=baladeur';

// Audius : morceaux publiés gratuitement par leurs artistes, écoute complète.
export async function chercherAudius(q) {
  const r = await fetch(`${AUDIUS}search?query=${encodeURIComponent(q)}&limit=12&${APP}`);
  if (!r.ok) throw new Error('audius ' + r.status);
  return (await r.json()).data
    .filter(t => t.is_streamable && !t.is_stream_gated && !t.is_delete)
    .map(t => ({
      id: 'audius-' + t.id, kind: 'audius', ref: t.id, title: t.title, artist: t.user?.name || '', dur: t.duration,
      coverUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
      telechargeable: !!(t.is_downloadable && !t.is_download_gated),
    }));
}
export const fluxAudius = id => `${AUDIUS}${id}/stream?${APP}`;
export const fichierAudius = id => `${AUDIUS}${id}/download?${APP}`;

// Deezer : presque toutes les chansons, mais en extrait de 30 s.
// Leur API passe par un script : on l'isole dans un cadre fermé, sans accès à l'appli.
function deezer(chemin) {
  return new Promise((ok, ko) => {
    const f = document.createElement('iframe'), cle = 'dz' + Math.random().toString(36).slice(2);
    const url = `https://api.deezer.com${chemin}${chemin.includes('?') ? '&' : '?'}output=jsonp&callback=cb`;
    f.setAttribute('sandbox', 'allow-scripts');
    f.hidden = true;
    f.srcdoc = `<script>function cb(d){parent.postMessage({cle:"${cle}",d:d},"*")}<\/script>` +
      `<script src="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" onerror="cb(null)"><\/script>`;
    const fin = d => {
      clearTimeout(delai); removeEventListener('message', recu); f.remove();
      d && !d.error ? ok(d) : ko(new Error('deezer'));
    };
    const recu = e => { if (e.source === f.contentWindow && e.data?.cle === cle) fin(e.data.d); };
    const delai = setTimeout(() => fin(null), 10000);
    addEventListener('message', recu);
    document.body.append(f);
  });
}
const chanson = (t, album) => ({
  id: 'deezer-' + t.id, kind: 'extrait', ref: String(t.id), title: t.title, artist: t.artist?.name || '',
  album: t.album?.title || album?.title || '', dur: t.duration, coverUrl: t.album?.cover_medium || album?.cover_medium || null,
});
export const PAR_PAGE = 50;
export const chercherDeezer = async (q, debut = 0) => (await deezer(`/search?limit=${PAR_PAGE}&index=${debut}&q=${encodeURIComponent(q)}`)).data.map(t => chanson(t));
export const topDeezer = async () => (await deezer('/chart/0/tracks?limit=100')).data.map(t => chanson(t));

/** Toutes les chansons d'une playlist ou d'un album Deezer, ou d'une playlist YouTube (avec clé). */
export async function lirePlaylist(txt, cle) {
  let u;
  try { u = new URL(/^https?:/i.test(txt.trim()) ? txt.trim() : 'https://' + txt.trim()); } catch { throw new Error('Ce lien n’est pas complet. Copie l’adresse entière, avec https://'); }
  const dz = /(^|\.)deezer\.com$/.test(u.hostname) && u.pathname.match(/\/(playlist|album)\/(\d+)/);
  if (dz) {
    const tete = await deezer(`/${dz[1]}/${dz[2]}`).catch(() => { throw new Error('Deezer ne trouve pas cette playlist. Vérifie qu’elle est publique.'); });
    const l = [];
    for (let i = 0; i < Math.min(tete.nb_tracks, 2000); i += 100) {
      const { data } = await deezer(`/${dz[1]}/${dz[2]}/tracks?limit=100&index=${i}`);
      if (!data.length) break;
      l.push(...data.map(t => chanson(t, dz[1] === 'album' ? tete : null)));
    }
    return { nom: tete.title, pistes: l };
  }
  const liste = /(^|\.)youtube\.com$|^youtu\.be$/.test(u.hostname) && u.searchParams.get('list');
  if (liste) {
    if (!cle) throw new Error('Pour une playlist YouTube, active d’abord les chansons entières dans Réglages.');
    const nom = (await youtube('playlists', { part: 'snippet', id: liste }, cle)).items[0]?.snippet.title;
    if (!nom) throw new Error('YouTube ne trouve pas cette playlist. Vérifie qu’elle est publique ou non répertoriée.');
    const l = []; let page;
    do {
      const r = await youtube('playlistItems', { part: 'snippet', maxResults: 50, playlistId: liste, ...(page && { pageToken: page }) }, cle);
      for (const { snippet: s } of r.items) if (s.videoOwnerChannelTitle) l.push(depuisVideo(s.resourceId.videoId, s.title, s.videoOwnerChannelTitle));
      page = r.nextPageToken;
    } while (page && l.length < 2000);
    return { nom, pistes: l };
  }
  throw new Error('Colle le lien d’une playlist ou d’un album Deezer, ou d’une playlist YouTube.');
}
function depuisVideo(id, titre, chaine) {
  const net = titre.replace(/\s*[([][^)\]]*(official|officiel|clip|video|vidéo|audio|lyrics|paroles|visualizer|hd|4k)[^)\]]*[)\]]/gi, '').trim() || titre, i = net.indexOf(' - '), auto = / - Topic$/.test(chaine);
  return { id: 'youtube-' + id, kind: 'youtube', ref: id, title: auto || i < 1 ? net : net.slice(i + 3), artist: auto || i < 1 ? chaine.replace(/ - Topic$/, '') : net.slice(0, i), dur: 0, coverUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
}

// YouTube : trouver la chanson entière. La clé gratuite est celle de la personne, gardée sur son appareil.
async function youtube(quoi, param, cle) {
  let r;
  try { r = await fetch(`https://www.googleapis.com/youtube/v3/${quoi}?${new URLSearchParams({ ...param, key: cle })}`); }
  catch { throw Object.assign(new Error('YouTube ne répond pas. Vérifie ta connexion.'), { code: 'reseau' }); }
  if (r.ok) return r.json();
  const e = (await r.json().catch(() => ({}))).error || {}, raison = [...(e.errors || []), ...(e.details || [])].map(x => x.reason).join(' ');
  if (/quota|rateLimit/i.test(raison)) throw Object.assign(new Error('Les recherches YouTube gratuites du jour sont finies. Les chansons déjà trouvées marchent toujours, les autres demain.'), { code: 'quota' });
  if (/API_KEY_INVALID|keyInvalid/.test(raison)) throw Object.assign(new Error('Google ne reconnaît pas cette clé. Copie-la en entier.'), { code: 'cle' });
  if (/accessNotConfigured|SERVICE_DISABLED/.test(raison)) throw Object.assign(new Error('La clé est bonne, mais « YouTube Data API v3 » n’est pas activée dans ton projet Google.'), { code: 'cle' });
  if (/REFERRER|ipRefererBlocked/i.test(raison) || r.status === 403) throw Object.assign(new Error('Cette clé refuse cette adresse. Vérifie ses restrictions dans la console Google.'), { code: 'cle' });
  throw Object.assign(new Error('YouTube a répondu par une erreur. Réessaie dans un instant.'), { code: 'autre' });
}
export const verifierCle = cle => youtube('videos', { part: 'id', id: 'jNQXAC9IVRw' }, cle);

export const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const AUTRES = ['live', 'cover', 'karaoke', 'instrumental', 'remix', 'sped up', 'slowed', 'reaction', '8d', 'nightcore', 'tutorial', 'concert', 'loop', '1 hour', 'reprise', 'parodie', 'parody'];
const secondes = iso => { const m = iso?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) || []; return (m[1] || 0) * 86400 + (m[2] || 0) * 3600 + (m[3] || 0) * 60 + +(m[4] || 0); };
/** Note une vidéo : même durée, bon titre, chaîne de l'artiste, et pas une reprise. */
export function noter(t, v) {
  const titre = norm(v.snippet.title), chaine = v.snippet.channelTitle, voulu = norm(t.title.replace(/[([].*$/, '')), art = norm(t.artist), entier = norm(t.title);
  const ecart = Math.abs(secondes(v.contentDetails.duration) - t.dur);
  let n = -Math.min(ecart, 60) / 4 - (ecart > 90 ? 10 : 0);
  if (` ${titre} `.includes(` ${voulu} `)) n += 6;
  if (art && (norm(chaine).replace(/ /g, '').includes(art.replace(/ /g, '')))) n += 5; else if (art && titre.includes(art)) n += 2;
  if (/ - Topic$/.test(chaine)) n += 3;
  for (const m of AUTRES) if (` ${titre} `.includes(` ${m} `) && !` ${entier} `.includes(` ${m} `)) n -= 9;
  return n;
}
export async function trouverYouTube(t, cle) {
  const r = await youtube('search', { part: 'id', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: 10, q: `${t.artist} ${t.title.replace(/\s*[([](from|feat|ft|extrait|bande)\b[^)\]]*[)\]]/gi, '')}` }, cle);
  const ids = r.items.map(x => x.id.videoId).filter(Boolean);
  if (!ids.length) return [];
  const { items } = await youtube('videos', { part: 'snippet,contentDetails', id: ids.join() }, cle);
  return items.map(v => [noter(t, v), v.id]).filter(([n]) => n > -12).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
export const extraitDeezer = async id => (await deezer('/track/' + id)).preview;

// Paroles synchronisées : LRCLIB, base ouverte remplie par ses utilisateurs. On n'envoie que le titre et l'artiste.
export async function trouverParoles({ title, artist, dur }) {
  const net = title.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s.*$/, '').trim() || title;
  const nu = net.replace(/^\S{1,2}\.\s+/, ''), qui = artist.split(/,|&|\bfeat\b|\bft\b/i)[0].trim();
  for (const [track_name, artist_name] of new Map([[title, artist], [net, qui], [nu, qui]])) {
    const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams({ track_name, artist_name }));
    if (!r.ok) throw new Error('paroles');
    const a = norm(qui), b = norm(nu), choix = (await r.json())
      .filter(x => x.syncedLyrics && ` ${norm(x.trackName)} `.includes(` ${b} `) && (norm(x.artistName).includes(a) || a.includes(norm(x.artistName))))
      .map(x => ({ lrc: x.syncedLyrics, ecart: dur ? Math.abs(x.duration - dur) : 0 })).sort((x, y) => x.ecart - y.ecart)[0];
    if (choix && choix.ecart <= 12) return choix;      // au-delà, c'est une autre version : les paroles seraient décalées
  }
  return null;
}

// Un lien collé : YouTube, TikTok ou fichier audio direct.
export async function analyserLien(txt) {
  let u;
  try { u = new URL(/^https?:/i.test(txt.trim()) ? txt.trim() : 'https://' + txt.trim()); }
  catch { throw new Error('Ce lien n’est pas complet. Copie l’adresse entière, avec https://'); }
  const h = u.hostname.replace(/^(www|m|music)\./, '');
  if (h === 'youtu.be' || h === 'youtube.com' || h === 'youtube-nocookie.com') {
    const id = h === 'youtu.be' ? u.pathname.slice(1, 12) : u.searchParams.get('v') || u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1];
    if (!/^[\w-]{11}$/.test(id || '')) throw new Error('Je ne trouve pas de vidéo dans ce lien YouTube. Ouvre la vidéo, puis Partager et Copier le lien.');
    const o = await oembed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`);
    if (o === false) throw new Error('YouTube ne trouve pas cette vidéo : elle est privée ou supprimée.');
    return { kind: 'youtube', ref: id, title: o?.title, artist: o?.author_name, coverUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }
  if (h === 'tiktok.com' || h.endsWith('.tiktok.com')) {
    let id = u.pathname.match(/\/(?:video|photo|player\/v1)\/(\d{8,})/)?.[1];
    const o = await oembed('https://www.tiktok.com/oembed?url=' + encodeURIComponent(id ? u.origin + u.pathname : u.href));
    id ||= o && (o.embed_product_id || o.html?.match(/(?:player\/v1|video)\/(\d{8,})/)?.[1]);
    if (!id) throw new Error('Je n’arrive pas à lire ce lien TikTok court. Ouvre-le dans ton navigateur, puis copie l’adresse avec « /video/ » dedans.');
    return { kind: 'tiktok', ref: id, title: o?.title || undefined, artist: o?.author_name, coverUrl: null };
  }
  if (/\.(mp3|m4a|mp4|aac|ogg|opus|wav|flac)$/i.test(u.pathname)) {
    let r;
    try { r = await fetch(u); } catch { /* refus du site, voir dessous */ }
    if (!r?.ok) throw new Error('Ce site bloque la récupération directe. Télécharge le fichier, puis ajoute-le avec « Fichier MP3 ou MP4 ».');
    return { kind: 'file', fichier: new File([await r.blob()], decodeURIComponent(u.pathname.split('/').pop())) };
  }
  throw new Error('Je reconnais les liens YouTube, TikTok et les liens directs vers un fichier .mp3 ou .mp4.');
}
// null = pas de réponse, false = le site dit que ça n'existe pas
async function oembed(url) {
  try { const r = await fetch(url); return r.ok ? await r.json() : r.status === 404 || r.status === 400 ? false : null; }
  catch { return null; }
}
