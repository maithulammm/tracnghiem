import { schoolTag, schoolLayout } from "../data/school-layout.js";
import { registerTN } from "./tnmaker.js";
import { iiiQuestion } from "../data/exams.js";
import { registerExercise } from "./exercise-reader.js";
import { exerciseLayout, corners } from "../data/exercise-layout.js";
import { activeGrid, gridII, iiQuestion } from "../data/exams.js";
import { assemble22, readNumber, reconcile } from "./consensus.js";
import { anchorBank, grids, panels, shortPanels } from "../data/anchor-bank.js";
import {
  cropGray,
  fitMap,
  fitRobust,
  localRegistration,
  matchAnchors,
  mix,
  quality,
  register,
  shrink,
} from "./geometry.js";
import { auxiliaryProbability, patch21, v19Probability } from "./classifier.js";
import { readGroup } from "./group-reader.js";
import { checkFaintTails } from "./faint-tail.js";
import { frameSource } from "./frame.js";
import { hasCoreInk, onlyPrintedRims } from "./ink-check.js";
import { scoreAnchors } from "../services/sheet-scores.js";

// Create radial kernels once per region instead of re-running thousands of hypot calls per bubble.
function radialKernel(r, integer = false) {
  let inner = [],
    ring = [],
    lim = integer ? Math.ceil(r * 2.1) : r * 2.1;
  for (let dy = -lim; dy <= lim; dy++)
    for (let dx = -lim; dx <= lim; dx++) {
      let d = Math.hypot(dx, dy);
      if (d <= r) inner.push([dx, dy]);
      else if (d >= r * 1.6 && d <= r * 2.1) ring.push([dx, dy]);
    }
  return { inner, ring };
}
function decode(g, w, h, R, { local = null, layout = null, nI = 12, nII = 3, nIII = 4 } = {}) {
  const columns22 = [],
    a = { i: [], ii: [], iii: [] },
    flags = [],
    selected = [],
    debug = [],
    cells = [],
    decisions = [],
    stats = {
      rescued: 0,
      dim: 0,
      suggested: 0,
      suggested19: 0,
      suggested20: 0,
      suggested21: 0,
      disagree: 0,
    };
  const allPanels = [...panels, ...shortPanels];
  function sample(x, y, kernel) {
    let inner = 0,
      n = 0,
      ring = 0,
      m = 0;
    for (let [dx, dy] of kernel.inner) {
      let ix = Math.round(x + dx),
        iy = Math.round(y + dy);
      if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
        inner += g[iy * w + ix];
        n++;
      }
    }
    for (let [dx, dy] of kernel.ring) {
      let ix = Math.round(x + dx),
        iy = Math.round(y + dy);
      if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
        ring += g[iy * w + ix];
        m++;
      }
    }
    return n && m ? ring / m - inner / n : 0;
  }
  const zones = layout?.tn ? [...grids, grids[5], grids[5], ...Array(4).fill(grids[2])] : grids;
  for (let [j, z] of zones.entries()) {
    if (!activeGrid(j, nII, nIII, nI)) continue;
    const isII = gridII(j),
      qII = iiQuestion(j);
    let panel = allPanels[z.p].map((v) => R.f(...v)),
      r = Math.max(
        2,
        Math.min(6.5, Math.hypot(panel[1][0] - panel[0][0], panel[1][1] - panel[0][1]) * 0.033),
      );
    if (layout) {
      const [x, y] = layout.point(j, 0, 0);
      const radius = layout.radius ?? 6;
      const [cx, cy] = R.f(x, y),
        [xx, xy] = R.f(x + radius, y),
        [yx, yy] = R.f(x, y + radius);
      r = Math.max(2, Math.min(6.5, Math.hypot(xx - cx, xy - cy), Math.hypot(yx - cx, yy - cy)));
    }
    const kernel = radialKernel(r),
      features = radialKernel(r, true),
      sec = j < 2 ? 0 : isII ? 1 : 2;
    const project = (x, y) => (local ? local.f(x, y, sec) : R.f(x, y));
    let cache = new Map();
    const shift = Math.min(4, Math.max(2, Math.round(r))),
      steps = layout?.radius ? [0] : [...new Set([-shift, -2, 0, 2, shift])];
    const shifts = steps.flatMap((dy) =>
      steps.map((dx) => [dx, dy, 0.9 * Math.hypot(dx, dy), dy * w + dx]),
    );
    function get(row, col) {
      let k = row + ":" + col;
      if (cache.has(k)) return cache.get(k);
      let p = layout
          ? layout.point(j, row, col)
          : mix(z.xy, col / (z.c - 1), row / (z.r === 2 ? 1 : z.r - 1)),
        q = project(...p),
        v = -100,
        bx = q[0],
        by = q[1];
      // Limited sub-cell search tolerates minor page curvature, but never moves to an adjacent cell.
      // Each search displacement is an integer. Round each kernel just once.
      // Page edges still use the clipped sampler.
      const interior = q[0] > 20 && q[0] < w - 20 && q[1] > 20 && q[1] < h - 20;
      const indices = (list) => {
        const a = new Int32Array(list.length);
        for (let i = 0; i < a.length; i++)
          a[i] = Math.round(q[1] + list[i][1]) * w + Math.round(q[0] + list[i][0]);
        return a;
      };
      const inside = interior ? indices(kernel.inner) : null,
        outside = interior ? indices(kernel.ring) : null;
      for (const [dx, dy, penalty, off] of shifts) {
        let raw;
        if (interior) {
          let sumIn = 0,
            sumOut = 0;
          for (let i = 0; i < inside.length; i++) sumIn += g[inside[i] + off];
          for (let i = 0; i < outside.length; i++) sumOut += g[outside[i] + off];
          raw = sumOut / outside.length - sumIn / inside.length;
        } else raw = sample(q[0] + dx, q[1] + dy, kernel);
        const s = raw - penalty;
        if (s > v) {
          v = s;
          bx = q[0] + dx;
          by = q[1] + dy;
        }
      }
      let outer = [],
        inner = [];
      function gather(list, dst) {
        for (let [dx, dy] of list) {
          let ix = Math.round(bx + dx),
            iy = Math.round(by + dy);
          if (ix >= 0 && ix < w && iy >= 0 && iy < h) dst.push(g[iy * w + ix]);
        }
      }
      gather(features.inner, inner);
      gather(features.ring, outer);
      let avg = (arr) => arr.reduce((s, z) => s + z, 0) / Math.max(1, arr.length);
      let bg = avg(outer),
        center = inner.slice().sort((a, b) => a - b),
        p75 = center[Math.floor(center.length * 0.75)] ?? bg;
      let coverage = (t, gain = 1) =>
        inner.filter((z) => (bg - z) * gain > t).length / Math.max(1, inner.length);
      let f = [v, bg - p75, coverage(25), coverage(45), bg];
      // Local exposure normalization: compensate only for a dark paper background,
      // use the same bounded gain on every pixel in this bubble. Never fill missing pixels.
      let gain = Math.max(1, Math.min(1.55, 205 / Math.max(bg, 110)));
      let nf = [
        v * gain,
        (bg - p75) * gain,
        coverage(25, gain),
        coverage(45, gain),
        Math.min(205, bg * gain),
      ];
      if (gain > 1.18) stats.dim++;
      let aux = auxiliaryProbability(f, nf),
        aux19 = sec === 2 ? v19Probability(f, nf) : 0;
      let cell = { v, x: bx, y: by, gx: q[0], gy: q[1], r, row, col, f, nf, gain, aux, aux19 };
      cache.set(k, cell);
      cells.push({
        grid: j,
        row,
        col,
        x: q[0],
        y: q[1],
        r,
        sample: { x: bx, y: by, rx: r, ry: r, f, nf, aux },
      });
      debug.push([j, row, col, ...q, v, ...f.slice(1)]);
      return cell;
    }
    const groupContext = {
      grid: j,
      stats,
      decisions,
      flags,
      selected,
      readPatch: (c) => patch21(c, g, w, h),
      hasCore: (c) => hasCoreInk(c, g, w, h),
      printedRims: (group) => onlyPrintedRims(group, g, w, h),
    };
    const pick = (group, label) => readGroup(group, label, groupContext);
    if (j < 2 || isII) {
      const rows = layout && j === 1 ? nI - 10 : z.r;
      for (let y = 0; y < rows; y++) {
        if (j < 2 && j * 10 + y >= nI) break;
        let label =
          j < 2
            ? "I – câu " + (j === 0 ? y + 1 : y + 11)
            : "II – câu " + (qII + 1) + ", ý " + "abcd"[y];
        let i = pick(
          Array.from({ length: z.c }, (_, c) => get(y, c)),
          label,
        );
        a[j < 2 ? "i" : "ii"].push(i < 0 ? "" : (j < 2 ? "ABCD" : "ĐS")[i]);
      }
    } else {
      const cols = [];
      for (let c = 0; c < 4; c++) {
        let vals = Array.from({ length: 10 }, (_, y) => get(y, c)),
          chars = "0123456789";
        if (c === 0) {
          vals.push(get(-2, c));
          chars += "-";
        }
        if (c === 1 || c === 2) {
          vals.push(get(-1, c));
          chars += ",";
        }
        const prev = selected.length,
          i = pick(vals, `III – câu ${iiiQuestion(j) + 1}, ô ${c + 1}`);
        const options = [
          ...new Set(
            selected
              .slice(prev)
              .map((m) => chars[m.i])
              .filter(Boolean),
          ),
        ];
        cols.push({ value: i < 0 ? "" : chars[i], options });
      }
      columns22.push(cols);
      a.iii.push(readNumber(cols, iiiQuestion(j), flags));
    }
  }
  return { a, columns22, flags: [...new Set(flags)], selected, debug, cells, decisions, stats };
}
let trackingMap = null;
function recognizeGray(
  g,
  {
    paper = null,
    fast = false,
    modeHint = 0,
    nI = 12,
    nII = 3,
    nIII = 4,
    progress = () => {},
  } = {},
) {
  if (g.length !== 768 * 1024) throw Error("Kích thước ảnh xử lý không hợp lệ");
  let best = null;
  let layout = null;
  if (!paper && frameSource.crop === 0) {
    const school = registerExercise(g, schoolTag, true);
    if (school) {
      layout = schoolLayout({ nI, nII, nIII });
      best = { r: school, q: school.quality };
    }
  }
  if (paper) {
    progress(
      paper === "tn"
        ? "Nhận diện lưới ô trả lời TN THPT…"
        : "Kiểm tra mã phiếu và các mốc định vị…",
    );
    const r = paper === "tn" ? registerTN(g, { nI, nII, nIII }) : registerExercise(g, paper);
    layout = r.layout ?? exerciseLayout({ nI, nII, nIII });
    best = { r, q: r.quality };
  } else if (!best && fast && trackingMap) {
    progress("Bám khung phiếu…");
    let m = matchAnchors(
        g,
        768,
        1024,
        { proj: (x, y) => trackingMap(x, y).map((z) => z / 2) },
        anchorBank,
        12,
      ),
      r = fitRobust(m, "projective", 6, 400),
      q = quality(r, nII, nIII, nI);
    if (q && q.inliers >= 38) best = { r, q };
  }
  if (!best) {
    const low = shrink(g);
    for (let mode of fast ? [modeHint] : [0, 2, -0.12, 0.12]) {
      progress(mode === 0 ? "Định vị 3 vùng đáp án…" : "Thử góc chụp và tỷ lệ khác…");
      let coarse = register(low, 384, 512, mode);
      progress("So khớp chữ in và số câu…");
      let m = matchAnchors(g, 768, 1024, coarse, anchorBank),
        f = fitRobust(
          m.filter((a, i) => i < 24 || i >= 42),
          "projective",
          6,
        );
      if (!f || f.good.length < 8) continue;
      let m2 = matchAnchors(
          g,
          768,
          1024,
          { proj: (x, y) => f.f(x, y).map((z) => z / 2) },
          anchorBank,
          12,
        ),
        r = fitRobust(m2, "projective", 6);
      if (!r || r.good.length < 20) continue;
      let q = quality(r, nII, nIII, nI);
      if (r.good.length < 40) {
        let m3 = matchAnchors(
            g,
            768,
            1024,
            { proj: (x, y) => r.f(x, y).map((z) => z / 2) },
            anchorBank,
            12,
          ),
          r3 = fitRobust(m3, "projective", 6),
          q3 = quality(r3, nII, nIII, nI);
        if (q3 && (!q || r3.good.length >= r.good.length)) {
          r = r3;
          q = q3;
        }
      }
      if (!q) continue;
      if (!best || q.inliers > best.q.inliers) best = { r, q };
      if (q.inliers >= 38 || fast) break;
    }
  }
  if (!best) {
    // Uncut sheet geometry measured from the new blank sheet. This is only a
    // starting guess: all three answer regions must still pass printed-anchor checks.
    const uncut = fitMap([
      { rx: 56, ry: 320, x: 56.66, y: 450.05 },
      { rx: 680, ry: 320, x: 475.34, y: 452.05 },
      { rx: 735, ry: 975, x: 463.72, y: 843.0 },
      { rx: 14, ry: 990, x: 66.51, y: 841.89 },
    ]);
    progress("Tìm vùng bài làm trên phiếu chưa cắt phách…");
    for (let dy of fast ? [0] : [0, -55, 55]) {
      let m = matchAnchors(
        g,
        768,
        1024,
        {
          proj: (x, y) => {
            let p = uncut(x, y);
            return [p[0] / 2, (p[1] + dy) / 2];
          },
        },
        anchorBank,
        fast ? 32 : 45,
      );
      let r0 = fitRobust(m, "projective", 6);
      if (!r0 || r0.good.length < 12) continue;
      // On a full sheet successive printed rows are close together. Retry
      // in a tighter window if a neighbouring row won the wider search.
      const projection = { proj: (x, y) => r0.f(x, y).map((z) => z / 2) };
      for (const range of [14, 12]) {
        const m2 = matchAnchors(g, 768, 1024, projection, anchorBank, range),
          r = fitRobust(m2, "projective", 6),
          q = quality(r, nII, nIII, nI);
        if (q && (!best || q.inliers > best.q.inliers)) best = { r, q };
        if (best?.q.inliers >= 38) break;
      }
      if (best?.q.inliers >= 38) break;
    }
  }
  if (!best) {
    // Additional geometry prior for pale/absent grey panel backgrounds. It is only
    // an initial guess: every result still has to pass the same anchor validation.
    const prior = fitMap([
      { rx: 114, ry: 354, x: 151, y: 389 },
      { rx: 358, ry: 357, x: 365, y: 388 },
      { rx: 61, ry: 965, x: 127, y: 893 },
      { rx: 488, ry: 948, x: 463, y: 872 },
    ]);
    progress("Định vị theo mẫu chữ in khi nền phiếu nhạt…");
    for (let dy of fast ? [0] : [0, -65, 65]) {
      const m = matchAnchors(
        g,
        768,
        1024,
        {
          proj: (x, y) => {
            let p = prior(x, y);
            return [p[0] / 2, (p[1] + dy) / 2];
          },
        },
        anchorBank,
        42,
      );
      const r0 = fitRobust(m, "projective", 6);
      if (!r0 || r0.good.length < 12) continue;
      const m2 = matchAnchors(
          g,
          768,
          1024,
          { proj: (x, y) => r0.f(x, y).map((z) => z / 2) },
          anchorBank,
          14,
        ),
        r = fitRobust(m2, "projective", 6);
      let q = quality(r, nII, nIII, nI);
      if (q && (!best || q.inliers > best.q.inliers)) best = { r, q };
      if (q && q.inliers >= 38) break;
    }
  }
  if (!best) {
    trackingMap = null;
    throw Error(
      "Không định vị đủ 3 phần một cách đáng tin cậy. Hãy giữ điện thoại dọc, chụp đủ khung 40–8–6 và tránh bóng hoặc giấy cong.",
    );
  }
  trackingMap = layout ? null : best.r.f;
  progress("Đọc ô tô và kiểm tra độ tương phản…");
  let local = layout ? { enabled: [], f: best.r.f } : localRegistration(best.r);
  let d = decode(g, 768, 1024, best.r, {
    layout,
    local: local.enabled.some(Boolean) ? local : null,
    nI,
    nII,
    nIII,
  });
  if (local.enabled.some(Boolean)) {
    // Verify that changing the geometric map did not silently change a marked answer.
    let global = decode(g, 768, 1024, best.r, { nI, nII, nIII });
    reconcile(d, global);
  }
  checkFaintTails(d);
  d.flags = [...new Set(d.flags)];
  best.q.localSections = local.enabled.filter(Boolean).length;
  best.q.adaptiveMarks = d.stats.rescued;
  best.q.dimCells = d.stats.dim;
  best.q.suggestedMarks = d.stats.suggested;
  best.q.suggestedV19 = d.stats.suggested19;
  best.q.suggestedV20 = d.stats.suggested20;
  best.q.suggestedV21 = d.stats.suggested21;
  best.q.modelDisagreements = d.stats.disagree;
  let answers = [...d.a.i, ...d.a.ii, ...d.a.iii];
  if (!answers.some(Boolean) && !d.selected.length)
    d.flags.push("Không thấy đáp án đã tô. Hãy xác nhận nếu đây thực sự là phiếu trắng.");
  return {
    ...d,
    reviewHints: d.decisions
      .filter((a) => a.hint !== undefined)
      .map(({ label, hint }) => ({ label, hint })),
    quality: best.q,
    scoreAnchors: layout
      ? layout.scores(best.r.f)
      : scoreAnchors(local.f, nII, nIII).filter((a) => nI || a.section !== 0),
    trackPoints: best.r.good.map((a) => ({ x: a.x, y: a.y, section: a.section, s: a.s })),
    outline: (layout
      ? layout.tn
        ? layout.corners
        : corners
      : [
          [56, 320],
          [680, 320],
          [735, 975],
          [14, 990],
        ]
    ).map((p) => best.r.f(...p)),
  };
}
// Alternate full-page registration. Crop only the top 25% internally; return all coordinates in the original frame.
let preferredCrop = 0;
function recognizeAdaptive(g, options = {}) {
  if (options.paper) {
    frameSource.crop = 0;
    trackingMap = null;
    return recognizeGray(g, options);
  }
  let err;
  const modes =
    options.fast && preferredCrop ? [...new Set([preferredCrop, 0, 0.25, 0.15])] : [0, 0.25, 0.15];
  for (let f of modes) {
    try {
      if (f !== frameSource.crop) {
        trackingMap = null;
        frameSource.crop = f;
      }
      let d = recognizeGray(f ? cropGray(g, f) : g, options);
      preferredCrop = f;
      if (f) {
        let y = (v) => 1024 * f + v * (1 - f);
        for (let c of [...d.cells, ...d.selected, ...d.trackPoints]) {
          c.y = y(c.y);
          if (c.sample) {
            c.sample.y = y(c.sample.y);
            c.sample.ry *= 1 - f;
          }
          if (c.r) c.r *= Math.sqrt(1 - f);
        }
        d.outline = d.outline.map((p) => [p[0], y(p[1])]);
        for (const anchor of d.scoreAnchors)
          anchor.points = anchor.points.map(([x, v]) => [x, y(v)]);
      }
      return d;
    } catch (e) {
      err = e;
    }
  }
  throw err;
}
function rgbaToGray(rgba) {
  let g = new Uint8Array(768 * 1024);
  for (let i = 0, j = 0; i < g.length; i++, j += 4)
    g[i] = Math.round(0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]);
  return g;
}

export { assemble22, decode, recognizeGray, rgbaToGray, recognizeAdaptive };
