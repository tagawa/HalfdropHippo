// Connects the screen to everything else
import { TILE, cellOffset, fileSize, wrapPoint } from './repeat.js';
import { fitView, moveView, snapView, toCloth, toScreen } from './view.js';
import {
  handles, insideBox, itemsFor, moveItems, pick, resizeItems, selectionBox, settle, turnItems,
} from './selection.js';
import {
  START_BACKGROUND, addCopy, addMotif, addProblem, countCopies, createHistory, deleteCopies, duplicateCopies, newId, newPattern,
  recentColours, removeMotif, replaceMotif,
} from './pattern.js';
import { startSize } from './picture.js';
import { importFile, loadMotif, recordDrawing } from './motif.js';
import { drawCloth, drawCorners, drawHandles, drawPreview, repeatTile } from './draw.js';
import { PRINT_SIZES, makeJpg } from './export.js';
import { listen } from './input.js';
import { openDrawingStore, openStore } from './store.js';
import { COLOURS } from './colours.js';
import { WORDS } from './words.js';
import { createSheet } from './sheet.js';
import { fillWords, find, fitCanvas, makeButton, makeColourButton, onClick, pressOnly, showMessage } from './dom.js';

const REACH = 24; // how far a tap can miss a motif, in screen pixels
const HANDLE_REACH = 32;
const TOP_HANDLE = 40;
const ZOOM_STEP = 1.25;

const canvas = find('cloth');
const context = canvas.getContext('2d');
const tilePicture = document.createElement('canvas');

let store = null;
let pattern = newPattern(WORDS.patternName);
let history = createHistory(pattern.doc);
let doc = pattern.doc; // what shows now; ahead of history during a drag
let selected = [];
let view = fitView(1, 1);
let viewMoving = false;
let drawnDoc = null;
let drawnTile = 0;
let frame = 0;
const motifs = new Map();

const screenView = () => snapView(view, devicePixelRatio);

// ---------- Drawing ----------

function draw() {
  frame = 0;
  const ratio = devicePixelRatio;
  const now = screenView();
  const tile = Math.round(now.tile * ratio);
  // While zooming, the last picture of the tile is stretched. It is made sharp when the fingers lift.
  if (drawnDoc !== doc || (tile !== drawnTile && !viewMoving)) {
    tilePicture.width = tile;
    tilePicture.height = tile;
    drawCloth(tilePicture.getContext('2d'), doc, motifs, { width: TILE, height: TILE }, tile / TILE);
    drawnDoc = doc;
    drawnTile = tile;
  }
  const place = { x: Math.round(now.x * ratio), y: Math.round(now.y * ratio), tile };
  repeatTile(context, tilePicture, doc.repeat, place);
  if (selected.length) {
    const box = selectionBox(itemsFor(doc, selected), motifs);
    const toDevice = (point) => {
      const { x, y } = toScreen(now, point);
      return { x: x * ratio, y: y * ratio };
    };
    const { corners, top } = handles(box, TOP_HANDLE * TILE / now.tile);
    drawHandles(context, { corners: corners.map(toDevice), top: toDevice(top), edge: toDevice(handles(box, 0).top) }, ratio);
  } else if (doc.copies.length) {
    drawCorners(context, place, ratio);
  }
}

function redraw() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function resize() {
  const size = fitCanvas(canvas);
  if (!size) return; // another screen is showing
  const { before, width, height } = size;
  view = moveView(view, { x: before.width / 2, y: before.height / 2 }, { x: width / 2, y: height / 2 }, 1);
  redraw();
}

// ---------- Changes and saving ----------

let saving = false;
let saveAgain = false;
async function save() {
  document.body.dataset.saved = 'no';
  saveAgain = true;
  if (saving) return;
  saving = true;
  try {
    while (saveAgain) {
      saveAgain = false;
      if (!store) throw new Error('No database');
      await store.save({ ...pattern, doc: history.current() }, history.current().motifs.map((id) => motifs.get(id)));
    }
    document.body.dataset.saved = 'yes';
    // Only once the motif is safely in the pattern
    if (drawingPlaced) { drawingPlaced = false; saveDrawing((drawings) => drawings.clear()); }
  } catch (error) {
    console.warn(error);
    // On the sheet, exporting is not the way to keep the work
    showMessage(find('sheet').hidden ? WORDS.notSaved : WORDS.drawingNotSaved);
  }
  saving = false;
}

function show(newDoc, newSelected) {
  doc = newDoc;
  const here = new Set(doc.copies.map(({ id }) => id));
  selected = newSelected.filter(({ id }) => here.has(id));
  updateControls();
  redraw();
}

function change(newDoc, newSelected = selected) {
  history.add(newDoc);
  show(newDoc, newSelected);
  save();
}

// ---------- Panels ----------

const panels = { 'repeat-panel': 'open-repeat', 'motifs-panel': 'open-motifs', 'colour-panel': 'open-motifs' };

function openPanel(id) {
  for (const [panel, opener] of Object.entries(panels)) {
    find(panel).hidden = panel !== id;
    find(opener).setAttribute('aria-expanded', String(id !== null && panels[id] === opener));
  }
}

function closePanel() {
  const open = Object.keys(panels).find((panel) => !find(panel).hidden);
  openPanel(null);
  if (open) find(panels[open]).focus();
}

function makeChoice(title, text) {
  const choice = document.createElement('span');
  const first = document.createElement('b');
  const second = document.createElement('span');
  choice.className = 'choice';
  first.textContent = title;
  second.textContent = text;
  choice.append(first, second);
  return choice;
}

function repeatDiagram(repeat) {
  const make = (name, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const svg = make('svg', { viewBox: '0 0 84 68', 'aria-hidden': 'true' });
  svg.append(make('rect', { width: 84, height: 68, fill: START_BACKGROUND }));
  for (let i = -1; i < 4; i += 1) {
    for (let j = -1; j < 4; j += 1) {
      const { x, y } = cellOffset(repeat, i, j, 28);
      svg.append(make('path', { d: 'M4 24V16Q4 4 16 4H24V12Q24 24 12 24Z', fill: '#4a2145', transform: `translate(${x} ${y})` }));
    }
  }
  return svg;
}

for (const [repeat, [title, text]] of Object.entries(WORDS.repeats)) {
  const button = makeButton('', () => { if (doc.repeat !== repeat) change({ ...doc, repeat }); });
  button.dataset.repeat = repeat;
  button.append(repeatDiagram(repeat), makeChoice(title, text));
  find('repeat-choices').append(button);
}

find('colours').append(...COLOURS.map((each) => makeColourButton(each, (hex) => {
  if (doc.background !== hex) change({ ...doc, background: hex });
})));

function listMotifs() {
  find('motif-list').replaceChildren(...doc.motifs.map((id) => {
    const motif = motifs.get(id);
    const count = countCopies(doc, id);
    const row = document.createElement('li');
    row.className = 'row';

    const thumb = document.createElement('canvas');
    thumb.className = 'thumb';
    thumb.width = 128;
    thumb.height = 128;
    thumb.style.background = doc.background;
    const scale = 112 / Math.max(motif.width, motif.height);
    const [width, height] = [motif.width * scale, motif.height * scale];
    thumb.getContext('2d').drawImage(motif.pictureFor(112), 64 - width / 2, 64 - height / 2, width, height);

    const text = document.createElement('div');
    text.className = 'row-text';
    for (const words of [motif.name, WORDS.copies(count)]) {
      const line = document.createElement('p');
      line.textContent = words;
      text.append(line);
    }
    row.append(thumb, text);
    if (!count) {
      const remove = makeButton(WORDS.remove, () => change(removeMotif(doc, id)));
      remove.className = 'outlined';
      remove.setAttribute('aria-label', WORDS.removeNamed(motif.name));
      row.append(remove);
    } else {
      const edit = makeButton(WORDS.edit, () => openSheet(id));
      edit.className = 'outlined';
      edit.setAttribute('aria-label', WORDS.editNamed(motif.name));
      row.append(edit);
    }
    const add = makeButton(WORDS.add, () => {
      const problem = addProblem(doc, { copies: 1 });
      if (problem) showMessage(WORDS[problem]);
      else placeInMiddle(addCopy, id);
    });
    add.className = 'outlined';
    add.setAttribute('aria-label', WORDS.addNamed(motif.name));
    row.append(add);
    return row;
  }));
}

function updateControls() {
  find('undo').disabled = !history.canUndo();
  find('redo').disabled = !history.canRedo();
  find('selection-bar').hidden = !selected.length;
  if (selected.length) {
    const first = doc.copies.find(({ id }) => id === selected[0].id);
    find('edit').hidden = !motifToEdit();
    find('selection-name').textContent = selected.length > 1 ? WORDS.manySelected(selected.length) : motifs.get(first.motif).name;
  }
  pressOnly(find('repeat-choices').children, (button) => button.dataset.repeat === doc.repeat);
  pressOnly(find('colours').children, (button) => button.dataset.colour === doc.background);
  find('background-swatch').style.background = doc.background;
  find('background-name').textContent = COLOURS.find(({ hex }) => hex === doc.background).en;
  listMotifs();
}

// ---------- Adding ----------

// add is addMotif or addCopy
function placeInMiddle(add, id) {
  const { width, height } = motifs.get(id);
  const middle = toCloth(screenView(), { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });
  const { x, y, i, j } = wrapPoint(doc.repeat, middle.x, middle.y);
  const added = add(doc, id, { x, y, size: startSize(width, height) });
  change(added.doc, [{ id: added.id, i, j }]);
}

function chooseImage() {
  const problem = addProblem(doc, { motifs: 1, copies: 1 });
  if (problem) showMessage(WORDS[problem]);
  else find('file').click();
}

find('file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const motif = await loadMotif(await importFile(file));
    motifs.set(motif.id, motif);
    find('message').hidden = true;
    showTools();
    placeInMiddle(addMotif, motif.id);
  } catch (error) {
    showMessage(WORDS[error.message] || WORDS.badImage);
  }
  event.target.value = ''; // so the same file can be chosen again
});

function showTools() {
  find('start').hidden = true;
  find('tools').hidden = false;
}

// ---------- Drawing a motif ----------

let drawingStore = null; // keeps an unfinished drawing
let drawingPlaced = false;
let warned = false;
let sheetId = null; // becomes the id of the motif
let editing = null; // the id of the motif on the sheet, or null for a new one

function drawingNotSaved(error) {
  console.warn(error);
  if (!warned && !find('sheet').hidden) showMessage(WORDS.drawingNotSaved);
  warned = true;
}

// Each write to the drawing's own store goes through here, so the page knows when all of them are done
let writes = 0;
function saveDrawing(action) {
  if (!drawingStore) { drawingNotSaved(new Error('No database')); return; }
  writes += 1;
  document.body.dataset.drawing = 'saving';
  action(drawingStore);
}
function drawingSaved() {
  writes = Math.max(0, writes - 1);
  if (!writes) document.body.dataset.drawing = 'saved';
}

// The one motif that is selected, however many copies of it, or null
function motifToEdit() {
  const kinds = new Set(selected.map(({ id }) => doc.copies.find((copy) => copy.id === id).motif));
  return kinds.size === 1 ? [...kinds][0] : null;
}

function openSheet(id) {
  const problem = id ? null : addProblem(doc, { motifs: 1, copies: 1 });
  if (problem) { showMessage(WORDS[problem]); return; }
  warned = false;
  drawingPlaced = false;
  showSheet({ id: newId(), editing: id });
  saveDrawing((drawings) => drawings.begin({ id: sheetId, editing }));
}

function showSheet(sheetNow) {
  ({ id: sheetId, editing } = sheetNow);
  const motif = editing && motifs.get(editing);
  openPanel(null);
  showScreen('sheet');
  sheet.open({
    motif,
    title: motif ? WORDS.editNamed(motif.name) : WORDS.newMotif,
    detail: motif ? WORDS.changesCopies(countCopies(doc, editing)) : pattern.name,
    cloth: doc.background,
    used: pattern.colours || [],
  });
}

const sheet = createSheet({
  onColour(hex) {
    if (pattern.colours?.[0] !== hex) {
      pattern = { ...pattern, colours: recentColours(pattern.colours || [], hex) };
      save();
    }
    return pattern.colours;
  },
  onStroke: (stroke) => saveDrawing((drawings) => drawings.add(stroke)),
  onUndo: () => saveDrawing((drawings) => drawings.removeLast()),
  async onDone(drawing) {
    if (find('done').disabled) return;
    if (!drawing.changed()) { closeSheet(); saveDrawing((drawings) => drawings.clear()); return; }
    find('done').disabled = true;
    find('sheet').inert = true; // no more strokes while the picture is made
    try {
      const name = editing ? motifs.get(editing).name : WORDS.drawingName(doc.motifs.length + 1);
      const result = await recordDrawing(drawing.canvas, sheetId, name);
      if (result) {
        const motif = await loadMotif(result.record);
        motifs.set(motif.id, motif);
        const { middle } = drawing;
        closeSheet();
        drawingPlaced = true;
        if (editing) {
          change(replaceMotif(doc, editing, motif.id, motif, { x: result.middle.x - middle.x, y: result.middle.y - middle.y }));
        } else {
          showTools();
          placeInMiddle(addMotif, motif.id);
        }
      } else if (editing) {
        showMessage(WORDS.emptyDrawing);
      } else {
        closeSheet();
        saveDrawing((drawings) => drawings.clear());
      }
    } catch (error) {
      console.warn(error);
      showMessage(WORDS.drawingFailed);
    }
    find('done').disabled = false;
    find('sheet').inert = false;
  },
});

function closeSheet() {
  showScreen('pattern');
  sheet.close();
}

// ---------- Touch ----------

let drag = null;

function grab(from) {
  if (!selected.length) return false;
  const now = screenView();
  const point = toCloth(now, from);
  const items = itemsFor(doc, selected);
  const box = selectionBox(items, motifs);
  const inside = insideBox(box, point);
  const { corners, top } = handles(box, TOP_HANDLE * TILE / now.tile);
  // Inside a small motif, handles take less room so it can still be moved
  const reach = (inside ? HANDLE_REACH / 2 : HANDLE_REACH) * TILE / now.tile;
  const near = [...corners, top]
    .map((handle) => ({ handle, distance: Math.hypot(handle.x - point.x, handle.y - point.y) }))
    .filter(({ distance }) => distance <= reach)
    .sort((a, b) => a.distance - b.distance)[0];
  let kind = null;
  if (near) kind = near.handle === top ? 'turn' : 'resize';
  else if (inside || selected.some(({ id }) => id === hit(from)?.id)) kind = 'move';
  if (!kind) return false;
  drag = { kind, items, centre: { x: box.x, y: box.y }, doc, selected };
  return true;
}

function hit(point) {
  const now = screenView();
  return pick(doc, motifs, toCloth(now, point), REACH * TILE / now.tile, (id, u, v) => motifs.get(id).hasColour(u, v));
}

function dragged(from, to) {
  const now = screenView();
  const start = toCloth(now, from);
  const end = toCloth(now, to);
  const { kind, items, centre } = drag;
  if (kind === 'move') return settle(drag.doc, moveItems(items, end.x - start.x, end.y - start.y));
  if (kind === 'turn') {
    const angle = Math.atan2(end.y - centre.y, end.x - centre.x) - Math.atan2(start.y - centre.y, start.x - centre.x);
    return settle(drag.doc, turnItems(items, centre, angle));
  }
  const factor = Math.hypot(end.x - centre.x, end.y - centre.y) / Math.hypot(start.x - centre.x, start.y - centre.y);
  return settle(drag.doc, resizeItems(items, centre, factor, motifs));
}

function tap(point) {
  const found = hit(point);
  if (!found) selected = [];
  else if (!selected.some(({ id }) => id === found.id)) selected = [...selected, found];
  else if (selected.length > 1) selected = selected.filter(({ id }) => id !== found.id);
  else selected = [found]; // the same motif in another tile: the handles go there
  updateControls();
  redraw();
}

let viewAtStart = view;
listen(canvas, {
  grab,
  tap,
  dragMove(from, to) {
    ({ doc, selected } = dragged(from, to));
    redraw();
  },
  dragEnd(from, to) {
    const result = dragged(from, to);
    drag = null;
    change(result.doc, result.selected);
  },
  dragCancel() {
    show(drag.doc, drag.selected);
    drag = null;
  },
  viewStart() { viewAtStart = view; viewMoving = true; },
  viewMove(from, to, ratio) { view = moveView(viewAtStart, from, to, ratio); redraw(); },
  viewEnd() { viewMoving = false; redraw(); },
});

function zoomBy(ratio) {
  const middle = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
  view = moveView(view, middle, middle, ratio);
  redraw();
}

// ---------- Export ----------

let finishedAddress = null;

function showScreen(id) {
  for (const screen of ['pattern', 'sheet', 'export', 'save']) find(screen).hidden = screen !== id;
  if (id === 'pattern') resize();
  if (id === 'export') updateExport();
}

function updateExport() {
  const size = PRINT_SIZES[pattern.printSize];
  pressOnly(find('print-sizes').children, (button) => button === find('print-sizes').children[pattern.printSize]);
  const { width, height } = fileSize(doc.repeat, size.tile);
  find('file-size').textContent = WORDS.pixels(width, height);
  const preview = find('preview');
  preview.width = Math.round(preview.clientWidth * devicePixelRatio);
  preview.height = Math.round(preview.clientHeight * devicePixelRatio);
  drawPreview(preview, doc, motifs, size.cm, devicePixelRatio);
}

PRINT_SIZES.forEach(({ dpi, cm }, index) => {
  const button = makeButton('', () => {
    pattern = { ...pattern, printSize: index };
    updateExport();
    save();
  });
  button.append(makeChoice(WORDS.printSizeName(dpi, cm), WORDS.printSizes[index]));
  find('print-sizes').append(button);
});

find('export-jpg').addEventListener('click', async () => {
  const button = find('export-jpg');
  const label = button.querySelector('span');
  button.disabled = true;
  find('export-back').disabled = true;
  label.textContent = WORDS.exporting;
  // Two frames, so the words show before the heavy work starts
  await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
  try {
    const blob = await makeJpg(doc, motifs, PRINT_SIZES[pattern.printSize]);
    finishedAddress = URL.createObjectURL(blob);
    find('finished').src = finishedAddress;
    find('finished').alt = WORDS.finished;
    showScreen('save');
    find('save-back').focus();
  } catch (error) {
    console.warn(error);
    showMessage(WORDS.exportFailed);
  }
  button.disabled = false;
  find('export-back').disabled = false;
  label.textContent = WORDS.exportJpg;
});

// ---------- Buttons ----------

onClick('start-draw', () => openSheet(null));
onClick('new-motif', () => openSheet(null));
onClick('edit', () => openSheet(motifToEdit()));
onClick('start-add', chooseImage);
onClick('add-image', chooseImage);
onClick('undo', () => { show(history.undo(), selected); save(); });
onClick('redo', () => { show(history.redo(), selected); save(); });
onClick('zoom-in', () => zoomBy(ZOOM_STEP));
onClick('zoom-out', () => zoomBy(1 / ZOOM_STEP));
onClick('fit', () => { view = fitView(canvas.clientWidth, canvas.clientHeight); redraw(); });
onClick('duplicate', () => {
  const problem = addProblem(doc, { copies: selected.length });
  if (problem) { showMessage(WORDS[problem]); return; }
  const result = duplicateCopies(doc, selected);
  change(result.doc, result.selected);
});
onClick('delete', () => change(deleteCopies(doc, selected), []));
onClick('open-repeat', () => (find('repeat-panel').hidden ? openPanel('repeat-panel') : closePanel()));
onClick('open-motifs', () => (find('motifs-panel').hidden && find('colour-panel').hidden ? openPanel('motifs-panel') : closePanel()));
onClick('change-background', () => { openPanel('colour-panel'); find('colour-panel').querySelector('.close').focus(); });
onClick('open-export', () => { openPanel(null); showScreen('export'); });
onClick('export-back', () => showScreen('pattern'));
onClick('save-back', () => {
  showScreen('pattern');
  find('finished').removeAttribute('src');
  URL.revokeObjectURL(finishedAddress);
});
for (const button of document.querySelectorAll('.close')) button.addEventListener('click', closePanel);
find('message').querySelector('button').addEventListener('click', () => { find('message').hidden = true; });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { closePanel(); sheet.closePanel(); } });
addEventListener('resize', () => {
  if (!find('export').hidden) updateExport();
  resize();
  sheet.resize();
});

// ---------- Start ----------

async function openUnfinished() {
  try {
    drawingStore = await openDrawingStore(drawingSaved, (error) => { drawingSaved(); drawingNotSaved(error); });
    const unfinished = await drawingStore.load();
    if (!unfinished) return;
    const { id, editing: old } = unfinished;
    // Already placed, if the app closed between saving the pattern and clearing the drawing
    if (doc.motifs.includes(id) || (old && !doc.motifs.includes(old))) {
      saveDrawing((drawings) => drawings.clear());
      return;
    }
    showSheet(unfinished);
    find('sheet').inert = true; // until every step is back
    try {
      await drawingStore.eachStep(sheet.addSaved);
      sheet.showSaved();
    } catch (error) {
      closeSheet();
      throw error;
    } finally {
      find('sheet').inert = false;
    }
  } catch (error) {
    console.warn(error);
  }
}

async function start() {
  document.title = WORDS.appName;
  fillWords();
  find('tools').hidden = true;
  try {
    const opened = await openStore();
    const saved = await opened.load();
    if (saved) {
      for (const motif of await Promise.all(saved.motifs.map(loadMotif))) motifs.set(motif.id, motif);
      pattern = saved.pattern;
      history = createHistory(pattern.doc);
      doc = pattern.doc;
      await opened.dropUnused(doc.motifs);
    }
    store = opened; // only now, so a pattern that failed to open is never saved over
  } catch (error) {
    console.warn(error);
    showMessage(WORDS.notOpened);
  }
  if (doc.motifs.length) showTools();
  else find('start').hidden = false;
  resize();
  view = fitView(canvas.clientWidth, canvas.clientHeight);
  updateControls();
  if (store) await openUnfinished();
  document.body.dataset.ready = 'yes';
}

start();
