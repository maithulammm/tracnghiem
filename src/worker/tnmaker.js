import { fitMap } from "./geometry.js";
import { squareCandidates } from "./exercise-reader.js";
import { gridII, iiQuestion, iiiQuestion } from "../data/exams.js";

// TNMaker TNTL 2025. PDF vector centers normalized to the 768 × 1024 camera frame.
export const tnCorners = [
  [47.8, 44],
  [719.6, 44],
  [719.6, 980.2],
  [47.8, 980.2],
];
const xs = [
  108.2, 139.9, 171.7, 202.8, 265.8, 297.5, 329.2, 360.5, 423.2, 454.9, 486.7, 518, 581.3, 613,
  644.8, 676.1,
];
const ys = [390.2, 405.5, 420.9, 437, 452.3, 468.4, 483.7, 499, 514.3, 530.4];
const tf = [
  107.1, 138.8, 171.1, 201.9, 265.7, 297.3, 328.9, 360.4, 423.2, 454.8, 487.3, 518.8, 581.8, 613.4,
  645, 676.5,
];
const digits = [
  101.3, 122.9, 144.5, 166.6, 203.1, 224.7, 246.3, 268.4, 303.9, 325.5, 347.1, 369.2, 404.8, 427.3,
  448.9, 471, 506.5, 528.1, 549.8, 571.9, 607.4, 629, 650.6, 672.7,
];
const dy = [750.6, 765.9, 782.9, 798.2, 814.4, 830.5, 845.8, 861.1, 877.2, 892.5, 908.6, 924.8];
function tnLayout({ nI, nII, nIII }, newer) {
  return {
    tn: true,
    radius: newer ? 3.05 : 3.65,
    corners: newer
      ? [
          [115, 372],
          [681, 369],
          [679, 892],
          [111, 896],
        ]
      : tnCorners,
    year: newer ? 2026 : 2025,
    point(j, row, col) {
      if (newer) {
        if (j < 2) {
          const b = j + Math.floor(row / 10);
          return [159.2 + 135.95 * b + 24 * col, 405.8 + 13.7 * (row % 10) - 0.8 * b];
        }
        if (gridII(j)) {
          const q = iiQuestion(j),
            b = Math.floor(q / 2);
          return [158.6 + 135.9 * b + 48 * (q % 2) + 24 * col, 598.1 + 13.65 * row - 0.65 * b];
        }
        const q = iiiQuestion(j);
        return [154.5 + 86.75 * q + 14.45 * col, 732 + 15.27 * row - 0.42 * q];
      }
      if (j < 2) return [xs[4 * (j + Math.floor(row / 10)) + col], ys[row % 10]];
      if (gridII(j)) return [tf[2 * iiQuestion(j) + col], 613.7 + 15.3 * row];
      return [digits[4 * iiiQuestion(j) + col], dy[row + 2]];
    },
    scores(f) {
      const result = [];
      function add(section, x, y, question = null) {
        result.push({ section, question, points: [f(x, y), f(x + 16, y), f(x, y + 16)] });
      }
      if (newer) {
        if (nI) add(0, 192, 374);
        if (nII) add(1, 195, 550);
        if (nIII) add(2, 200, 664);
        for (let q = 0; q < nII; q++)
          add(1, q ? 156 + 136 * Math.floor(q / 2) + 62 * (q % 2) : 119, q ? 549 : 570, q);
        return result;
      }
      if (nI) add(0, 159, 354);
      if (nII) add(1, 157, 557);
      if (nIII) add(2, 154, 687);
      for (let q = 0; q < nII; q++) add(1, q ? tf[q * 2] + 15 : 62, q ? 557 : 582, q);
      return result;
    },
  };
}
// If a panel border is broken, try a map from the outer squares. A candidate
// must still match the printed rings in every section, exactly like a panel seed.
function markerSeed(sq, layout) {
  const corners = layout.corners,
    newer = layout.year === 2026;
  const groups = corners.map(([x, y]) =>
    sq
      .filter((p) => p.n >= (newer ? 30 : 75) && Math.abs(p.x - x) < 220 && Math.abs(p.y - y) < 220)
      .sort((a, b) => b.fill * b.n - a.fill * a.n)
      .slice(0, 6),
  );
  let best = null,
    loss = Infinity;
  for (const a of groups[0])
    for (const b of groups[1])
      for (const c of groups[2])
        for (const d of groups[3]) {
          const pts = [a, b, c, d],
            area = pts.reduce((s, p) => s + p.n, 0) / 4;
          if (
            b.x - a.x < 260 ||
            c.x - d.x < 260 ||
            d.y - a.y < (newer ? 240 : 450) ||
            c.y - b.y < (newer ? 240 : 450) ||
            Math.abs(a.y - b.y) > (b.x - a.x) * 0.32 ||
            Math.abs(c.y - d.y) > (c.x - d.x) * 0.32 ||
            pts.some((p) => p.n < area * 0.55 || p.n > area * 1.65) ||
            Math.abs(((b.x - a.x) * (d.y - a.y)) / area - (newer ? 2500 : 1800)) >
              (newer ? 950 : 690)
          )
            continue;
          const seed = fitMap(pts.map((p, i) => ({ ...p, rx: corners[i][0], ry: corners[i][1] })));
          const dx = (b.x - a.x + c.x - d.x) / 2,
            dy = (d.y - a.y + c.y - b.y) / 2;
          const error =
            Math.abs(Math.log(dx / dy / (newer ? 1.08 : 0.718))) +
            Math.abs(b.x - a.x - c.x + d.x) / dx +
            Math.abs(d.y - a.y - c.y + b.y) / dy;
          if (seed && error < loss && error < 0.5) {
            loss = error;
            best = seed;
          }
        }
  return best;
}
// Extract connected print strokes by local contrast, independent of the page background.
function frames(g, threshold) {
  const w = 768,
    ink = new Uint8Array(g.length),
    queue = new Int32Array(g.length),
    boxes = [];
  for (let i = 3 * w; i < g.length - 3 * w; i++) {
    const t = g[i] + threshold;
    if ((g[i - 3] > t && g[i + 3] > t) || (g[i - 3 * w] > t && g[i + 3 * w] > t)) ink[i] = 1;
  }
  const offsets = [-769, -768, -767, -1, 1, 767, 768, 769];
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    ink[i] = 0;
    queue[0] = i;
    let n = 1;
    for (let j = 0; j < n; j++) {
      const p = queue[j];
      for (const delta of offsets)
        if (ink[p + delta]) {
          ink[p + delta] = 0;
          queue[n++] = p + delta;
        }
    }
    if (n < 160 || n > 24000) continue;
    const a = [Infinity, Infinity, Infinity, Infinity],
      corners = [];
    for (let j = 0; j < n; j++) {
      const x = queue[j] % w,
        y = Math.floor(queue[j] / w);
      for (let k = 0; k < 4; k++) {
        const v = (k === 0 || k === 3 ? x : -x) + (k < 2 ? y : -y);
        if (v < a[k]) {
          a[k] = v;
          corners[k] = [x, y];
        }
      }
    }
    const [[x, y], [r, t], [u, v], [l, b]] = corners;
    if (
      r - x < 45 ||
      b - y < 43 ||
      Math.abs(t - y) > (r - x) * 0.35 ||
      Math.abs(l - x) > (b - y) * 0.35 ||
      Math.abs(u - r - l + x) > (r - x) * 0.25 ||
      Math.abs(v - b - t + y) > (b - y) * 0.25
    )
      continue;
    boxes.push({ corners, width: r - x, height: b - y, x, y });
  }
  return boxes;
}

// Use the wide short-answer frame to predict the four panels in each row.
// Both variants share almost identical panel ratios, but different bubble pitches.
function panelSeed(boxes, newer) {
  const left = newer ? 128.5 : 79.5,
    right = newer ? 649.5 : 686.5,
    top = newer ? 674.5 : 702,
    bottom = newer ? 880.5 : 940;
  for (const box of boxes) {
    if (box.width < 245 || box.width / box.height < 1.75 || box.width / box.height > 3.6) continue;
    const samples = [];
    function add(b, x, y, r, h) {
      const slant = newer ? -0.004 : 0;
      [
        [x, y],
        [r, y],
        [r, y + h],
        [x, y + h],
      ].forEach(([rx, ry], i) =>
        samples.push({ rx, ry: ry + slant * (rx - left), x: b.corners[i][0], y: b.corners[i][1] }),
      );
    }
    add(box, left, top, right, bottom - top);
    const seed = fitMap(samples, "affine");
    if (!seed) continue;
    for (let k = 0; k < 8; k++) {
      const x = left + (k % 4) * (newer ? 136 : 158),
        y = k < 4 ? (newer ? 384.5 : 366) : newer ? 559 : 569;
      const h = k < 4 ? (newer ? 154 : 178) : newer ? 91 : 105,
        w = newer ? 116 : 134;
      const [u, v] = seed(x, y);
      const hit = boxes.find(
        (b) =>
          Math.hypot(b.x - u, b.y - v) < box.width * 0.085 &&
          Math.abs(b.width / box.width - 0.22) < 0.07 &&
          Math.abs(b.height / box.height - h / (bottom - top)) < 0.19,
      );
      if (hit) add(hit, x, y, x + w, h);
    }
    if (samples.length >= 12) return fitMap(samples);
  }
}
// Find the centres of hollow OMR rings. Filled responses are excluded from the fit.
const directions = Array.from({ length: 16 }, (_, i) => [
  Math.cos((i * Math.PI) / 8),
  Math.sin((i * Math.PI) / 8),
]);
function align(g, seed, layout) {
  if (!seed) return null;
  let f = seed,
    good,
    mean,
    rms;
  const newer = layout.year === 2026;
  for (const search of [3, 1]) {
    good = [];
    let total = 0;
    const counts = [0, 0, 0];
    function measure(rx, ry, section) {
      const [x, y] = f(rx, ry),
        [u, v] = f(rx + (newer ? 4.25 : 5.95), ry),
        [l, b] = f(rx, ry + (newer ? 4 : 5.55));
      if (!(
        x > 14 &&
        y > 14 &&
        x < 754 &&
        y < 1010 &&
        u - x > 1.9 &&
        u - x < 9 &&
        b - y > 1.9 &&
        b - y < 9
      ))
        return;
      const offsets = directions.map(
        ([a, c]) =>
          Math.round(a * (u - x) + c * (l - x)) + 768 * Math.round(a * (v - y) + c * (b - y)),
      );
      let best = 10,
        hit;
      for (let j = -search; j <= search; j++)
        for (let i = -search; i <= search; i++) {
          const cx = Math.round(x) + i,
            cy = Math.round(y) + j,
            p = cy * 768 + cx;
          let rim = 0,
            hits = 0;
          const light = (g[p] + g[p - 1] + g[p + 1] + g[p - 768] + g[p + 768]) / 5;
          for (const off of offsets) {
            rim += g[p + off];
            if (g[p + off] < light - 7) hits++;
          }
          if (hits < 9) continue;
          const score = light - rim / 16 - 1.5 * (i * i + j * j);
          if (score > best) {
            best = score;
            hit = { rx, ry, x: cx, y: cy, section, s: Math.min(1, score / 30) };
          }
        }
      if (hit) {
        good.push(hit);
        counts[section]++;
        total += hit.s;
      }
    }
    for (let row = 0; row < 40; row++)
      for (let col = 0; col < 4; col++) measure(...layout.point(0, row, col), 0);
    for (const j of [2, 3, 4, 9, 12, 13, 14, 15])
      for (let row = 0; row < 4; row++)
        for (let col = 0; col < 2; col++) measure(...layout.point(j, row, col), 1);
    for (const j of [5, 6, 7, 8, 10, 11])
      for (let row = 0; row < 10; row++)
        for (let col = 0; col < 4; col++) measure(...layout.point(j, row, col), 2);
    if (counts[0] < 75 || counts[1] < 18 || counts[2] < 120) return null;
    f = fitMap(good);
    if (!f) return null;
    mean = total / good.length;
    rms = Math.sqrt(
      good.reduce((s, p) => {
        const [x, y] = f(p.rx, p.ry);
        return s + (x - p.x) ** 2 + (y - p.y) ** 2;
      }, 0) / good.length,
    );
  }
  if (rms > 1.05) return null;
  return {
    layout,
    f,
    good,
    quality: { tn: true, year: layout.year, inliers: good.length, anchors: 464, rms, mean },
  };
}
export function registerTN(g, config) {
  const layouts = [false, true].map((newer) => tnLayout(config, newer));
  for (const contrast of [18, 9, 32]) {
    const boxes = frames(g, contrast);
    const candidates = layouts
      .map((layout) => align(g, panelSeed(boxes, layout.year === 2026), layout))
      .filter(Boolean);
    if (candidates.length)
      return candidates.sort(
        (a, b) => b.quality.mean * b.good.length - a.quality.mean * a.good.length,
      )[0];
  }
  const squares = squareCandidates(g);
  for (const layout of layouts) {
    const fallback = align(g, markerSeed(squares, layout), layout);
    if (fallback) return fallback;
  }
  throw Error(
    "Chưa nhận diện được lưới TN THPT. Chụp dọc mặt trước, đủ ba phần, giữ giấy phẳng và rõ nét.",
  );
}
