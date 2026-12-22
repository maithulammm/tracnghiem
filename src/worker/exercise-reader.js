import { corners, guides, bitX } from "../data/exercise-layout.js";
import { fitMap } from "./geometry.js";
const w = 768,
  h = 1024;
export function squareCandidates(g) {
  // Estimate paper white from the brighter half of the frame.
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i += 13) hist[g[i]]++;
  let white = 255,
    count = 0;
  while (white > 0 && (count += hist[white]) < g.length / 52) white--;
  const threshold = Math.max(35, white * 0.57);
  const visited = new Uint8Array(g.length),
    queue = new Int32Array(g.length),
    found = [];
  for (let i = 0; i < g.length; i++) {
    if (visited[i] || g[i] >= threshold) continue;
    let left = w,
      top = h,
      right = 0,
      bottom = 0,
      n = 1,
      sx = 0,
      sy = 0;
    queue[0] = i;
    visited[i] = 1;
    for (let j = 0; j < n; j++) {
      const p = queue[j],
        x = p % w,
        y = Math.floor(p / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      sx += x;
      sy += y;
      for (const a of [p - 1, p + 1, p - w, p + w]) {
        if (a < 0 || a >= g.length || (a === p - 1 && x === 0) || (a === p + 1 && x === w - 1))
          continue;
        if (!visited[a] && g[a] < threshold) {
          visited[a] = 1;
          queue[n++] = a;
        }
      }
    }
    const bw = right - left + 1,
      bh = bottom - top + 1,
      fill = n / (bw * bh);
    if (
      left > 0 &&
      top > 0 &&
      right < w - 1 &&
      bottom < h - 1 &&
      n >= 24 &&
      n < 2500 &&
      bw / bh > 0.52 &&
      bw / bh < 1.9 &&
      fill > 0.58
    )
      found.push({ x: sx / n, y: sy / n, n, fill });
  }
  return found;
}
const distance = (a, x, y) => Math.hypot(a.x - x, a.y - y);
export function registerExercise(g, tag, optional = false) {
  const squares = squareCandidates(g);
  const groups = corners.map(([rx, ry]) =>
    squares
      .filter((p) => p.n >= 112 && Math.abs(p.x - rx) < 245 && Math.abs(p.y - ry) < 304)
      .sort((a, b) => b.n * b.fill - a.n * a.fill)
      .slice(0, 5),
  );
  let mismatch = false;
  for (const a of groups[0])
    for (const b of groups[1])
      for (const c of groups[2])
        for (const d of groups[3]) {
          const pts = [a, b, c, d];
          const size = pts.map((p) => p.n),
            mean = size.reduce((n, v) => n + v, 0) / 4;
          if (
            Math.min(...size) * 2.7 < Math.max(...size) ||
            b.x - a.x < 340 ||
            c.x - d.x < 340 ||
            c.y - b.y < 470 ||
            d.y - a.y < 470
          )
            continue;
          if (
            Math.abs(a.y - b.y) > 180 ||
            Math.abs(d.y - c.y) > 180 ||
            Math.abs(a.x - d.x) > 190 ||
            Math.abs(b.x - c.x) > 190
          )
            continue;
          if (Math.abs(((b.x - a.x) * (d.y - a.y)) / mean - 1173) > 400) continue;
          const matches = pts.map((p, i) => ({ ...p, rx: corners[i][0], ry: corners[i][1] }));
          let f = fitMap(matches);
          if (!f) continue;
          for (const [rx, ry] of guides) {
            const [x, y] = f(rx, ry);
            const near = squares.find(
              (p) => p.n > mean * 0.1 && p.n < mean * 0.53 && distance(p, x, y) < 8,
            );
            if (near) matches.push({ ...near, rx, ry });
          }
          if (matches.length < 9) continue;
          f = fitMap(matches);
          if (!f) continue;
          const rms = Math.sqrt(
            matches.reduce((s, p) => s + distance(p, ...f(p.rx, p.ry)) ** 2, 0) / matches.length,
          );
          if (!Number.isFinite(rms) || rms > 3.2) continue;
          const shade = (x, y) => {
            const [px, py] = f(x, y).map(Math.round);
            if (!(px >= 1 && px < w - 1 && py >= 1 && py < h - 1)) return null;
            let s = 0;
            for (let dx = -1; dx <= 1; dx++)
              for (let dy = -1; dy <= 1; dy++) s += g[(py + dy) * w + px + dx];
            return s / 9;
          };
          let detected = 0;
          for (let i = 0; i < 32; i++) {
            const x = bitX(i);
            const bit = shade(x, 32),
              reference = shade(x, 46);
            if (bit === null || reference === null) {
              detected = null;
              break;
            }
            if (bit < 0.64 * reference) detected |= 1 << i;
          }
          if (detected === null) continue;
          if (detected >>> 0 !== tag) {
            mismatch = true;
            continue;
          }
          return {
            f,
            good: matches.map((p) => ({
              ...p,
              s: p.fill,
              section: Math.min(2, Math.floor(p.ry / 342)),
            })),
            quality: {
              exercise: true,
              anchors: 10,
              inliers: matches.length,
              rms,
              mean: matches.reduce((s, p) => s + p.fill, 0) / matches.length,
            },
          };
        }
  if (optional) return null;
  throw Error(
    mismatch
      ? "Mã phiếu không khớp. Chọn đúng bài tập và chụp rõ dải mã phía trên."
      : "Hãy chụp dọc, lấy đủ bốn ô đen ở góc phiếu bài tập và giữ giấy phẳng.",
  );
}
