// The picture on the motif sheet. Undo paints it again from the strokes, so no copies of the picture are kept.
import { createStrokeList, curve } from './stroke.js';

function paintPiece(context, { colour, points }, index) {
  context.globalCompositeOperation = colour ? 'source-over' : 'destination-out'; // no colour: the eraser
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

function paintDot(context, { colour, points: [{ x, y, width }] }) {
  context.globalCompositeOperation = colour ? 'source-over' : 'destination-out';
  context.fillStyle = colour || '#000000';
  context.beginPath();
  context.arc(x, y, width / 2, 0, Math.PI * 2);
  context.fill();
}

function paintStroke(context, stroke) {
  paintDot(context, stroke);
  for (let index = 0; index < stroke.points.length - 1; index += 1) paintPiece(context, stroke, index);
}

// saved is the strokes of an unfinished drawing
export function createDrawing({ width, height }, image, saved = []) {
  const [base, canvas] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width, height }));
  const baseContext = base.getContext('2d');
  const context = canvas.getContext('2d');
  // Whole pixels, or an edited picture would blur a little each time
  const origin = image ? { x: Math.floor((width - image.width) / 2), y: Math.floor((height - image.height) / 2) } : null;
  if (image) baseContext.drawImage(image, origin.x, origin.y);
  const strokes = createStrokeList((stroke) => paintStroke(baseContext, stroke), saved);
  let live = null;

  function repaint() {
    context.globalCompositeOperation = 'source-over';
    context.clearRect(0, 0, width, height);
    context.drawImage(base, 0, 0);
    for (const stroke of strokes.strokes()) paintStroke(context, stroke);
  }
  repaint();

  return {
    canvas,
    // The middle of the picture that was opened
    middle: image ? { x: origin.x + image.width / 2, y: origin.y + image.height / 2 } : null,
    canUndo: strokes.canUndo,
    canRedo: strokes.canRedo,
    changed: strokes.changed,
    start(colour, point) { live = { colour, points: [point] }; paintDot(context, live); },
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
    cancel() { live = null; repaint(); },
    undo() { strokes.undo(); repaint(); },
    redo() { const stroke = strokes.redo(); paintStroke(context, stroke); return stroke; },
    // Safari holds the memory until a canvas is emptied
    close() { base.width = 0; canvas.width = 0; },
  };
}
