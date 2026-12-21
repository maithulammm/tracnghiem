import { iiiGrid, iiiQuestion } from "../data/exams.js";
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
    q >=
      (sec === "I" ? profile(grade).nI : sec === "II" ? profile(grade).nII : profile(grade).nIII) ||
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
      ? c.grid === iiiGrid(item.q)
      : item.sec === "II"
        ? c.grid === iiGrid(item.q) && c.row === item.sub
        : c.grid === (item.q < 10 ? 0 : 1) && c.row === (item.q < 10 ? item.q : item.q - 10),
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
    return ["iii", iiiQuestion(c.grid)];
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
// Keep review hints separate from the marked cells and the graded answers.
export function reviewHint(d, item, exam = state.exam) {
  const hints = new Map();
  for (const { label, hint } of d.reviewHints || []) {
    const info = warningInfo21(label, exam);
    if (info?.key === item.key) hints.set(info.col, hint);
  }
  if (!hints.size) return null;
  if (item.sec !== "III") {
    const value = hints.get(-1);
    if (!(item.sec === "I" ? ["A", "B", "C", "D"] : ["Đ", "S"]).includes(value)) return null;
    const choice = value === "Đ" ? "Đúng" : value === "S" ? "Sai" : value;
    return { message: "Nét rõ hơn ở ô " + choice + ". Kiểm tra cả nét còn lại.", value, choice };
  }
  const cols = d.columns22?.[item.q];
  if (cols?.length !== 4) return null;
  const notes = [],
    proposed = [];
  let complete = true;
  for (const [i, c] of cols.entries()) {
    const hint = hints.get(i);
    if (c.disputed) return null;
    if (hint === undefined) {
      if ((!c.value && c.options.length) || c.options.length > 1) complete = false;
      proposed.push(c);
      continue;
    }
    if (c.value || (hint && !c.options.includes(hint))) return null;
    // Do not offer a shortened number when a column may be blank.
    if (!hint) complete = false;
    const word = hint === "," ? "dấu phẩy" : hint === "-" ? "dấu trừ" : hint;
    notes.push("Cột " + (i + 1) + (word ? " có nét rõ hơn ở " + word : " có thể để trống"));
    proposed.push({ value: hint, options: [] });
  }
  if (!notes.length) return null;
  const options = complete ? options22(proposed) : [];
  const value = options.length === 1 ? options[0] : null;
  return { message: notes.join(" · ") + ".", value, choice: value };
}

// A short list of paired choices can be reviewed in a single view. If a row
// needs typing, has more than two readings or was edited, use individual review.
export function quickReviewRows(d, items, answers) {
  if (items.length < 2 || items.length > 5) return null;
  const rows = [];
  for (const item of items) {
    if (answers[item.field][item.index] || d.a[item.field][item.index]) return null;
    if (item.sec === "III") {
      const cols = d.columns22[item.q];
      if (!cols?.some((c) => c.faintTail)) return null;
      const choices = options22(cols);
      if (choices.length !== 2) return null;
      rows.push({ item, choices, value: "" });
    } else {
      const hint = reviewHint(d, item);
      if (!hint?.value) return null;
      const choices = cellsFor21({ cells: d.selected }, item)
        .sort((a, b) => a.col - b.col)
        .map(sampleChar);
      if (choices.length !== 2 || !choices.includes(hint.value)) return null;
      rows.push({ item, choices, value: hint.value });
    }
  }
  return rows;
}
// Options come only from visible strokes in this question. Never consult the key.
function options22(columns) {
  if (columns?.length !== 4) return [];
  const sets = columns.map((t) => [...new Set([t.value, ...t.options].filter(Boolean))]);
  // Only the sheet-level check can make the last digit optional for review.
  // Do not infer a shorter answer from an ordinary unresolved column.
  const last = sets.reduce((prev, s, i) => (s.length ? i : prev), -1);
  if (last > 0 && columns[last].faintTail && sets[last].length === 1) sets[last].unshift("");
  while (sets.length && !sets[0].length) sets.shift();
  while (sets.length && !sets[sets.length - 1].length) sets.pop();
  if (!sets.length || sets.some((a) => !a.length) || sets.reduce((n, a) => n * a.length, 1) > 8)
    return [];
  let values = [""];
  for (const choices of sets) values = values.flatMap((s) => choices.map((v) => s + v));
  return values.filter(validShort);
}

export { hasUnreviewedFlags, pending21, reviewGroups21, reviewCells21, cellsFor21, options22 };
