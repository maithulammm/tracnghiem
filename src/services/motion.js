import { id } from "../utils/dom.js";

const smallFrame = document.createElement("canvas");
smallFrame.width = 384;
smallFrame.height = 512;
const smallCtx = smallFrame.getContext("2d", {
  willReadFrequently: true,
});
const SW = 384,
  SH = 512;
function toSmall(src, rotation = 0) {
  smallCtx.setTransform(1, 0, 0, 1, 0, 0);
  if (rotation === 90) {
    smallCtx.translate(SW, 0);
    smallCtx.rotate(Math.PI / 2);
    smallCtx.drawImage(src, 0, 0, SH, SW);
  } else if (rotation === -90) {
    smallCtx.translate(0, SH);
    smallCtx.rotate(-Math.PI / 2);
    smallCtx.drawImage(src, 0, 0, SH, SW);
  } else smallCtx.drawImage(src, 0, 0, SW, SH);
  smallCtx.setTransform(1, 0, 0, 1, 0, 0);
  let p = smallCtx.getImageData(0, 0, SW, SH).data,
    g = new Uint8Array(SW * SH);
  for (let j = 0, i = 0; i < g.length; i++, j += 4)
    g[i] = (p[j] * 77 + p[j + 1] * 150 + p[j + 2] * 29) >> 8;
  return g;
}
function patch(g, x, y) {
  if (x < 5 || x >= SW - 5 || y < 5 || y >= SH - 5) return null;
  let a = new Float32Array(81),
    sum = 0,
    sq = 0,
    i = 0;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      let z = g[(y + dy) * SW + x + dx];
      a[i++] = z;
      sum += z;
      sq += z * z;
    }
  let mean = sum / 81,
    n = Math.sqrt(Math.max(0, sq - sum * mean));
  if (n < 65) return null;
  for (i = 0; i < 81; i++) a[i] = (a[i] - mean) / n;
  return a;
}
function patchScore(g, x, y, t) {
  if (x < 5 || x >= SW - 5 || y < 5 || y >= SH - 5) return -1;
  let sum = 0,
    sq = 0,
    dot = 0,
    i = 0;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      let z = g[(y + dy) * SW + x + dx];
      sum += z;
      sq += z * z;
      dot += z * t[i++];
    }
  return dot / Math.sqrt(Math.max(1, sq - (sum * sum) / 81));
}
// Pick well-separated printed anchors, not the student's answers.
function makeTrack(d, frame, rotation, video) {
  let g = toSmall(frame),
    pts = [];
  let candidates = (d.trackPoints || []).slice().sort((a, b) => b.s - a.s);
  for (let p of candidates) {
    let x = Math.round(p.x / 2),
      y = Math.round(p.y / 2);
    if (pts.some((q) => Math.hypot(q.x - x, q.y - y) < 22)) continue;
    let t = patch(g, x, y);
    if (t) pts.push({ x, y, t, section: p.section });
    if (pts.length >= 20) break;
  }
  if (pts.length < 7) return null;
  let marks = [];
  for (let v of (d.selected || []).filter((v) => !v.uncertain)) {
    let x = Math.round(v.x / 2),
      y = Math.round(v.y / 2);
    if (marks.some((q) => Math.hypot(q.x - x, q.y - y) < 16)) continue;
    let t = patch(g, x, y);
    if (t) marks.push({ x, y, t });
    if (marks.length >= 14) break;
  }
  return {
    d,
    pts,
    marks,
    rotation,
    stamp: performance.now(),
    transform: { a: 1, b: 0, x: 0, y: 0 },
    vw: video.videoWidth,
    vh: video.videoHeight,
  };
}
function transformPoint(t, x, y) {
  return [t.a * x - t.b * y + t.x, t.b * x + t.a * y + t.y];
}
function matchMotion(tr, g) {
  let m = [];
  for (let p of tr.pts) {
    let [cx, cy] = transformPoint(tr.transform, p.x, p.y);
    cx = Math.round(cx);
    cy = Math.round(cy);
    let best = -1,
      bx = cx,
      by = cy;
    for (let dy = -12; dy <= 12; dy += 2)
      for (let dx = -12; dx <= 12; dx += 2) {
        let v = patchScore(g, cx + dx, cy + dy, p.t) - 0.0015 * Math.hypot(dx, dy);
        if (v > best) {
          best = v;
          bx = cx + dx;
          by = cy + dy;
        }
      }
    let xx = bx,
      yy = by;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        let v = patchScore(g, xx + dx, yy + dy, p.t);
        if (v > best) {
          best = v;
          bx = xx + dx;
          by = yy + dy;
        }
      }
    if (best > 0.68) m.push({ ...p, u: bx, v: by, s: best });
  }
  if (m.length < Math.max(6, Math.ceil(tr.pts.length * 0.45))) return null;
  let best = null;
  for (let i = 0; i < m.length; i++)
    for (let j = i + 1; j < m.length; j++) {
      let p = m[i],
        q = m[j],
        dx = q.x - p.x,
        dy = q.y - p.y,
        du = q.u - p.u,
        dv = q.v - p.v,
        den = dx * dx + dy * dy;
      if (den < 1600) continue;
      let a = (du * dx + dv * dy) / den,
        b = (dv * dx - du * dy) / den,
        scale = Math.hypot(a, b);
      if (scale < 0.88 || scale > 1.13 || Math.abs(Math.atan2(b, a)) > 0.14) continue;
      let t = {
        a,
        b,
        x: p.u - a * p.x + b * p.y,
        y: p.v - b * p.x - a * p.y,
      };
      let inliers = m.filter((k) => {
        let [u, v] = transformPoint(t, k.x, k.y);
        return Math.hypot(k.u - u, k.v - v) < 2.6;
      });
      let score = inliers.length + inliers.reduce((n, k) => n + k.s, 0) * 0.01;
      if (!best || score > best.score) best = { t, inliers, score };
    }
  if (
    !best ||
    best.inliers.length < Math.max(6, Math.ceil(tr.pts.length * 0.48)) ||
    new Set(best.inliers.map((p) => p.section)).size < 3
  )
    return null;
  // Least-squares similarity fit on consistent anchors.
  let v = best.inliers,
    n = v.length,
    px = v.reduce((a, p) => a + p.x, 0) / n,
    py = v.reduce((a, p) => a + p.y, 0) / n,
    ux = v.reduce((a, p) => a + p.u, 0) / n,
    uy = v.reduce((a, p) => a + p.v, 0) / n,
    den = 0,
    A = 0,
    B = 0;
  for (let p of v) {
    let x = p.x - px,
      y = p.y - py,
      u = p.u - ux,
      w = p.v - uy;
    den += x * x + y * y;
    A += u * x + w * y;
    B += w * x - u * y;
  }
  if (den < 1) return null;
  let a = A / den,
    b = B / den,
    T = { a, b, x: ux - a * px + b * py, y: uy - b * px - a * py };
  if (tr.marks.length >= 5) {
    let good = 0;
    for (let p of tr.marks) {
      let [x, y] = transformPoint(T, p.x, p.y);
      x = Math.round(x);
      y = Math.round(y);
      let best = -1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) best = Math.max(best, patchScore(g, x + dx, y + dy, p.t));
      if (best > 0.54) good++;
    }
    if (good < tr.marks.length * 0.6) return null;
  }
  return T;
}
function pointInVideo(x, y, rotation, w, h) {
  if (rotation === 90) return [(y / 1024) * w, ((768 - x) / 768) * h];
  if (rotation === -90) return [((1024 - y) / 1024) * w, (x / 768) * h];
  return [(x / 768) * w, (y / 1024) * h];
}
function answerSignature(d) {
  return JSON.stringify([id(), d.a, d.flags.slice().sort()]);
}
function advanceCandidate(previous, { key, d, rot, videoTime, now, need }) {
  if (
    previous &&
    previous.key === key &&
    previous.rot === rot &&
    videoTime !== previous.videoTime &&
    now - previous.stamp < 15000 &&
    samePosition(previous.d, d)
  ) {
    return {
      key,
      d,
      stamp: now,
      count: previous.count + 1,
      rot,
      videoTime,
      need: Math.max(need, previous.need),
    };
  }
  if (previous && previous.key === key && previous.rot === rot && videoTime === previous.videoTime)
    return previous;
  return { key, d, stamp: now, count: 1, rot, videoTime, need };
}
function samePosition(a, b) {
  if (!a?.outline || !b?.outline) return false;
  return a.outline.every((p, i) => Math.hypot(p[0] - b.outline[i][0], p[1] - b.outline[i][1]) < 60);
}
const sigCanvas = document.createElement("canvas");
sigCanvas.width = 48;
sigCanvas.height = 64;
const sigCtx = sigCanvas.getContext("2d", { willReadFrequently: true });
function signature(src) {
  sigCtx.drawImage(src, 0, 0, 48, 64);
  let p = sigCtx.getImageData(0, 0, 48, 64).data;
  let out = new Uint8Array(48 * 64);
  for (let i = 0; i < out.length; i++) out[i] = (p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2]) / 3;
  return out;
}
function frameChanged(a, b) {
  if (!a || !b) return true;
  let n = 0;
  for (let i = 0; i < a.length; i++) n += Math.abs(a[i] - b[i]);
  return n / a.length > 5;
}

export {
  transformPoint,
  pointInVideo,
  matchMotion,
  toSmall,
  signature,
  frameChanged,
  answerSignature,
  makeTrack,
  advanceCandidate,
};
