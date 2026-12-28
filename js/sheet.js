// The motif sheet: the screen where a motif is drawn or edited
import { TILE } from './repeat.js';
import { SHEET_ZOOM, fitSheet, moveView, snapView, toCloth } from './view.js';
import { sheetSize } from './picture.js';
import { SIZES, widthFor } from './stroke.js';
import { createDrawing } from './drawing.js';
import { listenDrawing } from './input.js';
import { COLOURS } from './colours.js';
import { find, fitCanvas, makeColourButton, onClick, pressOnly } from './dom.js';

const FIRST_COLOUR = '#4a2145';
const ZOOM_STEP = 1.25;
const RING_TIME = 900;

// onColour(hex) is told each time a colour is painted with, onStroke(stroke) and onUndo() what to save,
// and onDone(drawing) when Done is tapped.
export function createSheet({ onColour, onStroke, onUndo, onDone }) {
  const canvas = find('sheet-canvas');
  const context = canvas.getContext('2d');
  const sizes = { brush: SIZES.indexOf(36), eraser: SIZES.indexOf(100) };
  let tool = 'brush';
  let colour = FIRST_COLOUR;
  let drawing = null;
  let background = '';
  let view = null;
  let viewAtStart = null;
  let frame = 0;
  let ringUntil = 0;

  function draw() {
    frame = 0;
    if (!drawing) return;
    const ratio = devicePixelRatio;
    const now = snapView(view, ratio);
    const scale = now.tile * ratio / TILE;
    const [x, y] = [now.x * ratio, now.y * ratio];
    const [width, height] = [drawing.canvas.width * scale, drawing.canvas.height * scale];
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(drawing.canvas, x, y, width, height);
    // The edge of the sheet, where drawing stops
    outline((path) => path.rect(x, y, width, height), 1);
    if (performance.now() < ringUntil) {
      outline((path) => path.arc(canvas.width / 2, canvas.height / 2, SIZES[sizes[tool]] * scale / 2, 0, Math.PI * 2), 2);
    }
  }
  function outline(addTo, width) {
    const path = new Path2D();
    addTo(path);
    for (const [line, times] of [['#ffffff', 3], ['#1a1a1a', 1]]) {
      context.strokeStyle = line;
      context.lineWidth = width * times * devicePixelRatio;
      context.stroke(path);
    }
  }
  function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function updateControls() {
    find('sheet-undo').disabled = !drawing.canUndo();
    find('sheet-redo').disabled = !drawing.canRedo();
    find('brush').setAttribute('aria-pressed', String(tool === 'brush'));
    find('eraser').setAttribute('aria-pressed', String(tool === 'eraser'));
    find('size-number').textContent = SIZES[sizes[tool]];
    find('size').value = sizes[tool];
    find('size').setAttribute('aria-valuetext', SIZES[sizes[tool]]);
    find('paint-swatch').style.background = colour;
    pressOnly(document.querySelectorAll('#paint-panel [data-colour]'), (button) => button.dataset.colour === colour);
  }

  function setSize(index) {
    sizes[tool] = Math.min(SIZES.length - 1, Math.max(0, index));
    // A ring in the middle shows how large that is
    ringUntil = performance.now() + RING_TIME;
    setTimeout(redraw, RING_TIME + 20);
    updateControls();
    redraw();
  }

  function setTool(name) { tool = name; updateControls(); }

  function pickColour(hex) {
    colour = hex;
    setTool('brush');
    closePanel();
    find('paint').focus();
  }

  function closePanel() {
    find('paint-panel').hidden = true;
    find('paint').setAttribute('aria-expanded', 'false');
  }

  function showUsed(used) {
    find('used-title').hidden = !used.length;
    find('used-colours').replaceChildren(...used.map((hex) => makeColourButton(COLOURS.find((each) => each.hex === hex), pickColour)));
  }

  const toPoint = ({ x, y, type, pressure }) => ({
    ...toCloth(snapView(view, devicePixelRatio), { x, y }), width: widthFor(SIZES[sizes[tool]], type, pressure),
  });
  let last = null;
  listenDrawing(canvas, {
    strokeStart(point) {
      closePanel();
      last = toPoint(point);
      drawing.start(tool === 'brush' ? colour : null, last);
      redraw();
    },
    strokeMove(point) {
      const next = toPoint(point);
      if (next.x === last.x && next.y === last.y) return;
      last = next;
      drawing.extend(next);
      redraw();
    },
    strokeEnd() {
      onStroke(drawing.finish());
      if (tool === 'brush') showUsed(onColour(colour));
      updateControls();
      redraw();
    },
    strokeCancel() { drawing.cancel(); redraw(); },
    viewStart() { viewAtStart = view; },
    viewMove(from, to, ratio) { view = moveView(viewAtStart, from, to, ratio, SHEET_ZOOM); redraw(); },
    viewEnd() {},
  });

  function zoomBy(ratio) {
    const middle = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    view = moveView(view, middle, middle, ratio, SHEET_ZOOM);
    redraw();
  }
  function fit() {
    view = fitSheet(canvas.clientWidth, canvas.clientHeight, drawing.canvas);
    redraw();
  }

  find('size').max = SIZES.length - 1;
  find('size').addEventListener('input', () => setSize(Number(find('size').value)));
  onClick('size-up', () => setSize(sizes[tool] + 1));
  onClick('size-down', () => setSize(sizes[tool] - 1));
  onClick('brush', () => setTool('brush'));
  onClick('eraser', () => setTool('eraser'));
  onClick('sheet-undo', () => { drawing.undo(); onUndo(); updateControls(); redraw(); });
  onClick('sheet-redo', () => { onStroke(drawing.redo()); updateControls(); redraw(); });
  onClick('sheet-in', () => zoomBy(ZOOM_STEP));
  onClick('sheet-out', () => zoomBy(1 / ZOOM_STEP));
  onClick('sheet-fit', fit);
  onClick('paint', () => {
    find('paint-panel').hidden = !find('paint-panel').hidden;
    find('paint').setAttribute('aria-expanded', String(!find('paint-panel').hidden));
  });
  onClick('paint-close', () => { closePanel(); find('paint').focus(); });
  onClick('done', () => onDone(drawing));
  find('all-colours').append(...COLOURS.map((each) => makeColourButton(each, pickColour)));

  return {
    // motif is the one to edit, or null for a new one. The sheet's screen must be showing.
    // strokes is what was already drawn, if the app closed before Done.
    open({ motif, title, detail, cloth, used, strokes = [] }) {
      background = cloth;
      drawing = createDrawing(motif ? sheetSize(motif.width, motif.height) : sheetSize(0, 0), motif && motif.pictureFor(Infinity), strokes);
      find('sheet-title').textContent = title;
      find('sheet-detail').textContent = detail;
      tool = 'brush';
      colour = strokes.findLast((stroke) => stroke.colour)?.colour || colour;
      closePanel();
      showUsed(used);
      fitCanvas(canvas);
      fit();
      updateControls();
    },
    close() { drawing.close(); drawing = null; },
    closePanel,
    resize() {
      const size = fitCanvas(canvas);
      if (!size || !drawing) return;
      const { before, width, height } = size;
      view = moveView(view, { x: before.width / 2, y: before.height / 2 }, { x: width / 2, y: height / 2 }, 1, SHEET_ZOOM);
      redraw();
    },
  };
}
