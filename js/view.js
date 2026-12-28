// The view: where the first tile sits on screen (x, y) and how wide it is (tile), in screen pixels.
import { TILE } from './repeat.js';

const CLOTH_ZOOM = { smallest: 100, largest: 1500 };
export const SHEET_ZOOM = { smallest: 300, largest: 6000 };

export function fitView(width, height) {
  const tile = Math.min(width, height) * 0.54;
  return { x: (width - tile) / 2, y: (height - tile) / 2, tile };
}

// The motif sheet uses the same kind of view, so its positions are in sheet pixels
export function fitSheet(width, height, sheet) {
  const scale = Math.min(width / sheet.width, height / sheet.height) * 0.9;
  return { x: (width - sheet.width * scale) / 2, y: (height - sheet.height * scale) / 2, tile: TILE * scale };
}

export function toCloth(view, point) {
  return { x: (point.x - view.x) * TILE / view.tile, y: (point.y - view.y) * TILE / view.tile };
}

export function toScreen(view, point) {
  return { x: view.x + point.x * view.tile / TILE, y: view.y + point.y * view.tile / TILE };
}

// Moves the cloth that was under "from" to "to", zooming by ratio
export function moveView(start, from, to, ratio, { smallest, largest } = CLOTH_ZOOM) {
  const tile = Math.min(largest, Math.max(smallest, start.tile * ratio));
  const zoom = tile / start.tile;
  return { x: to.x - (from.x - start.x) * zoom, y: to.y - (from.y - start.y) * zoom, tile };
}

// Whole device pixels stop hairline gaps between tiles. Even, so half a tile is whole too.
export function snapView(view, pixelRatio) {
  return {
    x: Math.round(view.x * pixelRatio) / pixelRatio,
    y: Math.round(view.y * pixelRatio) / pixelRatio,
    tile: 2 * Math.round(view.tile * pixelRatio / 2) / pixelRatio,
  };
}
