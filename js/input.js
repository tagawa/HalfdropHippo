// Touch, pencil and mouse input. createGestures holds the rules; connect joins them to the screen.
const TAP_LIMIT = 10;
const PINCH_LIMIT = 30; // a second finger this soon after the first means zoom, not draw

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const place = ({ x, y }) => ({ x, y });

// Fingers on the screen, and the view they move: one finger pans, two also zoom
function createFingers(app) {
  const points = new Map();
  let from = null;
  let startSpread = 1;
  const firstTwo = () => [...points.values()].slice(0, 2);
  function centre() {
    const [a, b = a] = firstTwo();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  function spread() {
    const [a, b] = firstTwo();
    return b ? Math.max(1, distance(a, b)) : 1;
  }
  return {
    points,
    startView() { from = centre(); startSpread = spread(); app.viewStart(); },
    moveView() { app.viewMove(from, centre(), spread() / startSpread); },
  };
}

export function createGestures(app) {
  const fingers = createFingers(app);
  const { points } = fingers;
  let mode = 'idle'; // idle, pending (may be a tap), object (dragging the selection), view, ignore
  let from = null;
  let dragId = null;

  function startView() { mode = 'view'; fingers.startView(); }
  function lift(point, whenPending, whenObject) {
    if (!points.delete(point.id)) return;
    if (mode === 'pending') whenPending();
    if (mode === 'object' && point.id === dragId) { whenObject(); mode = 'ignore'; }
    if (mode === 'view') {
      if (points.size) startView();
      else app.viewEnd();
    }
    if (!points.size) mode = 'idle';
  }

  return {
    down(point) {
      points.set(point.id, place(point));
      if (points.size === 1) {
        mode = 'pending';
        from = place(point);
        dragId = point.id;
      } else if (points.size === 2 && (mode === 'pending' || mode === 'view')) {
        startView();
      }
    },
    move(point) {
      if (!points.has(point.id)) return;
      points.set(point.id, place(point));
      if (mode === 'pending' && distance(from, point) >= TAP_LIMIT) {
        if (app.grab(from)) mode = 'object';
        else { startView(); return; }
      }
      if (mode === 'object' && point.id === dragId) app.dragMove(from, place(point));
      if (mode === 'view') fingers.moveView();
    },
    up(point) { lift(point, () => app.tap(from), () => app.dragEnd(from, place(point))); },
    cancel(point) { lift(point, () => {}, () => app.dragCancel()); },
  };
}

// The motif sheet: one finger draws, two zoom. Once a pencil has been used, fingers only move the sheet.
export function createDrawingGestures(app) {
  const fingers = createFingers(app);
  const { points } = fingers; // not the pencil
  let mode = 'idle'; // idle, draw, pending (may become a view), view, ignore
  let from = null;
  let drawId = null;
  let penUsed = false;

  function startView() { mode = 'view'; fingers.startView(); }
  function startStroke(point) { mode = 'draw'; drawId = point.id; from = place(point); app.strokeStart(point); }
  function lift(point, whenDrawing) {
    points.delete(point.id);
    if (mode === 'draw' && point.id === drawId) { whenDrawing(); mode = 'ignore'; }
    if (mode === 'view') {
      if (points.size) startView();
      else app.viewEnd();
    }
    if (!points.size && mode !== 'draw') mode = 'idle';
  }

  return {
    down(point) {
      if (point.type === 'pen') {
        penUsed = true;
        if (mode === 'draw') app.strokeCancel(); // that was the palm
        if (mode === 'view') app.viewEnd();
        startStroke(point);
        return;
      }
      points.set(point.id, place(point));
      if (mode === 'idle' && !penUsed) startStroke(point);
      else if (mode === 'idle') { mode = 'pending'; from = place(point); }
      else if (points.size === 2 && (mode === 'pending' || mode === 'view')) startView();
      else if (mode === 'draw' && points.size === 2 && points.has(drawId) && distance(from, points.get(drawId)) < PINCH_LIMIT) {
        app.strokeCancel();
        startView();
      }
    },
    move(point) {
      if (points.has(point.id)) points.set(point.id, place(point));
      if (mode === 'draw' && point.id === drawId) app.strokeMove(point);
      if (!points.has(point.id)) return;
      // A palm that rests or slides a little must not move the sheet
      if (mode === 'pending' && distance(from, point) >= TAP_LIMIT) startView();
      if (mode === 'view') fingers.moveView();
    },
    up(point) { lift(point, () => app.strokeEnd()); },
    cancel(point) { lift(point, () => app.strokeCancel()); },
  };
}

function connect(element, gestures) {
  const read = (event) => {
    const box = element.getBoundingClientRect();
    return { id: event.pointerId, x: event.clientX - box.left, y: event.clientY - box.top, type: event.pointerType, pressure: event.pressure };
  };
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    element.setPointerCapture(event.pointerId);
    gestures.down(read(event));
  });
  element.addEventListener('pointermove', (event) => gestures.move(read(event)));
  element.addEventListener('pointerup', (event) => gestures.up(read(event)));
  element.addEventListener('pointercancel', (event) => gestures.cancel(read(event)));
  // Safari zooms the whole page with two fingers unless this is stopped
  document.addEventListener('gesturestart', (event) => event.preventDefault());
}

export const listen = (element, app) => connect(element, createGestures(app));
export const listenDrawing = (element, app) => connect(element, createDrawingGestures(app));
