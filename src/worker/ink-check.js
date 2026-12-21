// Secondary check for broad, light strokes. The main classifier uses the whole
// disk, including the printed outline. Here the central disk must be darker
// than the paper around the same bubble in every quadrant.
export function hasCoreInk(cell, gray, width, height) {
  const { x, y, r, v, gx, gy } = cell;
  const offset = Math.hypot(x - gx, y - gy) / r;
  if (v < 6 || offset > 1.48) return false;
  const cx = Math.round(x),
    cy = Math.round(y),
    reach = Math.ceil(2.1 * r);
  if (cx < reach || cy < reach || cx + reach >= width || cy + reach >= height) return false;
  const outer = [],
    core = [],
    quadrants = [0, 0, 0, 0],
    counts = [0, 0, 0, 0];
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const rr = (dx * dx + dy * dy) / (r * r);
      const pixel = gray[(cy + dy) * width + cx + dx];
      if (rr <= 0.65 ** 2) {
        core.push(pixel);
        if (dx && dy) {
          const q = (dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0);
          quadrants[q] += pixel;
          counts[q]++;
        }
      } else if (rr >= 1.6 ** 2 && rr <= 2.1 ** 2) outer.push(pixel);
    }
  }
  if (core.length < 9 || outer.length < 16) return false;
  return coreEvidence(cell, offset, core, outer, quadrants, counts);
}

export function coreEvidence(cell, offset, core, outer, quadrants, counts) {
  if (counts.some((n) => !n)) return false;
  outer.sort((a, b) => a - b);
  // Use the lower quartile as a second limit, so a bright edge or a
  // shadow boundary cannot raise the threshold on its own.
  const paper = outer[outer.length >> 1],
    low = outer[outer.length >> 2];
  const covered = (cut, fraction) =>
    quadrants.every((sum, i) => sum / counts[i] <= cut) &&
    core.filter((p) => p <= cut).length >= core.length * fraction;
  if (offset <= 1.05 && covered(Math.min(paper - 13, low - 6), 0.82)) return true;
  // A faint pencil stroke can shift the sampled centre or have a few bright
  // pixels. Require broad shading across the larger disk as well as the core.
  // A hollow printed circle has a paper-coloured upper quartile (f[1] near 0).
  return (
    cell.v >= 9 &&
    cell.f[1] >= 4 &&
    core.reduce((sum, p) => sum + p, 0) / core.length <= paper - 13 &&
    covered(Math.min(paper - 9, low - 3), 0.7)
  );
}

// Printed circles can win the shifted contrast search even on an empty row.
// A blank needs a complete, thin annulus and a clean paper-coloured centre
// in EVERY option, with similar radii. Partial erasures stay reviewable.
function rimRadius(c, g, w, h) {
  const { gx, gy, r } = c;
  const x = Math.round(gx),
    y = Math.round(gy),
    span = Math.ceil(1.9 * r);
  if (r < 3 || x < span || y < span || x + span >= w || y + span >= h) return 0;
  const pixels = [],
    outer = [];
  for (let j = -span; j <= span; j++)
    for (let i = -span; i <= span; i++) {
      const d2 = i * i + j * j;
      if (d2 > span * span) continue;
      const z = g[(y + j) * w + x + i];
      if (d2 >= (1.65 * r) ** 2) outer.push(z);
      pixels.push([i, j, z]);
    }
  outer.sort((a, b) => a - b);
  const bg = outer[outer.length >> 1];
  const ink = pixels.filter((p) => bg - p[2] > 28);
  if (ink.length < 4 * r || ink.length > 15 * r) return 0;
  let cx = 0,
    cy = 0;
  for (const [i, j] of ink) {
    cx += i;
    cy += j;
  }
  cx /= ink.length;
  cy /= ink.length;
  if (Math.hypot(cx + x - gx, cy + y - gy) > 0.5 * r) return 0;
  const radii = ink.map(([i, j]) => Math.hypot(i - cx, j - cy));
  const radius = radii.reduce((s, v) => s + v, 0) / radii.length;
  if (
    radius < 0.85 * r ||
    radius > 1.45 * r ||
    radii.some((d) => Math.abs(d - radius) > 0.25 * radius)
  )
    return 0;
  let sectors = 0;
  for (const [i, j, z] of pixels) {
    const dist = Math.hypot(i - cx, j - cy);
    if (dist < 0.7 * radius && Math.abs(bg - z) > 9) return 0;
    if (bg - z > 28)
      sectors |= 1 << ((Math.floor((Math.atan2(j - cy, i - cx) * 6) / Math.PI) + 6) % 12);
  }
  return sectors === 4095 ? radius : 0;
}

export function onlyPrintedRims(cells, g, w, h) {
  if (cells.some((c) => c.v >= 26 || c.f[1] > 5 || c.aux >= 0.8)) return false;
  let min = Infinity,
    max = 0;
  for (const c of cells) {
    const radius = rimRadius(c, g, w, h);
    if (!radius) return false;
    min = Math.min(min, radius);
    max = Math.max(max, radius);
  }
  return max <= min * 1.15;
}
