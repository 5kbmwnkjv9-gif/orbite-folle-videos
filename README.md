# orbite-folle-videos

- `videos/` : les vidéos de la chaîne.
- `docs/` : **Baladeur**, un lecteur de musique installable sur téléphone et PC.

## Baladeur

Appli web sans serveur ni étape de construction : tout est dans `docs/`, en HTML, CSS et JavaScript.

- **Sources** : fichiers MP3 ou MP4 (hors ligne), liens YouTube et TikTok (lecteurs officiels, avec internet), morceaux Audius en entier, extraits Deezer de 30 s.
- **Chansons en entier** : avec une clé « YouTube Data API v3 » gratuite, saisie dans Réglages et gardée sur l'appareil, l'appli trouve la vidéo de chaque chanson et la lit dans le lecteur YouTube. Environ 100 nouvelles chansons par jour. Ne jamais mettre de clé dans ce dépôt, il est public.
- **Playlists** : import par lien Deezer, ou YouTube avec la clé.
- **Son** : basses, médiums, aigus et vitesse, par musique ou pour toutes.
- **Paroles** : cherchées toutes seules sur LRCLIB (titre et artiste envoyés), ou fichier `.lrc` importé par musique, 11 polices, 10 effets, 4 forces. Le rythme est réglé en haut de `docs/js/paroles.js`.
- **Données** : tout reste sur l'appareil. « Exporter » crée un fichier `.baladeur` à importer sur un autre appareil.

Pour l'essayer sur un PC : `python3 -m http.server -d docs 8000`, puis ouvrir `http://localhost:8000`.

Après chaque modification d'un fichier de `docs/`, changer `VERSION` dans `docs/sw.js`, sinon les appareils gardent l'ancienne version. Un nouveau fichier doit aussi être ajouté à la liste `FICHIERS`.

Le morceau de démo (musique et paroles) a été créé pour l'appli. Les polices sont sous licence OFL, voir `docs/fonts/LICENCES.txt`.
