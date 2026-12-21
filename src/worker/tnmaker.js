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
const large = [
  [544, 44],
  [47.8, 332.8],
  [545.6, 321.3],
  [719.6, 321.3],
];
const small = [
  ...[366.6, 544.2, 569.6, 674.3].flatMap((y) => [225.7, 383.8, 542].map((x) => [x, y])),
  ...[181.2, 282.5, 484.8, 585.6].flatMap((x) => [
    [x, 687.1],
    [x, 956.1],
  ]),
  [383.4, 956.1],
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
export function tnLayout({ nI, nII, nIII }) {
  return {
    tn: true,
    point(j, row, col) {
      if (j < 2) return [xs[4 * (j + Math.floor(row / 10)) + col], ys[row % 10]];
      if (gridII(j)) return [tf[2 * iiQuestion(j) + col], 613.7 + 15.3 * row];
      return [digits[4 * iiiQuestion(j) + col], dy[row + 2]];
    },
    scores(f) {
      const result = [];
      function add(section, x, y, question = null) {
        result.push({ section, question, points: [f(x, y), f(x + 16, y), f(x, y + 16)] });
      }
      if (nI) add(0, 159, 354);
      if (nII) add(1, 157, 557);
      if (nIII) add(2, 154, 687);
      for (let q = 0; q < nII; q++) add(1, q ? tf[q * 2] + 15 : 62, q ? 557 : 582, q);
      return result;
    },
  };
}
export function registerTN(g) {
  const sq = squareCandidates(g);
  const groups = tnCorners.map(([x, y]) =>
    sq
      .filter((p) => p.n >= 75 && Math.abs(p.x - x) < 233 && Math.abs(p.y - y) < 262)
      .sort((a, b) => b.n * b.fill - a.n * a.fill)
      .slice(0, 5),
  );
  for (const a of groups[0])
    for (const b of groups[1])
      for (const c of groups[2])
        for (const d of groups[3]) {
          const pts = [a, b, c, d],
            area = pts.reduce((s, p) => s + p.n, 0) / 4;
          if (
            b.x - a.x < 345 ||
            c.x - d.x < 345 ||
            d.y - a.y < 495 ||
            c.y - b.y < 495 ||
            pts.some((p) => p.n < area * 0.47 || p.n > area * 1.9) ||
            Math.abs(((b.x - a.x) * (d.y - a.y)) / area - 1800) > 690
          )
            continue;
          const good = pts.map((p, i) => ({ ...p, rx: tnCorners[i][0], ry: tnCorners[i][1] }));
          let f = fitMap(good);
          if (!f) continue;
          for (const marks of [large, small]) {
            for (const [rx, ry] of marks) {
              const [x, y] = f(rx, ry),
                size = area * (marks === large ? 1 : 0.24);
              const hit = sq.find(
                (p) => p.n > size * 0.46 && p.n < size * 1.95 && Math.hypot(p.x - x, p.y - y) < 7,
              );
              if (hit) good.push({ ...hit, rx, ry });
            }
            if (good.length < 6) break;
            f = fitMap(good);
            if (!f) break;
          }
          if (
            !f ||
            good.length < 21 ||
            good.filter((p) => p.ry > 680).length < 7 ||
            good.filter((p) => p.ry >= 360 && p.ry < 680).length < 7
          )
            continue;
          let sum = 0;
          for (const p of good) {
            const [x, y] = f(p.rx, p.ry);
            sum += (x - p.x) ** 2 + (y - p.y) ** 2;
            p.section = p.ry < 545 ? 0 : p.ry < 680 ? 1 : 2;
            p.s = p.fill;
          }
          const rms = Math.sqrt(sum / good.length);
          if (!(rms < 2.8)) continue;
          return {
            f,
            good,
            quality: {
              tn: true,
              inliers: good.length,
              anchors: 29,
              rms,
              mean: good.reduce((s, p) => s + p.s, 0) / good.length,
            },
          };
        }
  throw Error(
    "Không khớp phiếu TNMaker 2025. Chụp dọc toàn trang, đủ bốn góc đen và giữ giấy phẳng.",
  );
}
