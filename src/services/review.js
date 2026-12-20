import { gridII, iiGrid, iiQuestion, profile } from "../data/exams.js";
import { state } from "../state/store.js";
import { normalizeShort, validShort } from "../utils/validation.js";
import { sampleChar } from "./grading.js";

function warningInfo21(text, grade) {
  const m = /^(III|II|I) – câu (\d+)(?:, ý ([abcd])|, ô ([1-4]))?(?=\s|$)/.exec(text);
  if (!m) return null;
  const sec = m[1],
    q = Number(m[2]) - 1,
    sub = m[3] ? "abcd".indexOf(m[3]) : -1,
    col = m[4] ? Number(m[4]) - 1 : -1;
  if (
    q < 0 ||
    q >= (sec === "I" ? 12 : sec === "II" ? profile(grade).nII : profile(grade).nIII) ||
    (sec === "II" && sub < 0)
  )
    return null;
  const index = sec === "II" ? 4 * q + sub : q,
    field = sec.toLowerCase(),
    key = field + "-" + index;
  const title = "Phần " + sec + " · Câu " + (q + 1) + (sec === "II" ? ", ý " + m[3] : "");
  let reason = text.slice(m[0].length).replace(/^\s*–?\s*/, "");
  if (col >= 0) reason = "Ô " + (col + 1) + " · " + reason;
  return { key, sec, q, sub, col, field, index, title, reason };
}
function pending21() {
  if (!state.recognized || state.teacherReviewed) return [];
  const done = state.recognized.reviewed21 || {};
  return (state.recognized.flags || []).filter(
    (f) => !Object.prototype.hasOwnProperty.call(done, warningInfo21(f, state.exam)?.key || ""),
  );
}
function reviewGroups21(list) {
  const map = new Map();
  for (const f of list) {
    const d = warningInfo21(f, state.exam);
    if (!d) continue;
    if (!map.has(d.key)) map.set(d.key, { ...d, reasons: [], cols: [] });
    const a = map.get(d.key);
    a.reasons.push(d.reason);
    if (d.col >= 0 && !a.cols.includes(d.col)) a.cols.push(d.col);
  }
  return [...map.values()];
}
function cellsFor21(d, item) {
  return (d.cells || []).filter((c) =>
    item.sec === "III"
      ? c.grid === 5 + item.q
      : item.sec === "II"
        ? c.grid === iiGrid(item.q) && c.row === item.sub
        : c.grid === (item.q < 10 ? 0 : 1) && c.row === item.q % 10,
  );
}

function reviewCells21(d, answers, confirmed = false) {
  if (!answers || (!confirmed && !d.reviewed21)) return (d.selected || []).slice();
  const marks = [];
  const replaced = new Set();
  const warnings = new Set(reviewGroups21(d.flags || []).map((item) => item.key));
  const offsets = answers.iii.map((answer, index) => {
    const columns = d.columns22?.[index] || [];
    const start = columns.findIndex((t) => t.value || t.options?.length);
    return start > 0 && options22(columns).includes(normalizeShort(answer)) ? start : 0;
  });
  function address(c) {
    if (c.grid < 2) return ["i", c.grid * 10 + c.row];
    if (gridII(c.grid)) return ["ii", iiQuestion(c.grid) * 4 + c.row];
    return ["iii", c.grid - 5];
  }
  for (const c of d.cells || []) {
    const [field, index] = address(c),
      key = field + "-" + index;
    const value = normalizeShort(answers[field][index] || "");
    const checked = Object.prototype.hasOwnProperty.call(d.reviewed21 || {}, key);
    if (!checked && !confirmed) continue;
    // Keep the measured center for unchanged, unambiguous answers.
    if (!checked && value === d.a[field][index] && !warnings.has(key)) continue;
    replaced.add(key);
    const symbol = field === "iii" ? value[c.col - offsets[index]] : value;
    if (symbol && symbol === sampleChar(c)) marks.push({ ...c, uncertain: false });
  }
  return (d.selected || []).filter((c) => !replaced.has(address(c).join("-"))).concat(marks);
}

function hasUnreviewedFlags() {
  return pending21().length > 0;
}
// Options come only from visible strokes in this question. Never consult the key.
function options22(columns) {
  if (columns?.length !== 4) return [];
  const sets = columns.map((t) => [...new Set([t.value, ...t.options].filter(Boolean))]);
  while (sets.length && !sets[0].length) sets.shift();
  while (sets.length && !sets[sets.length - 1].length) sets.pop();
  if (!sets.length || sets.some((a) => !a.length) || sets.reduce((n, a) => n * a.length, 1) > 8)
    return [];
  let values = [""];
  for (const choices of sets) values = values.flatMap((s) => choices.map((v) => s + v));
  return values.filter(validShort);
}

export { hasUnreviewedFlags, pending21, reviewGroups21, reviewCells21, cellsFor21, options22 };
