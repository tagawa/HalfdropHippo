// Opens pictures and gets them ready to draw
import { isAllowedType, levelSizes, scaledSize, trimBox } from './picture.js';
import { newId } from './pattern.js';

const FAINTEST = 20; // below this a pixel looks see-through to a finger

function makeCanvas({ width, height }, options) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', options);
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

async function openImage(blob) {
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  await image.decode();
  return image;
}

// record is what the database keeps: { id, name, width, height, type, bytes }
export async function loadMotif(record) {
  const image = await openImage(new Blob([record.bytes], { type: record.type }));
  const levels = [];
  let last = image;
  for (const size of levelSizes(record.width, record.height)) {
    const { canvas, context } = makeCanvas(size);
    context.drawImage(last, 0, 0, size.width, size.height);
    levels.push(canvas);
    last = canvas;
  }
  const maskSize = { width: last.width, height: last.height };
  const mask = makeCanvas(maskSize, { willReadFrequently: true });
  mask.context.drawImage(last, 0, 0);
  const { data } = mask.context.getImageData(0, 0, maskSize.width, maskSize.height);
  return {
    ...record,
    // The smallest ready-made copy that is still sharp at this many pixels
    pictureFor: (pixels) => levels.findLast((level) => Math.max(level.width, level.height) >= pixels) || image,
    hasColour(u, v) {
      const x = Math.min(maskSize.width - 1, Math.floor(u * maskSize.width));
      const y = Math.min(maskSize.height - 1, Math.floor(v * maskSize.height));
      return data[(y * maskSize.width + x) * 4 + 3] >= FAINTEST;
    },
  };
}

const toBlob = (canvas, type) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('badImage'))), type, 0.95);
});

function paintedBox(context, { width, height }) {
  return trimBox(context.getImageData(0, 0, width, height).data, width, height);
}

async function cutOut(canvas, box, type) {
  const trimmed = makeCanvas(box);
  trimmed.context.drawImage(canvas, -box.x, -box.y);
  const blob = await toBlob(trimmed.canvas, type);
  trimmed.canvas.width = 0;
  return blob;
}

async function makeRecord(blob, id, name, type, { width, height }) {
  return { id, name, width, height, type, bytes: await blob.arrayBuffer() };
}

// Turns a drawing into { record, middle }, or null if nothing is drawn. middle is where the picture's centre was on the sheet.
export async function recordDrawing(canvas, id, name) {
  const box = paintedBox(canvas.getContext('2d'), canvas);
  if (!box) return null;
  const record = await makeRecord(await cutOut(canvas, box, 'image/png'), id, name, 'image/png', box);
  return { record, middle: { x: box.x + box.width / 2, y: box.y + box.height / 2 } };
}

// Turns a chosen file into a record. Throws an Error whose message is a key in words.js.
export async function importFile(file) {
  if (!isAllowedType(file.type)) throw new Error('wrongType');
  let image;
  try {
    image = await openImage(file);
  } catch {
    throw new Error('badImage');
  }
  const { naturalWidth, naturalHeight } = image;
  const size = scaledSize(naturalWidth, naturalHeight);
  let box = { x: 0, y: 0, ...size };
  let blob = file;
  const { canvas, context } = makeCanvas(size, { willReadFrequently: true });
  context.drawImage(image, 0, 0, size.width, size.height);
  if (file.type === 'image/png') box = paintedBox(context, size);
  URL.revokeObjectURL(image.src);
  if (!box) throw new Error('emptyImage');
  // An untouched file is kept as it is, so a JPG doesn't lose quality twice
  if (box.width !== naturalWidth || box.height !== naturalHeight) {
    blob = await cutOut(canvas, box, file.type);
  }
  canvas.width = 0;
  return makeRecord(blob, newId(), file.name.replace(/\.[^.]*$/, '').slice(0, 30), file.type, box);
}
