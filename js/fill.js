// The Fill tool's sums: which pixels a tap fills, and what happens at their edges. Imports nothing, so tests can load changed copies.
const MATCH = 12; // levels of 255. The closest two of the named colours are 14 apart
const EDGE = 2; // how far from the filled area blended pixels are corrected
const LARGEST = 2e6; // bytes in one fill's record
const RECORD = 8; // bytes for each run and each edge pixel

const hexRgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const clamp = (value) => Math.min(255, Math.max(0, Math.round(value)));

// { fill }, { problem }, or null if that pixel already has the colour.
// A fill's runs are pairs: first pixel and length. Edge pixels are places, and their final colours in one number each.
export function makeFill({ data, width, height }, x, y, hex) {
  const start = y * width + x;
  const old = [...data.subarray(start * 4, start * 4 + 4)];
  const fresh = [...hexRgb(hex), 255];
  if (old.every((level, c) => level === fresh[c])) return null;
  const empty = old[3] <= MATCH;
  const matches = empty ? (p) => data[p * 4 + 3] <= MATCH : (p) => {
    const q = p * 4;
    return Math.abs(data[q] - old[0]) <= MATCH && Math.abs(data[q + 1] - old[1]) <= MATCH
      && Math.abs(data[q + 2] - old[2]) <= MATCH && Math.abs(data[q + 3] - old[3]) <= MATCH;
  };

  // Spread out from the tapped pixel, a row at a time
  const inside = new Uint8Array(width * height);
  const runs = [];
  const waiting = [start];
  while (waiting.length) {
    const p = waiting.pop();
    if (inside[p]) continue;
    const row = p - (p % width);
    let left = p;
    let right = p;
    while (left > row && matches(left - 1)) left -= 1;
    while (right < row + width - 1 && matches(right + 1)) right += 1;
    if (empty && (left === row || right === row + width - 1 || row === 0 || row === width * (height - 1))) return { problem: 'fillGap' };
    inside.fill(1, left, right + 1);
    runs.push(left, right - left + 1);
    if (runs.length / 2 * RECORD > LARGEST) return { problem: 'fillSpecks' };
    for (const shift of [-width, width]) {
      if (row + shift < 0 || row + shift >= width * height) continue;
      let open = false;
      for (let next = left + shift; next <= right + shift; next += 1) {
        const good = !inside[next] && matches(next);
        if (good && !open) waiting.push(next);
        open = good;
      }
    }
  }

  // Colours multiplied by opacity, so that an edge against empty sheet stays soft
  const multiplied = (p) => {
    const q = p * 4;
    const share = data[q + 3] / 255;
    return [data[q] * share, data[q + 1] * share, data[q + 2] * share, data[q + 3]];
  };
  const oldColour = multiplied(start);
  const gapFrom = (colour) => colour.reduce((sum, level, c) => sum + (level - oldColour[c]) ** 2, 0);

  // The pixel nearby, outside the area, that differs most from the old colour
  function neighbour(p) {
    const across = p % width;
    const down = (p - across) / width;
    let found = null;
    let farthest = 0;
    for (let v = Math.max(0, down - EDGE); v <= Math.min(height - 1, down + EDGE); v += 1) {
      for (let u = Math.max(0, across - EDGE); u <= Math.min(width - 1, across + EDGE); u += 1) {
        if (inside[v * width + u]) continue;
        const colour = multiplied(v * width + u);
        const gap = gapFrom(colour);
        if (gap > farthest) { farthest = gap; found = colour; }
      }
    }
    return { colour: found, gap: farthest };
  }

  function corrected(p) {
    const now = multiplied(p);
    if (empty) return now.map((level, c) => level + fresh[c] * (1 - now[3] / 255)); // the new colour, underneath
    const { colour, gap } = neighbour(p);
    if (!colour) return now;
    const along = now.reduce((sum, level, c) => sum + (level - oldColour[c]) * (colour[c] - oldColour[c]), 0) / gap;
    const share = 1 - Math.min(1, Math.max(0, along)); // how much of this pixel is the old colour
    return now.map((level, c) => level + share * (fresh[c] - oldColour[c]));
  }

  const edgeAt = [];
  const edgeColour = [];
  const seen = new Uint8Array(width * height);
  function correct(p) {
    if (inside[p] || seen[p] || matches(p)) return; // one that matches but wasn't reached is across a thin line
    seen[p] = 1;
    const [r, g, b, a] = corrected(p);
    const levels = a > 0 ? [r, g, b].map((level) => clamp(level * 255 / a)) : [0, 0, 0];
    if ([...levels, clamp(a)].every((level, c) => level === data[p * 4 + c])) return;
    edgeAt.push(p);
    edgeColour.push(((clamp(a) << 24) | (levels[2] << 16) | (levels[1] << 8) | levels[0]) >>> 0);
  }
  for (let r = 0; r < runs.length; r += 2) {
    const across = runs[r] % width;
    const down = (runs[r] - across) / width;
    for (let v = Math.max(0, down - EDGE); v <= Math.min(height - 1, down + EDGE); v += 1) {
      const end = Math.min(width, across + runs[r + 1] + EDGE);
      for (let u = Math.max(0, across - EDGE); u < end; u += 1) correct(v * width + u);
    }
    if ((runs.length / 2 + edgeAt.length) * RECORD > LARGEST) return { problem: 'fillSpecks' };
  }

  return {
    fill: {
      colour: hex, width, runs: Uint32Array.from(runs), edgeAt: Uint32Array.from(edgeAt), edgeColour: Uint32Array.from(edgeColour),
      bytes: (runs.length / 2 + edgeAt.length) * RECORD,
    },
  };
}
