// Saves the pattern on the iPad, in IndexedDB
const NAME = 'halfdrophippo';

const finished = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function openStore() {
  const opening = indexedDB.open(NAME, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('patterns', { keyPath: 'id' });
    opening.result.createObjectStore('motifs', { keyPath: 'id' });
    opening.result.createObjectStore('settings');
  };
  const database = await finished(opening);
  const stored = new Set(); // motif pictures never change, so each is written once

  return {
    // The last pattern and its motifs, or null
    async load() {
      const reading = database.transaction(['patterns', 'motifs', 'settings']);
      const last = await finished(reading.objectStore('settings').get('lastPattern'));
      const pattern = last && await finished(reading.objectStore('patterns').get(last));
      if (!pattern) return null;
      const motifs = await finished(reading.objectStore('motifs').getAll());
      for (const { id } of motifs) stored.add(id);
      return { pattern, motifs: motifs.filter(({ id }) => pattern.doc.motifs.includes(id)) };
    },

    // One transaction: either all of it is saved or none of it is
    save(pattern, motifs) {
      return new Promise((resolve, reject) => {
        const writing = database.transaction(['patterns', 'motifs', 'settings'], 'readwrite');
        const fresh = motifs.filter(({ id }) => !stored.has(id));
        for (const { id, name, width, height, type, bytes } of fresh) {
          writing.objectStore('motifs').put({ id, patternId: pattern.id, name, width, height, type, bytes });
        }
        writing.objectStore('patterns').put({ ...pattern, changed: new Date() });
        writing.objectStore('settings').put(pattern.id, 'lastPattern');
        writing.oncomplete = () => { for (const { id } of fresh) stored.add(id); resolve(); };
        writing.onabort = () => reject(writing.error);
      });
    },

    // Undo starts empty when the app opens, so pictures no longer in the pattern can go then
    async dropUnused(keep) {
      const writing = database.transaction('motifs', 'readwrite').objectStore('motifs');
      for (const id of await finished(writing.getAllKeys())) if (!keep.includes(id)) writing.delete(id);
    },
  };
}
