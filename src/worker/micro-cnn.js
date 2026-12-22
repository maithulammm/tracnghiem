// Pure-JS 24x24 Group-Context Micro-CNN inference for OMR review hints.
// Zero external dependencies; runs strictly inside the Web Worker on 24x24 bubble patches.
// Never uses the answer key, exam ID, or student data; never promotes orange marks to green.
import { microCnnWeights } from "../data/micro-cnn-weights.js";

const C1 = 8,
  C2 = 16,
  C3 = 16,
  H1 = 16,
  POOL_DIM = C3 * 3 + 1,
  HEAD_DIM = H1 * 2;

const WEIGHT_LAYOUT = [
  ["w1", C1, 9],
  ["dw2", C1, 9],
  ["pw2", C2, C1],
  ["dw3", C2, 9],
  ["pw3", C3, C2],
  ["fc1w", H1, POOL_DIM],
  ["fc2w", 1, HEAD_DIM],
];

const DISK_MASK = new Uint8Array(576);
const RING_IDX = [];
for (let y = 0; y < 24; y++) {
  for (let x = 0; x < 24; x++) {
    const dx = x - 11.5,
      dy = y - 11.5,
      d2 = dx * dx + dy * dy;
    const i = y * 24 + x;
    if (d2 <= 144) {
      DISK_MASK[i] = 1;
      if (d2 >= 72) RING_IDX.push(i);
    }
  }
}

const unpackedCache = new WeakMap();

function unpackWeights(packed) {
  let cached = unpackedCache.get(packed);
  if (cached) return cached;
  const bin = atob(packed.q);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const qAll = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = {};
  let off = 0;
  for (const [k, rows, cols] of WEIGHT_LAYOUT) {
    const sc = packed.scales[k];
    const arr = new Float32Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      const s = Array.isArray(sc) ? sc[r] : sc;
      const rOff = r * cols;
      for (let c = 0; c < cols; c++) arr[rOff + c] = qAll[off + rOff + c] * s;
    }
    w[k] = arr;
    off += rows * cols;
  }
  for (const [k, vals] of Object.entries(packed.biases)) w[k] = Float32Array.from(vals);
  unpackedCache.set(packed, w);
  return w;
}

function encodeCell(patch, w) {
  let ringSum = 0;
  for (let k = 0; k < RING_IDX.length; k++) ringSum += patch[RING_IDX[k]];
  const bg = ringSum / RING_IDX.length;
  const input = new Float32Array(576);
  for (let i = 0; i < 576; i++) {
    if (!DISK_MASK[i]) continue;
    const val = (bg - patch[i]) / 128;
    input[i] = val < -0.5 ? -0.5 : val > 1.5 ? 1.5 : val;
  }
  const bgNorm = Math.max(0, Math.min(1, bg / 255));

  // Conv1: 1x24x24 -> 8x12x12 (3x3, stride 2, pad 1)
  const a1 = new Float32Array(C1 * 144);
  for (let oc = 0; oc < C1; oc++) {
    const bias = w.b1[oc],
      wOff = oc * 9,
      oOff = oc * 144;
    for (let oy = 0; oy < 12; oy++) {
      const iy0 = oy * 2 - 1;
      for (let ox = 0; ox < 12; ox++) {
        const ix0 = ox * 2 - 1;
        let sum = bias;
        for (let ky = 0; ky < 3; ky++) {
          const iy = iy0 + ky;
          if (iy < 0 || iy >= 24) continue;
          const rowOff = iy * 24,
            kRow = wOff + ky * 3;
          for (let kx = 0; kx < 3; kx++) {
            const ix = ix0 + kx;
            if (ix >= 0 && ix < 24) sum += input[rowOff + ix] * w.w1[kRow + kx];
          }
        }
        a1[oOff + oy * 12 + ox] = sum > 0 ? sum : 0;
      }
    }
  }

  // DWConv2: 8x12x12 -> 8x6x6
  const a2d = new Float32Array(C1 * 36);
  for (let c = 0; c < C1; c++) {
    const bias = w.db2[c],
      iBase = c * 144,
      kBase = c * 9,
      oBase = c * 36;
    for (let oy = 0; oy < 6; oy++) {
      const iy0 = oy * 2 - 1;
      for (let ox = 0; ox < 6; ox++) {
        const ix0 = ox * 2 - 1;
        let sum = bias;
        for (let ky = 0; ky < 3; ky++) {
          const iy = iy0 + ky;
          if (iy < 0 || iy >= 12) continue;
          const rOff = iBase + iy * 12,
            kRow = kBase + ky * 3;
          for (let kx = 0; kx < 3; kx++) {
            const ix = ix0 + kx;
            if (ix >= 0 && ix < 12) sum += a1[rOff + ix] * w.dw2[kRow + kx];
          }
        }
        a2d[oBase + oy * 6 + ox] = sum > 0 ? sum : 0;
      }
    }
  }

  // PWConv2: 8x6x6 -> 16x6x6
  const a2 = new Float32Array(C2 * 36);
  for (let oc = 0; oc < C2; oc++) {
    const bias = w.pb2[oc],
      kBase = oc * C1,
      oBase = oc * 36;
    for (let p = 0; p < 36; p++) {
      let sum = bias;
      for (let ic = 0; ic < C1; ic++) sum += a2d[ic * 36 + p] * w.pw2[kBase + ic];
      a2[oBase + p] = sum > 0 ? sum : 0;
    }
  }

  // DWConv3: 16x6x6 -> 16x3x3
  const a3d = new Float32Array(C2 * 9);
  for (let c = 0; c < C2; c++) {
    const bias = w.db3[c],
      iBase = c * 36,
      kBase = c * 9,
      oBase = c * 9;
    for (let oy = 0; oy < 3; oy++) {
      const iy0 = oy * 2 - 1;
      for (let ox = 0; ox < 3; ox++) {
        const ix0 = ox * 2 - 1;
        let sum = bias;
        for (let ky = 0; ky < 3; ky++) {
          const iy = iy0 + ky;
          if (iy < 0 || iy >= 6) continue;
          const rOff = iBase + iy * 6,
            kRow = kBase + ky * 3;
          for (let kx = 0; kx < 3; kx++) {
            const ix = ix0 + kx;
            if (ix >= 0 && ix < 6) sum += a2[rOff + ix] * w.dw3[kRow + kx];
          }
        }
        a3d[oBase + oy * 3 + ox] = sum > 0 ? sum : 0;
      }
    }
  }

  // PWConv3: 16x3x3 -> 16x3x3
  const a3 = new Float32Array(C3 * 9);
  for (let oc = 0; oc < C3; oc++) {
    const bias = w.pb3[oc],
      kBase = oc * C2,
      oBase = oc * 9;
    for (let p = 0; p < 9; p++) {
      let sum = bias;
      for (let ic = 0; ic < C2; ic++) sum += a3d[ic * 9 + p] * w.pw3[kBase + ic];
      a3[oBase + p] = sum > 0 ? sum : 0;
    }
  }

  // Radial spatial pool: center (1,1) + ringMean + ringMax + bgNorm
  const pool = new Float32Array(POOL_DIM);
  for (let c = 0; c < C3; c++) {
    const base = c * 9;
    pool[c] = a3[base + 4];
    let rSum = 0,
      rMax = -Infinity;
    for (let p = 0; p < 9; p++) {
      if (p === 4) continue;
      const v = a3[base + p];
      rSum += v;
      if (v > rMax) rMax = v;
    }
    pool[C3 + c] = rSum / 8;
    pool[C3 * 2 + c] = rMax;
  }
  pool[C3 * 3] = bgNorm;

  // FC1: 49 -> 16, ReLU
  const h1 = new Float32Array(H1);
  for (let o = 0; o < H1; o++) {
    let sum = w.fc1b[o];
    const row = o * POOL_DIM;
    for (let i = 0; i < POOL_DIM; i++) sum += pool[i] * w.fc1w[row + i];
    h1[o] = sum > 0 ? sum : 0;
  }
  return h1;
}

export function microCnnScores(patches, packed = microCnnWeights) {
  if (!patches?.length) return [];
  const w = unpackWeights(packed);
  const embs = patches.map((patch) => encodeCell(patch, w));
  const n = embs.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const hi = embs[i];
    let z = w.fc2b[0];
    for (let k = 0; k < H1; k++) {
      let rival = -Infinity;
      for (let j = 0; j < n; j++) if (j !== i && embs[j][k] > rival) rival = embs[j][k];
      if (n < 2) rival = 0;
      z += hi[k] * w.fc2w[k] + (hi[k] - rival) * w.fc2w[H1 + k];
    }
    out[i] = 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
  }
  return out;
}
