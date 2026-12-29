// The Ink brush: how a stroke's reported positions become a smooth line. Sizes are in sheet pixels.
export const SIZES = [4, 6, 9, 13, 18, 25, 36, 50, 70, 100, 140, 200, 280, 400];

const STEP = 4;
const MAX_UNDO = 20;
const MAX_BYTES = 8e6; // for the fills that can be undone

// A light touch gives a fifth of the size. Full size comes before full force, which is tiring to hold.
export function widthFor(size, type, pressure) {
  return type === 'pen' ? size * Math.min(1, 0.2 + 1.2 * pressure) : size;
}

// Short steps from points[index] to the next point, on a curve that goes through all of them
export function curve(points, index) {
  const start = points[index];
  const end = points[index + 1];
  const before = points[index - 1] || start;
  const after = points[index + 2] || end;
  const count = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / STEP));
  const along = (axis, t) => {
    const [a, b, c, d] = [before[axis], start[axis], end[axis], after[axis]];
    return b + t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) + t * (3 * (b - c) + d - a))) / 2;
  };
  return Array.from({ length: count + 1 }, (_, step) => {
    if (step === count) return end;
    const t = step / count;
    return { x: along('x', t), y: along('y', t), width: start.width + (end.width - start.width) * t };
  });
}

// Steps that can be undone: strokes and fills. Older ones go to bake, which paints them in for good.
export function createStrokeList(bake) {
  let done = [];
  let undone = [];
  let baked = false;
  const tooMany = () => done.length > MAX_UNDO || done.reduce((sum, { bytes = 0 }) => sum + bytes, 0) > MAX_BYTES;
  function add(stroke) {
    done = [...done, stroke];
    undone = [];
    while (done.length > 1 && tooMany()) { bake(done[0]); done = done.slice(1); baked = true; }
  }
  return {
    add,
    strokes: () => done,
    changed: () => baked || done.length > 0,
    canUndo: () => done.length > 0,
    canRedo: () => undone.length > 0,
    undo() { undone.push(done.at(-1)); done = done.slice(0, -1); },
    redo() { const stroke = undone.pop(); done = [...done, stroke]; return stroke; },
  };
}
