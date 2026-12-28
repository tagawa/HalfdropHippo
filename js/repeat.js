// Where copies of the tile go. Sizes are in tile pixels unless a tile size is given.
export const TILE = 3000;

const isOdd = (number) => Math.abs(number % 2) === 1;

export function cellOffset(repeat, i, j, tile = TILE) {
  return {
    x: i * tile + (repeat === 'half-brick' && isOdd(j) ? tile / 2 : 0),
    y: j * tile + (repeat === 'half-drop' && isOdd(i) ? tile / 2 : 0),
  };
}

// Brings a point back into the tile. i and j say which cell it came from.
export function wrapPoint(repeat, x, y) {
  let i;
  let j;
  if (repeat === 'half-brick') {
    j = Math.floor(y / TILE);
    i = Math.floor((x - cellOffset(repeat, 0, j).x) / TILE);
  } else {
    i = Math.floor(x / TILE);
    j = Math.floor((y - cellOffset(repeat, i, 0).y) / TILE);
  }
  const offset = cellOffset(repeat, i, j);
  return { x: x - offset.x, y: y - offset.y, i, j };
}

// Whole steps that make the span low..high overlap 0..limit
function stepsTouching(low, high, limit, tile) {
  const steps = [];
  for (let step = Math.floor(-high / tile) + 1; low + step * tile < limit; step += 1) steps.push(step);
  return steps;
}

// Every cell whose copy of the box shows inside an area that starts at 0, 0
export function cellsTouching(repeat, box, area, tile = TILE) {
  const cells = [];
  const add = (i, j) => cells.push({ i, j, ...cellOffset(repeat, i, j, tile) });
  if (repeat === 'half-brick') {
    for (const j of stepsTouching(box.top, box.bottom, area.height, tile)) {
      const shift = cellOffset(repeat, 0, j, tile).x;
      for (const i of stepsTouching(box.left + shift, box.right + shift, area.width, tile)) add(i, j);
    }
  } else {
    for (const i of stepsTouching(box.left, box.right, area.width, tile)) {
      const shift = cellOffset(repeat, i, 0, tile).y;
      for (const j of stepsTouching(box.top + shift, box.bottom + shift, area.height, tile)) add(i, j);
    }
  }
  return cells;
}

// The smallest file that repeats on its own
export function fileSize(repeat, tile) {
  return {
    width: repeat === 'half-drop' ? tile * 2 : tile,
    height: repeat === 'half-brick' ? tile * 2 : tile,
  };
}
