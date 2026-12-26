// Lecture des fichiers .lrc : [mm:ss.xx] par ligne, et <mm:ss.xx> par mot quand il y en a.
const sec = (m, s) => m * 60 + +s.replace(':', '.');

export function lireLRC(txt) {
  let decal = 0;
  const lignes = [];
  for (const brut of txt.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const o = brut.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i);
    if (o) { decal = +o[1] / 1000; continue; }
    const temps = [];
    let reste = brut.trim(), m;
    while ((m = reste.match(/^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]\s*/))) {
      temps.push(sec(m[1], m[2]));
      reste = reste.slice(m[0].length);
    }
    for (const t of temps) lignes.push({ t, mots: decouper(reste, t - temps[0]) });
  }
  lignes.sort((a, b) => a.t - b.t);
  // Dans un .lrc, un offset positif fait apparaître les paroles plus tôt.
  for (const l of lignes) {
    l.t = Math.max(0, l.t - decal);
    for (const w of l.mots) if (w.t !== undefined) w.t = Math.max(0, w.t - decal);
  }
  return lignes;
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function decouper(txt, ecart) {
  const mots = [];
  let t;
  for (const bout of txt.split(/(<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>)/)) {
    const m = bout.match(/^<(\d+):([\d.:]+)>$/);
    if (m) { t = sec(m[1], m[2]) + ecart; continue; }
    for (const s of bout.split(/\s+/).filter(Boolean)) {
      if (CJK.test(s)) [...s].forEach((c, i) => mots.push({ s: c, t, colle: i > 0 }));
      else mots.push({ s, t });
      t = undefined;
    }
  }
  return mots;
}

export async function texteDe(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch { return new TextDecoder('windows-1252').decode(b); }
}
