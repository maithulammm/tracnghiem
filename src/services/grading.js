import { iiiGrid, iiiQuestion } from "../data/exams.js";
import { gridII, iiGrid, iiQuestion, profile } from "../data/exams.js";
import { normalizeShort, shortCorrect, shortKeyLabel, shortOptions } from "../utils/validation.js";

function calculate(a, k, grade = "6") {
  let cfg = profile(grade),
    p = [0, 0, 0],
    partII = [],
    rows = [];
  for (let j = 0; j < cfg.nI; j++) {
    let s = a.i[j] === k.i[j] ? cfg.choicePoints : 0;
    p[0] += s;
    rows.push(["I – " + (j + 1), a.i[j], k.i[j], s / 100, ""]);
  }
  for (let q = 0; q < cfg.nII; q++) {
    let n = 0,
      detail = [];
    for (let j = q * 4; j < q * 4 + 4; j++) {
      let ok = a.ii[j] === k.ii[j];
      n += ok ? 1 : 0;
      detail.push("abcd"[j % 4] + ": " + (ok ? "✓" : "✗"));
    }
    let s = cfg.levels[n];
    p[1] += s;
    partII.push(s / 100);
    rows.push([
      "II – " + (q + 1),
      a.ii
        .slice(q * 4, q * 4 + 4)
        .map((x) => x || "—")
        .join(" "),
      k.ii.slice(q * 4, q * 4 + 4).join(" "),
      s / 100,
      n + "/4; " + detail.join(" "),
    ]);
  }
  for (let j = 0; j < cfg.nIII; j++) {
    let s = shortCorrect(a.iii[j], k.iii[j], grade, j) ? cfg.shortPoints : 0;
    p[2] += s;
    rows.push(["III – " + (j + 1), a.iii[j], shortKeyLabel(k.iii[j], grade, j), s / 100, ""]);
  }
  return {
    partII,
    p: p.map((x) => x / 100),
    total: p.reduce((x, y) => x + y, 0) / 100,
    rows,
  };
}
function correctionCells(a, k, cells, grade = "6") {
  let out = [];
  function add(grid, row, col) {
    let c = cells.find((v) => v.grid === grid && v.row === row && v.col === col);
    if (c) out.push(c);
  }
  for (let j = 0; j < profile(grade).nI; j++)
    if (a.i[j] !== k.i[j]) add(j < 10 ? 0 : 1, j < 10 ? j : j - 10, "ABCD".indexOf(k.i[j]));
  for (let j = 0; j < profile(grade).nII * 4; j++)
    if (a.ii[j] !== k.ii[j]) add(iiGrid(Math.floor(j / 4)), j % 4, "ĐS".indexOf(k.ii[j]));
  for (let j = 0; j < profile(grade).nIII; j++)
    if (!shortCorrect(a.iii[j], k.iii[j])) {
      const options = shortOptions(k.iii[j]);
      const str = options.find(
        (v) =>
          v.length <= 4 &&
          [...v].every((ch, col) =>
            cells.some(
              (c) =>
                c.grid === iiiGrid(j) &&
                c.col === col &&
                c.row ===
                  (ch === "-" ? -2 : ch === "," ? -1 : /^[0-9]$/.test(ch) ? Number(ch) : NaN),
            ),
          ),
      );
      if (!str) continue;
      const diff = [...str]
        .map((ch, col) => ({ ch, col }))
        .filter(({ ch, col }) => normalizeShort(a.iii[j])?.[col] !== ch);
      for (let { ch, col } of diff.length ? diff : [...str].map((ch, col) => ({ ch, col })))
        add(iiiGrid(j), ch === "-" ? -2 : ch === "," ? -1 : Number(ch), col);
    }
  return out;
}
function uncertainCell(c, flags) {
  let label =
    c.grid < 2
      ? "I – câu " + (c.row + (c.grid === 0 ? 1 : 11))
      : gridII(c.grid)
        ? "II – câu " + (iiQuestion(c.grid) + 1) + ", ý " + "abcd"[c.row]
        : "III – câu " + (iiiQuestion(c.grid) + 1);
  return flags.some(
    (f) =>
      f === label ||
      f.startsWith(label + " ") ||
      f.startsWith(label + ",") ||
      f.startsWith("Không thấy đáp án"),
  );
}
function sampleChar(c) {
  return c.grid < 2
    ? "ABCD"[c.col]
    : gridII(c.grid)
      ? "ĐS"[c.col]
      : c.row === -2
        ? "-"
        : c.row === -1
          ? ","
          : String(c.row);
}

export { sampleChar, calculate, correctionCells, uncertainCell };
