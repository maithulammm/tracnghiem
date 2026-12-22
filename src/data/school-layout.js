import { gridII, iiQuestion, iiiQuestion } from "./exams.js";

// Reserved tag for the printable school form. Original school stationery
// without the tag continues through the photographic registration path.
export const schoolTag = 0x53434f4c;
export function schoolLayout({ nI, nII, nIII }) {
  function point(j, row, col) {
    if (j < 2) return [109 + 163 * (j + Math.floor(row / 10)) + 29 * col, 351 + 17 * (row % 10)];
    if (gridII(j)) {
      const q = iiQuestion(j);
      return [109 + 163 * Math.floor(q / 2) + 59 * (q % 2) + 29 * col, 586 + 17 * row];
    }
    return [103 + 106 * iiiQuestion(j) + 18 * col, 780 + 17 * row];
  }
  function scores(f) {
    const out = [];
    function add(section, x, y, question = null) {
      out.push({ section, question, points: [f(x, y), f(x + 16, y), f(x, y + 16)] });
    }
    add("total", 606, 195);
    if (nI) add(0, 167, 307);
    if (nII) add(1, 165, 526);
    if (nIII) add(2, 170, 667);
    for (let q = 0; q < nII; q++)
      add(1, q ? 122 + 163 * Math.floor(q / 2) + 59 * (q % 2) : 60, q ? 526 : 550, q);
    return out;
  }
  return { point, scores, radius: 3.9 };
}
