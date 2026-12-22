import { activeGrid, gridII } from "../data/exams.js";
import { grids, panels } from "../data/anchor-bank.js";

// Template geometry measured on the supplied 768 × 1024 photograph.
const mix = (p, u, v) => [
  (1 - v) * ((1 - u) * p[0][0] + u * p[1][0]) + v * ((1 - u) * p[2][0] + u * p[3][0]),
  (1 - v) * ((1 - u) * p[0][1] + u * p[1][1]) + v * ((1 - u) * p[2][1] + u * p[3][1]),
];
function edgeSamples(p, step = 0.16) {
  let a = [];
  for (let t = 0.16; t < 0.9; t += step) {
    for (let [u, v, du, dv] of [
      [t, 0, 0, 1],
      [t, 1, 0, -1],
      [0, t, 1, 0],
      [1, t, -1, 0],
    ]) {
      let q = mix(p, u, v);
      a.push([q[0], q[1], du, dv]);
    }
  }
  return a;
}
const edges = panels.flatMap((p) => edgeSamples(p, 0.19));
function register(g, w, h, mode = 0) {
  let get = (x, y) => {
    x = Math.round(x);
    y = Math.round(y);
    return x >= 0 && x < w && y >= 0 && y < h ? g[y * w + x] : NaN;
  };
  let bw = w / 768,
    bh = h / 1024;
  function proj(p, x, y) {
    let u = (x - 384) / 384,
      v = (y - 500) / 500;
    return [p[0] + p[2] * u + p[4] * v + p[6] * u * v, p[1] + p[3] * v + p[5] * u + p[7] * u * v];
  }
  // Prepare normalized edge pairs once per image scale and radius.
  const edgeSets = new Map();
  function score(p, es = edges, r = 5) {
    let pairs = es === edges ? edgeSets.get(r) : null;
    if (!pairs) {
      pairs = new Float64Array(es.length * 4);
      for (let i = 0; i < es.length; i++) {
        const [x, y, dx, dy] = es[i],
          k = i * 4;
        pairs[k] = (x + dx * r - 384) / 384;
        pairs[k + 1] = (y + dy * r - 500) / 500;
        pairs[k + 2] = (x - dx * r - 384) / 384;
        pairs[k + 3] = (y - dy * r - 500) / 500;
      }
      if (es === edges) edgeSets.set(r, pairs);
    }
    let s = 0,
      n = 0;
    const [cx, cy, ax, ay, bx, by, kx, ky] = p;
    for (let k = 0; k < pairs.length; k += 4) {
      let u = pairs[k],
        v = pairs[k + 1],
        U = pairs[k + 2],
        V = pairs[k + 3];
      let z =
        get(cx + ax * u + bx * v + kx * u * v, cy + ay * v + by * u + ky * u * v) -
        get(cx + ax * U + bx * V + kx * U * V, cy + ay * V + by * U + ky * U * V);
      if (Number.isFinite(z)) {
        s += Math.max(-35, Math.min(35, z));
        n++;
      }
    }
    return n < es.length * 0.95 ? -100 : s / es.length;
  }
  let best = [];
  for (let sx = 0.72; sx <= 1.32; sx += 0.1)
    for (let sy = 0.65; sy <= (mode === 2 ? 1.85 : 1.35); sy += 0.1)
      for (let tx = 0.35; tx <= 0.65; tx += 0.035)
        for (let ty = mode === 2 ? 0.1 : 0.28; ty <= 0.75; ty += 0.035) {
          let angle = mode === 2 ? 0 : mode;
          let p = [
            tx * w,
            ty * h,
            (sx * w) / 2,
            (sy * h * 500) / 1024,
            (angle * sx * w * 500) / 768,
            (-angle * sy * h * 384) / 1024,
            0,
            0,
          ];
          let s = score(p, edges, 10);
          if (best.length < 12 || s > best[11].s) {
            best.push({ p, s });
            best.sort((a, b) => b.s - a.s);
            best.length = Math.min(12, best.length);
          }
        }
  function refine(p, es, steps, r) {
    let s = score(p, es, r);
    for (let step of steps) {
      for (let round = 0; round < 5; round++) {
        let change = false;
        for (let j = 0; j < 8; j++) {
          let old = p[j],
            v = old,
            bs = s;
          for (let d of [-step, step]) {
            p[j] = old + d;
            let z = score(p, es, r);
            if (z > bs) {
              bs = z;
              v = p[j];
            }
          }
          p[j] = v;
          if (bs > s + 0.0001) {
            s = bs;
            change = true;
          }
        }
        if (!change) break;
      }
    }
    return { p, s };
  }
  let results = best.map(({ p }) => refine(p, edges, [8, 4, 2, 1], 7)).sort((a, b) => b.s - a.s);
  let R = refine(results[0].p, edges, [3, 1, 0.5], 4);
  return {
    p: R.p,
    s: R.s,
    proj: (x, y) => proj(R.p, x, y),
    panelScores: panels.map((p) => score(R.p, edgeSamples(p), 5)),
  };
}
// Pixel interpolation offsets are invariant across all integer translations
// of one anchor at the same scale. Reuse them for every search position.
function matchAnchors(g, w, h, R, aa, range = 45) {
  const result = [];
  for (const a of aa) {
    let p = R.proj(a.x, a.y).map((v) => v * 2),
      jx = R.proj(a.x + 1, a.y).map((v, i) => v * 2 - p[i]),
      jy = R.proj(a.x, a.y + 1).map((v, i) => v * 2 - p[i]);
    const n = a.pts.length,
      idx = new Int32Array(n),
      xs = new Int32Array(n),
      ys = new Int32Array(n),
      u = new Float64Array(n),
      v = new Float64Array(n),
      t = new Float64Array(n);
    let bestS = -1,
      bx = 0,
      by = 0,
      sx0 = 1,
      sy0 = 1;
    function search(cx, cy, span, step, sx, sy) {
      let safe = true;
      for (let k = 0; k < n; k++) {
        const pt = a.pts[k],
          x = p[0] + jx[0] * pt[0] * sx + jy[0] * pt[1] * sy,
          y = p[1] + jx[1] * pt[0] * sx + jy[1] * pt[1] * sy;
        const ix = Math.floor(x),
          iy = Math.floor(y);
        xs[k] = ix;
        ys[k] = iy;
        idx[k] = iy * w + ix;
        u[k] = x - ix;
        v[k] = y - iy;
        t[k] = pt[2];
        if (
          ix + cx - span < 0 ||
          iy + cy - span < 0 ||
          ix + cx + span >= w - 1 ||
          iy + cy + span >= h - 1
        )
          safe = false;
      }
      for (let dy = cy - span; dy <= cy + span; dy += step)
        for (let dx = cx - span; dx <= cx + span; dx += step) {
          let off = dy * w + dx,
            sum = 0,
            sq = 0,
            dot = 0;
          if (safe) {
            // All samples of this anchor stay inside the camera image.
            for (let k = 0; k < n; k++) {
              const q = idx[k] + off,
                fx = u[k],
                fy = v[k];
              const z =
                (1 - fy) * ((1 - fx) * g[q] + fx * g[q + 1]) +
                fy * ((1 - fx) * g[q + w] + fx * g[q + w + 1]);
              sum += z;
              sq += z * z;
              dot += z * t[k];
            }
          } else
            for (let k = 0; k < n; k++) {
              const q = idx[k] + off,
                fx = u[k],
                fy = v[k];
              let z = 255;
              if (xs[k] + dx >= 0 && ys[k] + dy >= 0 && xs[k] + dx < w - 1 && ys[k] + dy < h - 1) {
                z =
                  (1 - fy) * ((1 - fx) * g[q] + fx * g[q + 1]) +
                  fy * ((1 - fx) * g[q + w] + fx * g[q + w + 1]);
              }
              sum += z;
              sq += z * z;
              dot += z * t[k];
            }
          let score = dot / Math.sqrt(Math.max(1, sq - (sum * sum) / n));
          if (score > bestS) {
            bestS = score;
            bx = dx;
            by = dy;
            sx0 = sx;
            sy0 = sy;
          }
        }
    }
    search(0, 0, range, 3, 1, 1);
    const x1 = bx,
      y1 = by;
    for (let sy of [0.85, 1, 1.15]) for (let sx of [0.85, 1, 1.15]) search(x1, y1, 4, 2, sx, sy);
    search(bx, by, 2, 1, sx0, sy0);
    result.push({
      x: p[0] + bx,
      y: p[1] + by,
      s: bestS,
      sx: sx0,
      sy: sy0,
      rx: a.x,
      ry: a.y,
      section: a.section,
    });
  }
  return result;
}
function solve(rows, n) {
  let M = Array.from({ length: n }, () => Array(n + 1).fill(0));
  for (let r of rows)
    for (let j = 0; j < n; j++) for (let k = 0; k <= n; k++) M[j][k] += r[j] * r[k];
  for (let j = 0; j < n; j++) {
    let i = j;
    for (let k = j + 1; k < n; k++) if (Math.abs(M[k][j]) > Math.abs(M[i][j])) i = k;
    [M[i], M[j]] = [M[j], M[i]];
    let d = M[j][j];
    if (Math.abs(d) < 1e-9) return null;
    for (let k = j; k <= n; k++) M[j][k] /= d;
    for (let i = 0; i < n; i++)
      if (i !== j) {
        let z = M[i][j];
        for (let k = j; k <= n; k++) M[i][k] -= z * M[j][k];
      }
  }
  return M.map((r) => r[n]);
}
function fitMap(m, kind = "projective") {
  let rows = [];
  for (let a of m) {
    let x = (a.rx - 384) / 384,
      y = (a.ry - 512) / 512,
      u = (a.x - 384) / 384,
      v = (a.y - 512) / 512;
    if (kind === "projective")
      rows.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u], [0, 0, 0, x, y, 1, -x * v, -y * v, v]);
    else rows.push([x, y, 1, 0, 0, 0, u], [0, 0, 0, x, y, 1, v]);
  }
  let H = solve(rows, kind === "projective" ? 8 : 6);
  if (!H) return null;
  return (x, y) => {
    x = (x - 384) / 384;
    y = (y - 512) / 512;
    let z = kind === "projective" ? 1 + H[6] * x + H[7] * y : 1;
    return [
      384 + (384 * (H[0] * x + H[1] * y + H[2])) / z,
      512 + (512 * (H[3] * x + H[4] * y + H[5])) / z,
    ];
  };
}
function fitRobust(m, kind = "projective", thr = 6, iterations = 1200) {
  m = m.filter((a) => a.s > 0.48);
  let best = null,
    seed = 1234;
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  let n = kind === "projective" ? 4 : 3;
  for (let i = 0; i < iterations; i++) {
    let s = [];
    while (s.length < n && m.length >= n) {
      let a = m[(rnd() * m.length) | 0];
      if (!s.includes(a)) s.push(a);
    }
    if (s.length < n) break;
    let f = fitMap(s, kind);
    if (!f) continue;
    let good = m.filter((a) => {
      let q = f(a.rx, a.ry);
      return Math.hypot(q[0] - a.x, q[1] - a.y) < thr;
    });
    let sc = good.reduce((s, a) => s + a.s, 0);
    if (!best || sc > best.sc) best = { f, good, sc };
  }
  if (!best || best.good.length < n) return null;
  let f = fitMap(best.good, kind);
  return { f: f || best.f, good: best.good, sc: best.sc };
}
// V13: residual-based local registration. Learn the correction only from
// printed anchors (never student marks); accept it only if held-out anchors
// predict better than the global projection. Limit displacement to a fraction of cell spacing.
function localRegistration(r) {
  const anchors = r.good.map((a) => {
    let q = r.f(a.rx, a.ry);
    return { section: a.section, x: a.rx, y: a.ry, dx: a.x - q[0], dy: a.y - q[1], s: a.s };
  });
  function predict(x, y, section, skip) {
    let vx = 0,
      vy = 0,
      w = 0,
      count = 0;
    for (let a of anchors) {
      if (a === skip || a.section !== section) continue;
      let dist = Math.hypot(x - a.x, y - a.y);
      if (dist > 210) continue;
      let k = a.s ** 3 * Math.exp(-0.5 * (dist / 85) ** 2);
      vx += k * a.dx;
      vy += k * a.dy;
      w += k;
      if (dist < 110 && a.s > 0.62) count++;
    }
    if (count < 2 || w < 0.32) return [0, 0];
    let dx = vx / (w + 0.3),
      dy = vy / (w + 0.3),
      l = Math.hypot(dx, dy),
      scale = l > 3.4 ? 3.4 / l : 1;
    return [dx * scale, dy * scale];
  }
  let enabled = [false, false, false],
    rms = [];
  for (let sec = 0; sec < 3; sec++) {
    let aa = anchors.filter((a) => a.section === sec),
      before = 0,
      after = 0;
    for (let a of aa) {
      let [dx, dy] = predict(a.x, a.y, sec, a);
      before += a.dx * a.dx + a.dy * a.dy;
      after += (a.dx - dx) ** 2 + (a.dy - dy) ** 2;
    }
    enabled[sec] = aa.length >= 5 && before > aa.length * 0.6 && after < before * 0.87;
    rms.push([
      Math.sqrt(before / Math.max(1, aa.length)),
      Math.sqrt(after / Math.max(1, aa.length)),
    ]);
  }
  return {
    enabled,
    rms,
    f: (x, y, sec) => {
      let q = r.f(x, y);
      if (!enabled[sec]) return q;
      let [dx, dy] = predict(x, y, sec);
      return [q[0] + dx, q[1] + dy];
    },
  };
}
function shrink(g) {
  let w = 384,
    h = 512,
    t = new Float32Array(w * h),
    z = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let i = 2 * y * 768 + 2 * x;
      t[y * w + x] = (g[i] + g[i + 1] + g[i + 768] + g[i + 769]) * 0.25;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0,
        n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          let ix = Math.max(0, Math.min(w - 1, x + dx)),
            iy = Math.max(0, Math.min(h - 1, y + dy)),
            k = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
          s += t[iy * w + ix] * k;
          n += k;
        }
      z[y * w + x] = Math.round(s / n);
    }
  return z;
}
function quality(r, nII = 3, nIII = 4, nI = 12) {
  if (!r || r.good.length < 30) return null;
  let count = [0, 0, 0],
    xs = [],
    ys = [],
    corr = 0,
    err = 0;
  for (let a of r.good) {
    count[a.section]++;
    xs.push(a.rx);
    ys.push(a.ry);
    corr += a.s;
    let q = r.f(a.rx, a.ry);
    err += Math.hypot(q[0] - a.x, q[1] - a.y) ** 2;
  }
  // All three anchor bands constrain the full-sheet projection, even when a section is ungraded.
  if (
    count[0] < 8 ||
    count[1] < 5 ||
    count[2] < 10 ||
    Math.max(...xs) - Math.min(...xs) < 400 ||
    Math.max(...ys) - Math.min(...ys) < 500
  )
    return null;
  let mean = corr / r.good.length,
    rms = Math.sqrt(err / r.good.length);
  if (mean < 0.57 || rms > 4.8) return null;
  let c = [
    [50, 330],
    [690, 330],
    [35, 970],
    [730, 970],
  ].map((p) => r.f(...p));
  if (c.flat().some((x) => !Number.isFinite(x))) return null;
  if (
    c[1][0] - c[0][0] < 230 ||
    c[3][0] - c[2][0] < 230 ||
    c[2][1] - c[0][1] < 300 ||
    c[3][1] - c[1][1] < 300
  )
    return null;
  for (const [j, z] of grids.entries()) {
    if (!activeGrid(j, nII, nIII, nI)) continue;
    const points = [...z.xy];
    if (j >= 5 && !gridII(j))
      points.push(mix(z.xy, 0, -2 / 9), mix(z.xy, 1 / 3, -1 / 9), mix(z.xy, 2 / 3, -1 / 9));
    for (const p of points) {
      const [x, y] = r.f(...p);
      if (!Number.isFinite(x + y) || x < 7 || x > 761 || y < 7 || y > 1017) return null;
    }
  }
  return {
    inliers: r.good.length,
    anchors: 48,
    counts: count,
    mean: Math.round(mean * 1000) / 1000,
    rms: Math.round(rms * 100) / 100,
  };
}
function cropGray(g, f) {
  const out = new Uint8Array(768 * 1024),
    top = 1024 * f;
  for (let y = 0; y < 1024; y++) {
    let sy = Math.min(1023, top + y * (1 - f)),
      iy = Math.floor(sy),
      t = sy - iy,
      i = iy * 768,
      j = Math.min(1023, iy + 1) * 768;
    for (let x = 0; x < 768; x++) out[y * 768 + x] = Math.round(g[i + x] * (1 - t) + g[j + x] * t);
  }
  return out;
}

export {
  quality,
  mix,
  matchAnchors,
  fitRobust,
  shrink,
  register,
  fitMap,
  localRegistration,
  cropGray,
};
