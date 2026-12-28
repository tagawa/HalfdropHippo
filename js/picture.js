// Sizes and trimming for imported pictures
import { TILE } from './repeat.js';

export const MAX_SIZE = 2;
const LONGEST = 3000;
const SHEET = 2000;
const LARGEST_LEVEL = 1024;
const SMALLEST_LEVEL = 128;

export const isAllowedType = (type) => type === 'image/png' || type === 'image/jpeg';

export function scaledSize(width, height) {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// The part of the picture that is not see-through, or null if there is none
export function trimBox(data, width, height) {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

// Ready-made smaller copies, each half the last. Shrinking a picture a lot in one go looks rough.
export function levelSizes(width, height) {
  const sizes = [];
  let size = { width, height };
  while (Math.max(size.width, size.height) > SMALLEST_LEVEL) {
    size = { width: Math.max(1, Math.round(size.width / 2)), height: Math.max(1, Math.round(size.height / 2)) };
    if (Math.max(size.width, size.height) <= LARGEST_LEVEL) sizes.push(size);
  }
  return sizes;
}

export function startSize(width, height) {
  return Math.min(MAX_SIZE, TILE * 0.3 / Math.max(width, height));
}

export const sheetSize = (width, height) => ({ width: Math.max(SHEET, width), height: Math.max(SHEET, height) });
