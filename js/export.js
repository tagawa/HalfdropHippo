// Makes the JPG file
import { TILE, fileSize } from './repeat.js';
import { drawCloth } from './draw.js';

const QUALITY = 0.92;

export const PRINT_SIZES = [
  { dpi: 300, cm: 25.4, tile: 3000 },
  { dpi: 200, cm: 38.1, tile: 3000 },
  { dpi: 150, cm: 50.8, tile: 3000 },
  { dpi: 150, cm: 25.4, tile: 1500 },
];

// Browsers write no DPI, or 72. This puts a fresh JFIF header first and drops any old one.
// Exif goes too, because it can hold a second DPI that disagrees.
export function setJpegDpi(bytes, dpi) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPG');
  const high = dpi >> 8;
  const low = dpi & 0xff;
  const parts = [
    bytes.subarray(0, 2),
    new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, high, low, high, low, 0, 0]),
  ];
  let at = 2;
  // 0xda starts the picture itself, which must be copied untouched
  while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
    const length = 2 + (bytes[at + 2] << 8) + bytes[at + 3];
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (name !== 'JFIF' && name !== 'Exif') parts.push(bytes.subarray(at, at + length));
    at += length;
  }
  parts.push(bytes.subarray(at));
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let end = 0;
  for (const part of parts) { result.set(part, end); end += part.length; }
  return result;
}

export async function makeJpg(doc, motifs, { dpi, tile }) {
  const size = fileSize(doc.repeat, tile);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    drawCloth(context, doc, motifs, fileSize(doc.repeat, TILE), tile / TILE);
    // A canvas that is too big for the browser stays empty without any error
    if (context.getImageData(size.width - 1, size.height - 1, 1, 1).data[3] !== 255) throw new Error('Canvas too big');
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', QUALITY); });
    if (!blob) throw new Error('No JPG');
    return new Blob([setJpegDpi(new Uint8Array(await blob.arrayBuffer()), dpi)], { type: 'image/jpeg' });
  } finally {
    canvas.width = 0; // Safari holds the memory until the canvas is emptied
  }
}
