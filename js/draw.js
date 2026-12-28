// Draws the pattern. The screen and the export both use this, so they can't disagree.
import { cellsTouching } from './repeat.js';
import { copyBounds } from './selection.js';

// Fills an area of cloth, measured in tile pixels from the tile's top left corner
export function drawCloth(context, doc, motifs, area, scale) {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = doc.background;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  for (const copy of doc.copies) {
    const motif = motifs.get(copy.motif);
    const width = motif.width * copy.size;
    const height = motif.height * copy.size;
    const picture = motif.pictureFor(Math.max(width, height) * scale);
    const cos = Math.cos(copy.turn) * scale;
    const sin = Math.sin(copy.turn) * scale;
    for (const { x, y } of cellsTouching(doc.repeat, copyBounds(copy, motif), area)) {
      context.setTransform(cos, sin, -sin, cos, (copy.x + x) * scale, (copy.y + y) * scale);
      context.drawImage(picture, -width / 2, -height / 2, width, height);
    }
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
}

// Repeats one finished tile over a screen canvas. x, y and tile are whole device pixels.
export function repeatTile(context, picture, repeat, { x, y, tile }) {
  const { width, height } = context.canvas;
  const box = { left: x, right: x + tile, top: y, bottom: y + tile };
  for (const cell of cellsTouching(repeat, box, { width, height }, tile)) {
    context.drawImage(picture, x + cell.x, y + cell.y, tile, tile);
  }
}

function strokeTwice(context, path, ratio) {
  // White under black, so it shows on any colour
  for (const [colour, width] of [['#ffffff', 8], ['#1a1a1a', 4]]) {
    context.strokeStyle = colour;
    context.lineWidth = width * ratio;
    context.stroke(path);
  }
}

// Marks the four corners of the tile
export function drawCorners(context, { x, y, tile }, ratio) {
  const arm = Math.min(28 * ratio, tile / 4); // so they stay apart when zoomed out
  const path = new Path2D();
  for (const [cornerX, across] of [[x, arm], [x + tile, -arm]]) {
    for (const [cornerY, down] of [[y, arm], [y + tile, -arm]]) {
      path.moveTo(cornerX + across, cornerY);
      path.lineTo(cornerX, cornerY);
      path.lineTo(cornerX, cornerY + down);
    }
  }
  strokeTwice(context, path, ratio);
}

// corners, top and edge (where the top handle's stalk starts) are in device pixels
export function drawHandles(context, { corners, top, edge }, ratio) {
  const path = new Path2D();
  corners.forEach(({ x, y }, index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  path.moveTo(edge.x, edge.y);
  path.lineTo(top.x, top.y);
  strokeTwice(context, path, ratio);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#1a1a1a';
  context.lineWidth = 4 * ratio;
  for (const { x, y } of [...corners, top]) {
    context.beginPath();
    context.arc(x, y, 12 * ratio, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
}

// The export screen's picture of cloth 110 cm wide, with a ruler above it
export function drawPreview(canvas, doc, motifs, cm, ratio) {
  const context = canvas.getContext('2d');
  const wide = 110;
  const ruler = 48 * ratio;
  const margin = 16 * ratio; // room for the end labels
  const cloth = canvas.width - margin * 2;
  const tile = 2 * Math.round(cloth * cm / wide / 2);
  const picture = document.createElement('canvas');
  picture.width = tile;
  picture.height = tile;
  drawCloth(picture.getContext('2d'), doc, motifs, { width: 3000, height: 3000 }, tile / 3000);

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.beginPath();
  context.rect(margin, ruler, cloth, canvas.height - ruler);
  context.clip();
  repeatTile(context, picture, doc.repeat, { x: margin, y: ruler, tile });
  context.restore();
  const frame = new Path2D();
  frame.rect(margin + 2 * ratio, ruler + 2 * ratio, tile - 4 * ratio, tile - 4 * ratio);
  strokeTwice(context, frame, ratio);

  context.fillStyle = '#1a1a1a';
  context.font = `600 ${17 * ratio}px system-ui, sans-serif`;
  for (let mark = 0; mark <= wide; mark += 10) {
    const x = margin + cloth * mark / wide;
    const labelled = mark === wide || (mark % 20 === 0 && mark < 100);
    context.fillRect(x - ratio, ruler - (labelled ? 16 : 8) * ratio, 2 * ratio, (labelled ? 16 : 8) * ratio);
    if (!labelled) continue;
    context.textAlign = mark === wide ? 'right' : 'center';
    context.fillText(mark === wide ? `${wide} cm` : mark, mark === wide ? x + margin : x, 20 * ratio);
  }
}
