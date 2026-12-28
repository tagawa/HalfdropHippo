// Picking, moving, resizing and turning. A selected copy is { id, i, j }: the copy, and the cell it was tapped in.
// An "item" is that copy with x and y where it shows on the cloth, not wrapped into the tile.
import { TILE, cellOffset, wrapPoint, cellsTouching } from './repeat.js';
import { MAX_SIZE } from './picture.js';

const MIN_SIZE = 0.05;

export function rotate(x, y, turn) {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

export function itemsFor(doc, selected) {
  return selected.map(({ id, i, j }) => {
    const copy = doc.copies.find((each) => each.id === id);
    const offset = cellOffset(doc.repeat, i, j);
    return { ...copy, x: copy.x + offset.x, y: copy.y + offset.y };
  });
}

// Puts items back into the pattern, wrapped into the tile
export function settle(doc, items) {
  const changed = new Map();
  const selected = items.map((item) => {
    const { x, y, i, j } = wrapPoint(doc.repeat, item.x, item.y);
    changed.set(item.id, { ...item, x, y });
    return { id: item.id, i, j };
  });
  return { doc: { ...doc, copies: doc.copies.map((copy) => changed.get(copy.id) || copy) }, selected };
}

export function copyBounds(copy, motif) {
  const cos = Math.abs(Math.cos(copy.turn));
  const sin = Math.abs(Math.sin(copy.turn));
  const halfWidth = (motif.width * cos + motif.height * sin) * copy.size / 2;
  const halfHeight = (motif.width * sin + motif.height * cos) * copy.size / 2;
  return { left: copy.x - halfWidth, right: copy.x + halfWidth, top: copy.y - halfHeight, bottom: copy.y + halfHeight };
}

export function selectionBox(items, motifs) {
  if (items.length === 1) {
    const [{ x, y, size, turn, motif }] = items;
    const { width, height } = motifs.get(motif);
    return { x, y, width: width * size, height: height * size, turn };
  }
  const boxes = items.map((item) => copyBounds(item, motifs.get(item.motif)));
  const left = Math.min(...boxes.map((box) => box.left));
  const right = Math.max(...boxes.map((box) => box.right));
  const top = Math.min(...boxes.map((box) => box.top));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top, turn: 0 };
}

export const moveItems = (items, dx, dy) => items.map((item) => ({ ...item, x: item.x + dx, y: item.y + dy }));

// The factor that keeps every item within its size limits
export function allowedFactor(items, factor, motifs) {
  let least = 0;
  let most = Infinity;
  for (const { motif, size } of items) {
    const { width, height } = motifs.get(motif);
    least = Math.max(least, MIN_SIZE / size);
    most = Math.min(most, Math.min(MAX_SIZE, TILE / width, TILE / height) / size);
  }
  return Math.min(most, Math.max(least, factor));
}

export function resizeItems(items, centre, factor, motifs) {
  const allowed = allowedFactor(items, factor, motifs);
  return items.map((item) => ({
    ...item,
    x: centre.x + (item.x - centre.x) * allowed,
    y: centre.y + (item.y - centre.y) * allowed,
    size: item.size * allowed,
  }));
}

export function turnItems(items, centre, angle) {
  return items.map((item) => {
    const place = rotate(item.x - centre.x, item.y - centre.y, angle);
    return { ...item, x: centre.x + place.x, y: centre.y + place.y, turn: item.turn + angle };
  });
}

// Corners clockwise from the top left. reach is how far the top handle stands off the box.
export function handles(box, reach) {
  const place = (x, y) => {
    const point = rotate(x, y, box.turn);
    return { x: box.x + point.x, y: box.y + point.y };
  };
  const halfWidth = box.width / 2;
  const halfHeight = box.height / 2;
  return {
    corners: [
      place(-halfWidth, -halfHeight), place(halfWidth, -halfHeight), place(halfWidth, halfHeight), place(-halfWidth, halfHeight),
    ],
    top: place(0, -halfHeight - reach),
  };
}

// How far a point is outside a box: 0 inside it
function distanceOutside(box, point) {
  const local = rotate(point.x - box.x, point.y - box.y, -box.turn);
  return Math.hypot(Math.max(0, Math.abs(local.x) - box.width / 2), Math.max(0, Math.abs(local.y) - box.height / 2));
}

export const insideBox = (box, point) => distanceOutside(box, point) === 0;

// The top motif with colour at the point, or else the nearest one within reach.
// hasColour(motif, u, v) is asked about a place in the picture, from 0 to 1 each way.
export function pick(doc, motifs, point, reach, hasColour) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const copy of [...doc.copies].reverse()) {
    const motif = motifs.get(copy.motif);
    const bounds = copyBounds(copy, motif);
    const around = {
      left: bounds.left - reach - point.x,
      right: bounds.right + reach - point.x,
      top: bounds.top - reach - point.y,
      bottom: bounds.bottom + reach - point.y,
    };
    for (const { i, j, x, y } of cellsTouching(doc.repeat, around, { width: 0, height: 0 })) {
      const box = {
        x: copy.x + x, y: copy.y + y, width: motif.width * copy.size, height: motif.height * copy.size, turn: copy.turn,
      };
      const distance = distanceOutside(box, point);
      if (distance === 0) {
        const local = rotate(point.x - box.x, point.y - box.y, -box.turn);
        if (hasColour(copy.motif, local.x / box.width + 0.5, local.y / box.height + 0.5)) return { id: copy.id, i, j };
      }
      if (distance <= reach && distance < nearestDistance) {
        nearest = { id: copy.id, i, j };
        nearestDistance = distance;
      }
    }
  }
  return nearest;
}
