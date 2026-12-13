// Makes a plain background see-through: starting from chosen points it spreads over touching pixels of nearly the same
// colour. Works on the raw RGBA bytes of a canvas, so nothing is sent anywhere.

type Rgb = [number, number, number];

function distance(d: Uint8ClampedArray, i: number, c: Rgb): number {
  return Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));
}

export function colourAt(d: Uint8ClampedArray, width: number, x: number, y: number): Rgb {
  const i = (y * width + x) * 4;
  return [d[i], d[i + 1], d[i + 2]];
}

/** Clears every pixel of `colour` that is connected to one of the start pixels (pixel numbers, y * width + x). */
function spread(d: Uint8ClampedArray, width: number, height: number, starts: number[], colour: Rgb, tolerance: number) {
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const edge: number[] = [];
  const visit = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    if (d[i + 3] === 0) { stack.push(p); return; } // already clear: walk through it
    if (distance(d, i, colour) <= tolerance) { d[i + 3] = 0; stack.push(p); } else edge.push(i);
  };
  starts.forEach(visit);
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
  soften(d, edge, colour, tolerance);
}

/** The rim left around the subject is faded, so the cut does not look jagged. */
function soften(d: Uint8ClampedArray, edge: number[], colour: Rgb, tolerance: number) {
  const reach = tolerance * 1.8;
  for (const i of edge) {
    const far = distance(d, i, colour);
    if (far < reach) d[i + 3] = Math.min(d[i + 3], Math.round((255 * (far - tolerance)) / (reach - tolerance)));
  }
}

/** The background touching the four sides (its colour is read from the four corners). */
export function removeOuterBackground(d: Uint8ClampedArray, width: number, height: number, tolerance: number) {
  const border: number[] = [];
  for (let x = 0; x < width; x += 1) border.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 1) border.push(y * width, y * width + width - 1);
  const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
  const done: Rgb[] = [];
  for (const [x, y] of corners) {
    if (d[(y * width + x) * 4 + 3] === 0) continue;
    const colour = colourAt(d, width, x, y);
    if (done.some((c) => Math.max(...c.map((v, k) => Math.abs(v - colour[k]))) <= tolerance)) continue;
    done.push(colour);
    spread(d, width, height, border, colour, tolerance);
  }
}

/** The patch the person tapped. */
export function removePatch(d: Uint8ClampedArray, width: number, height: number, x: number, y: number, tolerance: number) {
  if (d[(y * width + x) * 4 + 3] === 0) return;
  spread(d, width, height, [y * width + x], colourAt(d, width, x, y), tolerance);
}
