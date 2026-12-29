// The picture on the motif sheet. Undo paints it again from its steps, so no copies of the picture are kept.
// A step is a stroke ({ colour, points, stay }) or a fill (see fill.js).
import { createStrokeList, curve } from './stroke.js';
import { makeFill } from './fill.js';

const SQUARE = 256; // how much of the sheet is looked at in one go
const FAINT = 12; // opacity, of 255, that still counts as empty
const SEEN = 2; // levels, of 255, that painting the same colour again may change by rounding

function modeFor({ colour, stay }) {
  if (!colour) return 'destination-out'; // the eraser
  return stay ? 'source-atop' : 'source-over'; // atop never changes how see-through a pixel is
}

function paintPiece(context, { colour, points, stay }, index) {
  context.globalCompositeOperation = modeFor({ colour, stay });
  context.strokeStyle = colour || '#000000';
  context.lineCap = 'round';
  curve(points, index).reduce((from, to) => {
    context.lineWidth = (from.width + to.width) / 2;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
    return to;
  });
}

function paintDot(context, { colour, points: [{ x, y, width }], stay }) {
  context.globalCompositeOperation = modeFor({ colour, stay });
  context.fillStyle = colour || '#000000';
  context.beginPath();
  context.arc(x, y, width / 2, 0, Math.PI * 2);
  context.fill();
}

function paintStroke(context, stroke) {
  paintDot(context, stroke);
  for (let index = 0; index < stroke.points.length - 1; index += 1) paintPiece(context, stroke, index);
}

// Rectangles, because writing pixels would mean reading the whole sheet first
function paintFill(context, fill) {
  const { colour, width, runs, edgeAt, edgeColour } = fill;
  const place = (p) => [p % width, Math.floor(p / width)];
  context.globalCompositeOperation = 'source-over';
  context.fillStyle = colour;
  for (let r = 0; r < runs.length; r += 2) context.fillRect(...place(runs[r]), runs[r + 1], 1);
  edgeAt.forEach((p, n) => {
    const levels = edgeColour[n];
    context.clearRect(...place(p), 1, 1);
    context.fillStyle = `rgba(${levels & 255},${(levels >>> 8) & 255},${(levels >>> 16) & 255},${(levels >>> 24) / 255})`;
    context.fillRect(...place(p), 1, 1);
  });
}

// The squares of the sheet that a stroke may touch, one at a time, so a large sheet is never read whole.
// line is the stroke's curve in short steps, and close says which of them are near this square.
function* squaresNear({ points }, { width, height }) {
  const line = [points[0], ...points.slice(1).flatMap((_, n) => curve(points, n))];
  const near = ({ x, y, width: size }, left, top) => x + size > left && x - size < left + SQUARE && y + size > top && y - size < top + SQUARE;
  for (let top = 0; top < height; top += SQUARE) {
    for (let left = 0; left < width; left += SQUARE) {
      const close = line.map((point) => near(point, left, top));
      if (close.includes(true)) yield { left, top, line, close };
    }
  }
}

// Whether a stroke changed anything that can be seen. before is a copy of the sheet from when it began.
function changedColour(before, context, stroke) {
  for (const { left, top } of squaresNear(stroke, context.canvas)) {
    const [old, now] = [before, context].map((each) => each.getImageData(left, top, SQUARE, SQUARE).data);
    for (let q = 0; q < now.length; q += 4) {
      const opacity = now[q + 3];
      if (opacity <= FAINT) continue;
      for (let c = q; c < q + 3; c += 1) if (Math.abs(now[c] - old[c]) * opacity / 255 > SEEN) return true;
    }
  }
  return false;
}

// Whether no part of a stroke, at its full width, is over colour
function missesColour(context, stroke) {
  const mask = Object.assign(document.createElement('canvas'), { width: SQUARE, height: SQUARE });
  const maskContext = mask.getContext('2d', { willReadFrequently: true });
  maskContext.lineCap = 'round';
  for (const { left, top, line, close } of squaresNear(stroke, context.canvas)) {
    const sheet = context.getImageData(left, top, SQUARE, SQUARE).data;
    if (!sheet.some((level, at) => at % 4 === 3 && level > FAINT)) continue;
    maskContext.setTransform(1, 0, 0, 1, 0, 0);
    maskContext.clearRect(0, 0, SQUARE, SQUARE);
    maskContext.translate(-left, -top);
    paintDot(maskContext, { colour: '#000000', points: stroke.points });
    line.forEach((to, n) => {
      const from = line[n - 1];
      if (!from || !(close[n] || close[n - 1])) return;
      maskContext.lineWidth = (from.width + to.width) / 2;
      maskContext.beginPath();
      maskContext.moveTo(from.x, from.y);
      maskContext.lineTo(to.x, to.y);
      maskContext.stroke();
    });
    const painted = maskContext.getImageData(0, 0, SQUARE, SQUARE).data;
    if (painted.some((level, at) => at % 4 === 3 && level && sheet[at] > FAINT)) return false;
  }
  return true;
}

function paintStep(context, step) {
  if (step.runs) paintFill(context, step);
  else paintStroke(context, step);
}

export function createDrawing({ width, height }, image) {
  const [base, canvas] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width, height }));
  const baseContext = base.getContext('2d');
  const context = canvas.getContext('2d');
  // Whole pixels, or an edited picture would blur a little each time
  const origin = image ? { x: Math.floor((width - image.width) / 2), y: Math.floor((height - image.height) / 2) } : null;
  if (image) baseContext.drawImage(image, origin.x, origin.y);
  const strokes = createStrokeList((step) => paintStep(baseContext, step));
  let live = null;
  let before = null; // a copy of the sheet, while a Stay inside stroke is drawn

  function keepCopy() {
    before = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
    before.drawImage(canvas, 0, 0);
  }
  function dropCopy() {
    if (before) before.canvas.width = 0; // Safari holds the memory until a canvas is emptied
    before = null;
  }

  function repaint() {
    context.globalCompositeOperation = 'source-over';
    context.clearRect(0, 0, width, height);
    context.drawImage(base, 0, 0);
    for (const step of strokes.strokes()) paintStep(context, step);
  }
  repaint();

  return {
    canvas,
    // The middle of the picture that was opened
    middle: image ? { x: origin.x + image.width / 2, y: origin.y + image.height / 2 } : null,
    canUndo: strokes.canUndo,
    canRedo: strokes.canRedo,
    changed: strokes.changed,
    // Nothing was opened, and nothing drawn that is still there
    isBlank: () => !origin && !strokes.changed(),
    // stay: paint only over colour
    start(colour, point, stay = false) {
      dropCopy();
      if (stay) keepCopy();
      live = { colour, points: [point], stay };
      paintDot(context, live);
    },
    // A piece is painted once the point after it is known, because the curve depends on it
    extend(point) {
      live.points.push(point);
      if (live.points.length > 2) paintPiece(context, live, live.points.length - 3);
    },
    finish() {
      if (live.points.length > 1) paintPiece(context, live, live.points.length - 2);
      const stroke = live;
      strokes.add(stroke);
      live = null;
      return stroke;
    },
    cancel() { live = null; dropCopy(); repaint(); },
    undo() { strokes.undo(); repaint(); },
    redo() { const step = strokes.redo(); paintStep(context, step); return step; },
    // { step }, { problem }, or null if there is nothing to do there
    fill(colour, { x, y }) {
      const [across, down] = [Math.floor(x), Math.floor(y)];
      if (across < 0 || down < 0 || across >= width || down >= height) return null;
      const found = makeFill(context.getImageData(0, 0, width, height), across, down, colour);
      if (!found || found.problem) return found;
      paintFill(context, found.fill);
      strokes.add(found.fill);
      return { step: found.fill };
    },
    // For a drawing that was left unfinished. Call repaint after the last one
    addSaved: strokes.add,
    repaint,
    // Why the Stay inside stroke that has just finished shows nothing, or null if it does show
    whyUnseen(stroke) {
      const changed = changedColour(before, context, stroke);
      dropCopy();
      if (changed) return null;
      return missesColour(context, stroke) ? 'onlyOverColour' : 'sameColour';
    },
    close() { dropCopy(); base.width = 0; canvas.width = 0; },
  };
}
