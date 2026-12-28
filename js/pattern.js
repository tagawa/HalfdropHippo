// The pattern and its changes. Every change returns a new doc and leaves the old one alone, so Undo can keep it.
import { TILE, wrapPoint } from './repeat.js';
import { itemsFor, moveItems, rotate, settle } from './selection.js';

const MAX_MOTIFS = 40;
const MAX_COPIES = 400;
const MAX_UNDO = 50;
const MAX_RECENT = 12;
const DUPLICATE_STEP = 150;

let lastNumber = 0;
// The browser's own id maker needs HTTPS
export function newId() {
  lastNumber += 1;
  return `${Date.now().toString(36)}-${lastNumber}-${Math.random().toString(36).slice(2, 8)}`;
}

export const START_BACKGROUND = '#fbe9d2'; // Cream

export function newPattern(name = '') {
  return {
    id: newId(), name, printSize: 0, doc: { background: START_BACKGROUND, repeat: 'half-drop', motifs: [], copies: [] },
  };
}

export function addCopy(doc, motif, { x, y, size }) {
  const id = newId();
  return { doc: { ...doc, copies: [...doc.copies, { id, motif, x, y, size, turn: 0 }] }, id };
}

export const addMotif = (doc, motif, place) => addCopy({ ...doc, motifs: [...doc.motifs, motif] }, motif, place);

export function duplicateCopies(doc, selected) {
  const items = moveItems(itemsFor(doc, selected), DUPLICATE_STEP, DUPLICATE_STEP).map((item) => ({ ...item, id: newId() }));
  return settle({ ...doc, copies: [...doc.copies, ...items] }, items);
}

export function deleteCopies(doc, selected) {
  const gone = new Set(selected.map(({ id }) => id));
  return { ...doc, copies: doc.copies.filter(({ id }) => !gone.has(id)) };
}

export function removeMotif(doc, motif) {
  return {
    ...doc,
    motifs: doc.motifs.filter((each) => each !== motif),
    copies: doc.copies.filter((copy) => copy.motif !== motif),
  };
}

// Swaps an edited motif for its new version. shift is how far the middle of the picture moved, in picture pixels.
export function replaceMotif(doc, old, id, { width, height }, shift) {
  return {
    ...doc,
    motifs: doc.motifs.map((each) => (each === old ? id : each)),
    copies: doc.copies.map((copy) => {
      if (copy.motif !== old) return copy;
      const size = Math.min(copy.size, TILE / width, TILE / height);
      const move = rotate(shift.x * size, shift.y * size, copy.turn);
      const { x, y } = wrapPoint(doc.repeat, copy.x + move.x, copy.y + move.y);
      return { ...copy, motif: id, x, y, size };
    }),
  };
}

export const recentColours = (colours, hex) => [hex, ...colours.filter((each) => each !== hex)].slice(0, MAX_RECENT);

export const countCopies = (doc, motif) => doc.copies.filter((copy) => copy.motif === motif).length;

// Why something can't be added, as a key in words.js, or null if it can
export function addProblem(doc, { motifs = 0, copies = 0 }) {
  if (doc.motifs.length + motifs > MAX_MOTIFS) return 'tooManyMotifs';
  if (doc.copies.length + copies > MAX_COPIES) return 'tooManyCopies';
  return null;
}

export function createHistory(first) {
  let states = [first];
  let now = 0;
  return {
    current: () => states[now],
    add(state) {
      states = [...states.slice(0, now + 1), state].slice(-(MAX_UNDO + 1));
      now = states.length - 1;
    },
    canUndo: () => now > 0,
    canRedo: () => now < states.length - 1,
    undo() { now = Math.max(0, now - 1); return states[now]; },
    redo() { now = Math.min(states.length - 1, now + 1); return states[now]; },
  };
}
