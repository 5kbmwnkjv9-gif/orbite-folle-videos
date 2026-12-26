// Garde l'appli entière sur l'appareil pour qu'elle s'ouvre sans internet.
// Change VERSION à chaque modification d'un fichier de l'appli.
const VERSION = 'baladeur-3';
const FICHIERS = [
  './', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/audio.js', 'js/catalogue.js', 'js/db.js', 'js/icones.js', 'js/lrc.js', 'js/paroles.js', 'js/tags.js',
  'fonts/familjen-grotesk-latin-wght-normal.woff2', 'fonts/familjen-grotesk-latin-ext-wght-normal.woff2',
  'fonts/space-mono-latin-400-normal.woff2', 'fonts/space-mono-latin-ext-400-normal.woff2',
  'fonts/anton-latin-400-normal.woff2', 'fonts/syne-latin-800-normal.woff2', 'fonts/caveat-brush-latin-400-normal.woff2',
  'fonts/instrument-serif-latin-400-italic.woff2', 'fonts/unbounded-latin-700-normal.woff2',
  'fonts/pixelify-sans-latin-600-normal.woff2', 'fonts/shrikhand-latin-400-normal.woff2',
  'fonts/limelight-latin-400-normal.woff2', 'fonts/rubik-glitch-latin-400-normal.woff2',
  'fonts/unifrakturcook-latin-700-normal.woff2',
  'icons/icone.svg', 'icons/icone-180.png', 'icons/icone-192.png', 'icons/icone-512.png', 'icons/icone-masque-512.png',
  'demo/rembobine.mp3', 'demo/rembobine.lrc',
];
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const cle = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.match(cle, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
