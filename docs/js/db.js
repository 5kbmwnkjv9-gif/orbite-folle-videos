// Stockage local (IndexedDB) : tout reste sur l'appareil.
let base;
function ouvrir() {
  return base ??= new Promise((ok, ko) => {
    const r = indexedDB.open('baladeur', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('tracks', { keyPath: 'id' });
      d.createObjectStore('lists', { keyPath: 'id' });
      d.createObjectStore('blobs');
      d.createObjectStore('kv');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function faire(store, mode, fn) {
  const d = await ouvrir();
  return new Promise((ok, ko) => {
    const tx = d.transaction(store, mode);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(r?.result);
    tx.onerror = tx.onabort = () => ko(tx.error);
  });
}
export const db = {
  tout: s => faire(s, 'readonly', o => o.getAll()),
  lire: (s, k) => faire(s, 'readonly', o => o.get(k)),
  // cle : seulement pour « blobs » et « kv », les autres rangent par .id
  ecrire: (s, v, cle) => faire(s, 'readwrite', o => cle === undefined ? o.put(v) : o.put(v, cle)),
  effacer: (s, k) => faire(s, 'readwrite', o => o.delete(k)),
};
