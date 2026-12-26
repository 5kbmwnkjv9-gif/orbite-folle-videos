// Titre, artiste, album et pochette rangés dans les fichiers MP3 (ID3v2) et MP4/M4A.
const latin = new TextDecoder('windows-1252');
const octets = async (b, a, z) => new Uint8Array(await b.slice(a, z).arrayBuffer());

export async function lireTags(fichier) {
  let r = {};
  try {
    const tete = await octets(fichier, 0, 12);
    if (latin.decode(tete.slice(0, 3)) === 'ID3') r = await id3(fichier, tete);
    else if (latin.decode(tete.slice(4, 8)) === 'ftyp') r = await mp4(fichier);
  } catch { /* fichier sans infos lisibles : on se sert du nom */ }
  const nom = fichier.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}\s*[-.]\s*/, '').trim();
  const i = nom.indexOf(' - ');
  r.titre ||= i > 0 ? nom.slice(i + 3).trim() : nom;
  r.artiste ||= i > 0 ? nom.slice(0, i).trim() : '';
  return r;
}

const sync = (b, i) => b[i] << 21 | b[i + 1] << 14 | b[i + 2] << 7 | b[i + 3];
const u32 = (b, i) => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0;

function texte(b) {
  const c = b[0], d = b.slice(1);
  const s = c === 1 || c === 2
    ? new TextDecoder(c === 2 || (d[0] === 0xFE && d[1] === 0xFF) ? 'utf-16be' : 'utf-16le').decode(d)
    : c === 3 ? new TextDecoder().decode(d) : latin.decode(d);
  return s.replace(/^\uFEFF/, '').split('\0')[0].trim();
}

async function id3(f, tete) {
  const v = tete[3], b = await octets(f, 0, 10 + sync(tete, 6)), r = {};
  let i = 10;
  if (v > 2 && tete[5] & 0x40) i += v === 4 ? sync(b, 10) : 4 + u32(b, 10);
  const court = v === 2, lg = court ? 3 : 4, ent = court ? 6 : 10;
  while (i + ent < b.length && b[i]) {
    const id = latin.decode(b.slice(i, i + lg));
    const n = court ? b[i + 3] << 16 | b[i + 4] << 8 | b[i + 5] : v === 4 ? sync(b, i + 4) : u32(b, i + 4);
    const c = b.slice(i + ent, i + ent + n);
    i += ent + n;
    if (!n) continue;
    if (id === 'TIT2' || id === 'TT2') r.titre = texte(c);
    else if (id === 'TPE1' || id === 'TP1') r.artiste = texte(c);
    else if (id === 'TALB' || id === 'TAL') r.album = texte(c);
    else if ((id === 'APIC' || id === 'PIC') && !r.pochette) {
      let p, type;
      if (court) { type = latin.decode(c.slice(1, 4)) === 'PNG' ? 'image/png' : 'image/jpeg'; p = 5; }
      else { p = c.indexOf(0, 1); type = latin.decode(c.slice(1, p)) || 'image/jpeg'; p += 2; }
      const large = c[0] === 1 || c[0] === 2;
      while (p < c.length && (c[p] || (large && c[p + 1]))) p += large ? 2 : 1;
      p += large ? 2 : 1;
      r.pochette = new Blob([c.slice(p)], { type: type.includes('/') ? type : 'image/' + type.toLowerCase() });
    }
  }
  return r;
}

async function mp4(f) {
  let i = 0, moov;
  while (i + 8 < f.size) {
    const h = await octets(f, i, i + 16);
    let n = u32(h, 0);
    if (n === 1) n = u32(h, 8) * 2 ** 32 + u32(h, 12);
    if (latin.decode(h.slice(4, 8)) === 'moov') { moov = await octets(f, i, i + n); break; }
    if (n < 8) break;
    i += n;
  }
  const r = {};
  if (!moov) return r;
  const parcourir = (b, a, z, chemin) => {
    while (a + 8 <= z) {
      const n = u32(b, a), id = latin.decode(b.slice(a + 4, a + 8));
      if (n < 8) return;
      if (id === chemin[0]) {
        const debut = a + 8 + (id === 'meta' ? 4 : 0);
        if (chemin.length > 1) parcourir(b, debut, a + n, chemin.slice(1));
        else for (let k = debut; k + 8 < a + n; k += Math.max(8, u32(b, k))) {
          const cle = latin.decode(b.slice(k + 4, k + 8)), d = b.slice(k + 24, k + 8 + u32(b, k + 8));
          if (cle === '\u00A9nam') r.titre = new TextDecoder().decode(d).trim();
          else if (cle === '\u00A9ART') r.artiste = new TextDecoder().decode(d).trim();
          else if (cle === '\u00A9alb') r.album = new TextDecoder().decode(d).trim();
          else if (cle === 'covr') r.pochette = new Blob([d], { type: d[0] === 0x89 ? 'image/png' : 'image/jpeg' });
        }
      }
      a += n;
    }
  };
  parcourir(moov, 8, moov.length, ['udta', 'meta', 'ilst']);
  return r;
}
