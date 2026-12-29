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

// The unfinished drawing, in a database of its own. Each step is one small record, so saving never holds up the next one.
// onSaved and onFailed are told after each write.
export async function openDrawingStore(onSaved, onFailed) {
  const opening = indexedDB.open('halfdrophippo-drawing', 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('sheet');
    opening.result.createObjectStore('strokes');
  };
  const database = await finished(opening);
  let keys = []; // of the saved steps, in order. One is missing here if it could not be saved

  function write(action) {
    try {
      const writing = database.transaction(['sheet', 'strokes'], 'readwrite');
      action(writing.objectStore('strokes'), writing.objectStore('sheet'));
      writing.oncomplete = onSaved;
      writing.onabort = () => onFailed(writing.error);
    } catch (error) {
      onFailed(error);
    }
  }

  return {
    // The sheet, without its steps, or null if nothing was left unfinished
    async load() {
      const reading = database.transaction(['sheet', 'strokes']);
      const sheet = await finished(reading.objectStore('sheet').get('now'));
      keys = await finished(reading.objectStore('strokes').getAllKeys());
      return sheet && keys.length ? sheet : null;
    },
    // Reads one step at a time, because fills are large
    async eachStep(visit) {
      for (const key of keys) {
        const steps = database.transaction('strokes').objectStore('strokes');
        visit(await finished(steps.get(key)));
      }
    },
    // sheet is { id, editing }
    begin(sheet) { keys = []; write((strokes, sheets) => { strokes.clear(); sheets.put(sheet, 'now'); }); },
    add(step) {
      const key = (keys.at(-1) || 0) + 1;
      keys.push(key);
      write((strokes) => strokes.put(step, key));
    },
    removeLast() { const last = keys.pop(); write((strokes) => strokes.delete(last)); },
    clear() { keys = []; write((strokes, sheets) => { strokes.clear(); sheets.clear(); }); },
  };
}
