import { gridII, iiQuestion, iiiQuestion } from "./exams.js";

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
export const canCompact = ({ type, nI, nII, nIII }) =>
  type === "tn" && [12, 18].includes(nI) && nII === 4 && nIII === 6;
export function tnLayout({ nI, nII, nIII }, newer) {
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
        result.push({
          section,
          question,
          tight: section !== "total",
          labelTotal: section === "total",
          points: [f(x, y), f(x + 24, y), f(x, y + 24)],
        });
      }
      add("total", newer ? 600 : 630, newer ? 372 : 349);
      if (newer) {
        if (nI) add(0, 192, 374);
        if (nII) add(1, 195, 550);
        if (nIII) add(2, 200, 664);
        for (let q = 0; q < nII; q++)
          add(
            1,
            q === 1 ? 236 : q ? 156 + 136 * Math.floor(q / 2) + 62 * (q % 2) : 108,
            q ? 549 : 570,
            q,
          );
        return result;
      }
      if (nI) add(0, 159, 354);
      if (nII) add(1, 155, 557);
      if (nIII) add(2, 154, 687);
      for (let q = 0; q < nII; q++)
        add(1, q === 1 ? 198 : q ? tf[q * 2] + 15 : 58, q ? 557 : 582, q);
      return result;
    },
  };
}
