import {
  OMR_TRAINED_MARK,
  OMR_V16_AUX,
  OMR_V19_AUX,
  OMR_V20_GROUP,
  OMR_V21,
} from "../data/omr-models.js";
import { frameSource } from "./frame.js";

// OMR reads only the circular marks, not handwritten numbers or handwritten identifiers.
// V14.2: 1464 labeled cells from six previous sheets + 244 verified empty cells from one uncut sheet.
// Three earlier held-out sheets are not used for fitting.
function auxiliaryProbability(f, nf) {
  let z = OMR_V16_AUX.b;
  for (let i = 0; i < 5; i++) z += OMR_V16_AUX.w[i] * f[i];
  for (let i = 0; i < 4; i++) z += OMR_V16_AUX.w[5 + i] * nf[i];
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
}
// V19: lightweight regularized model, fitted on 2,069 verified cells.
// Used only for additional short-answer suggestions; never promotes a cell to green.
function v19Probability(f, nf) {
  let z = OMR_V19_AUX.b;
  for (let i = 0; i < 5; i++) z += OMR_V19_AUX.w[i] * f[i];
  for (let i = 0; i < 4; i++) z += OMR_V19_AUX.w[5 + i] * nf[i];
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
}
// V20: group-relative model on 3,073 verified cells. I/II share a model; III uses its own.
function v20GroupScores(cells, sec) {
  const model = sec === 2 ? OMR_V20_GROUP.III : OMR_V20_GROUP.I_II;
  const vectors = cells.map((c) => c.f.concat(c.nf.slice(0, 4)));
  return vectors.map((a, i) => {
    const x = a.slice();
    for (const k of [0, 1, 2, 3, 5, 6, 7, 8]) {
      let rival = -Infinity;
      for (let j = 0; j < vectors.length; j++) if (j !== i) rival = Math.max(rival, vectors[j][k]);
      x.push(a[k] - rival);
    }
    let z = model.b;
    for (let k = 0; k < x.length; k++) z += model.w[k] * x[k];
    return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
  });
}
// V21. Estimate the shape of a faint fill using a 24 × 24 grayscale sample.
// Compare a dark center to the paper surrounding the bubble, including four quadrants.
const V21_MASK = (() => {
  const a = [];
  for (let j = 0; j < 576; j++) {
    const dx = (j % 24) - 11.5,
      dy = Math.floor(j / 24) - 11.5,
      d = dx * dx + dy * dy;
    if (d > 144) continue;
    a.push([j, d < 12 ? 0 : d < 32 ? 1 : d < 72 ? 2 : 3, (dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0)]);
  }
  return a;
})();
function shape21(patch, f, nf) {
  let zone = [0, 0, 0, 0],
    n = [0, 0, 0, 0],
    q = [0, 0, 0, 0],
    outer = [0, 0, 0, 0],
    center = 0,
    sq = 0,
    lo = 0,
    hi = 0;
  for (const [j, k, b] of V21_MASK) {
    let v = patch[j];
    n[k]++;
    zone[k] += v;
    if (k < 2) {
      q[b] += v;
      center += v;
      sq += v * v;
      if (f[4] - v >= 18) lo++;
      if (f[4] - v >= 36) hi++;
    }
    if (k === 3) outer[b] += v;
  }
  const means = zone.map((v, i) => v / n[i]),
    bg = means[3],
    count = n[0] + n[1],
    avg = center / count;
  const deltas = q.map((x, i) => (outer[i] * 4) / n[3] - (x * 4) / count);
  return f.concat(nf.slice(0, 4), [
    bg - means[0],
    bg - means[1],
    bg - means[2],
    means[2] - means[0],
    Math.sqrt(Math.max(0, sq / count - avg * avg)),
    Math.min(...deltas),
    Math.max(...deltas) - Math.min(...deltas),
    lo / count,
    hi / count,
  ]);
}
// V21.1. Inspect a patch on demand for ambiguous or low-contrast readings.
// For vertically cropped registration, sample the original unwarped pixels.
function patch21(c, g, w, h) {
  const raw = frameSource.rgba,
    crop = raw ? frameSource.crop : 0;
  const bytes = new Uint8Array(576);
  const pixel = raw
    ? (i) => 0.299 * raw[i * 4] + 0.587 * raw[i * 4 + 1] + 0.114 * raw[i * 4 + 2]
    : (i) => g[i];
  for (const [i] of V21_MASK) {
    let x = c.x + (((i % 24) - 11.5) / 12) * c.r * 2.1,
      y = 1024 * crop + (c.y + ((Math.floor(i / 24) - 11.5) / 12) * c.r * 2.1) * (1 - crop);
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) {
      bytes[i] = 255;
      continue;
    }
    const ix = Math.floor(x),
      iy = Math.floor(y),
      a = x - ix,
      b = y - iy,
      k = iy * w + ix;
    bytes[i] = Math.round(
      (1 - b) * ((1 - a) * pixel(k) + a * pixel(k + 1)) +
        b * ((1 - a) * pixel(k + w) + a * pixel(k + w + 1)),
    );
  }
  return bytes;
}
function inkShape211(patch, f, nf) {
  const x = shape21(patch, f, nf);
  let sum = 0,
    u = 0,
    v = 0,
    outer = 0,
    core = 0,
    n = 0,
    black = 0,
    nt = 0,
    tot = 0,
    edge = 0,
    edgeN = 0,
    low = 255;
  for (const [i, k] of V21_MASK) {
    const dx = (i % 24) - 11.5,
      dy = Math.floor(i / 24) - 11.5,
      d = dx * dx + dy * dy;
    const pen = Math.max(0, f[4] - patch[i] - 20);
    if (k === 3) {
      edgeN++;
      edge += patch[i];
    }
    low = Math.min(low, patch[i]);
    if (pen > 0) {
      n++;
      if (pen > 20) black++;
    }
    sum += pen;
    u += dx * pen;
    v += dy * pen;
    if (d > 64) outer += pen;
    if (d < 25) core += pen;
    if (d <= 64) {
      nt++;
      tot += pen;
    }
  }
  const a = sum || 1;
  return [
    ...x,
    Math.hypot(u, v) / a,
    u / a,
    v / a,
    n / 448,
    black / 448,
    outer / a,
    core / a,
    tot / nt,
    f[4] - low,
    edge / edgeN - f[4],
  ];
}
// A crop can contain spill from an adjacent row. At scan time the registration
// gives us a predicted center for every bubble, absent in old offline crops.
function ownsInk211(c, x) {
  if (!Number.isFinite(c.gx) || !Number.isFinite(c.gy)) return true;
  const u = c.x - c.gx + x[19] * c.r * 0.175,
    v = c.y - c.gy + x[20] * c.r * 0.175;
  return Math.hypot(u, v) < 1.48 * c.r;
}
function scores21(features) {
  return features.map((x, i) => {
    const v = x.slice();
    for (const k of [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 14, 16]) {
      let top = -Infinity;
      for (let j = 0; j < features.length; j++) if (i !== j) top = Math.max(top, features[j][k]);
      v.push(x[k] - top);
    }
    let z = OMR_V21.b;
    for (let k = 0; k < v.length; k++) z += OMR_V21.w[k] * v[k];
    return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
  });
}
function propose21(cells, g, w, h) {
  if (
    cells.length < 2 ||
    !cells.some((c) => (c.v >= 14 && c.f[2] >= 0.22) || (c.f[2] >= 0.4 && c.f[3] >= 0.15))
  )
    return null;
  const v = cells.map((c) => inkShape211(patch21(c, g, w, h), c.f, c.nf));
  const scores = scores21(v);
  const [j, l] = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  const x = v[j],
    rest = v.filter((_, i) => i !== j);
  const alone =
    scores[j] >= 0.9 && scores[l] <= 0.15 && rest.every((y) => y[0] < 10 && y[3] < 0.14);
  // Strong evidence off the center of an isolated bubble, including a comma.
  // Require ink in both the central region and the outer region. Remain orange.
  const comma = cells[j].row === -1;
  if (
    alone &&
    ownsInk211(cells[j], x) &&
    x[4] >= 105 &&
    x[2] >= (comma ? 0.4 : 0.5) &&
    x[3] >= 0.32 &&
    x[18] >= 3 &&
    x[18] < 7 &&
    x[9] >= 12 &&
    x[22] >= 0.2 &&
    x[23] < 0.55 &&
    x[25] >= 12 &&
    x[26] >= 65 &&
    x[16] >= (comma ? 0.4 : 0.55)
  )
    return { index: j, kind: "nét tô lệch tâm" };
  if (
    alone &&
    scores[j] >= 0.98 &&
    x[4] >= 65 &&
    x[0] >= 28 &&
    x[1] >= 25 &&
    x[2] >= 0.78 &&
    x[9] >= 28 &&
    x[14] >= 5 &&
    x[16] >= 0.9 &&
    x[18] <= 4 &&
    x[25] >= 10
  )
    return { index: j, kind: "nét tô trên nền tối" };
  if (
    cells.length === 2 &&
    scores[j] >= 0.78 &&
    scores[l] < 0.1 &&
    x[2] >= 0.4 &&
    x[0] >= 20 &&
    x[14] >= 12 &&
    x[16] >= 0.75 &&
    x[18] < 2.5 &&
    rest.every((y) => y[0] < 8 && y[3] < 0.05)
  )
    return { index: j, kind: "nét tô nhạt" };
  // V22: never change a green decision here. Score an unresolved column using
  // both the darker area and its contrast against the next strongest candidate.
  const noOther = scores[l] < 0.15 && rest.every((y) => y[0] < 10 && y[3] < 0.15 && y[25] < 7);
  const centered =
    x[9] >= 18 &&
    x[16] >= 0.8 &&
    x[1] >= 14 &&
    x[2] >= 0.25 &&
    (x[14] >= 5 || (x[14] >= -8 && x[18] < 3.5));
  // A faint off-center stroke can reach three quadrants and just miss the fourth.
  // Require an isolated candidate with broad pixel coverage on a dim page.
  const weakEdge =
    x[3] < 0.05 &&
    x[4] < 165 &&
    x[14] >= 0 &&
    x[2] >= 0.55 &&
    x[16] >= 0.65 &&
    x[22] >= 0.1 &&
    x[18] < 6 &&
    x[23] < 0.5 &&
    x[25] >= 7 &&
    scores[j] >= 0.96;
  const visible =
    x[9] >= 22 && x[16] >= 0.6 && x[2] >= 0.45 && (x[14] >= 5 || weakEdge) && x[25] >= 5;
  const slanted =
    x[3] >= 0.3 && x[22] >= 0.2 && x[9] >= 18 && x[16] >= 0.4 && x[25] >= 12 && x[23] < 0.5;
  const punctuation =
    comma &&
    x[2] >= 0.4 &&
    x[9] >= 12 &&
    x[16] >= 0.45 &&
    x[25] >= 8 &&
    x[26] >= 55 &&
    x[23] < 0.53;
  if (
    noOther &&
    x[4] >= 80 &&
    ownsInk211(cells[j], x) &&
    scores[j] >= 0.9 &&
    x[18] < 7 &&
    (centered || visible || punctuation || (slanted && (x[2] >= 0.47 || x[0] >= 35)))
  )
    return { index: j, kind: punctuation ? "nét ở hàng dấu phẩy" : "nét nhạt, cần đối chiếu" };
  // A second strong fill is never discarded just because the first is darker.
  // Allow a provisional suggestion for a far weaker trace, always marked orange.
  if (
    scores[j] >= 0.97 &&
    scores[l] <= 0.62 &&
    x[0] >= 60 &&
    x[1] >= 45 &&
    x[2] >= 0.84 &&
    x[16] >= 0.9 &&
    x[14] > 20 &&
    x[18] < 3.6 &&
    ownsInk211(cells[j], x) &&
    rest.every(
      (y) => y[0] < x[0] * 0.58 && y[25] < x[25] * 0.5 && y[3] < 0.8 && y[22] < x[22] * 0.8,
    )
  )
    return { index: j, risk: "displaced", kind: "có nét thứ hai nhạt hơn" };
  if (x[4] < 120 || x[14] < 0 || x[1] < 10 || x[9] < 15 || x[16] < 0.7 || x[2] < 0.4) return null;
  const isolated =
    scores[j] >= 0.9 &&
    scores[l] <= 0.25 &&
    x[0] >= 18 &&
    rest.every((y) => y[0] < x[0] * 0.4 && y[3] < 0.35);
  const strong =
    scores[j] >= 0.97 &&
    scores[l] <= 0.5 &&
    x[0] >= 55 &&
    x[3] >= 0.6 &&
    rest.every((y) => y[0] < x[0] * 0.5 && y[3] < 0.2);
  return isolated || strong
    ? {
        index: j,
        risk: strong ? "erasure" : null,
        kind: strong ? "vết tẩy hoặc nét phụ" : "nét tô nhạt",
      }
    : null;
}
function markProbability(feature) {
  let z = OMR_TRAINED_MARK.b;
  for (let i = 0; i < feature.length; i++) z += feature[i] * OMR_TRAINED_MARK.w[i];
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
}

export {
  auxiliaryProbability,
  v19Probability,
  markProbability,
  propose21,
  v20GroupScores,
  scores21,
  inkShape211,
  patch21,
  ownsInk211,
};
