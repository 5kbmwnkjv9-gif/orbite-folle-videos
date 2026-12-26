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
export async function chercherDeezer(q) {
  const { data } = await deezer(`/search?limit=20&q=${encodeURIComponent(q)}`);
  return data.map(t => ({
    id: 'deezer-' + t.id, kind: 'extrait', ref: String(t.id), title: t.title, artist: t.artist?.name || '',
    album: t.album?.title || '', dur: t.duration, coverUrl: t.album?.cover_medium || null,
  }));
}
export const extraitDeezer = async id => (await deezer('/track/' + id)).preview;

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
