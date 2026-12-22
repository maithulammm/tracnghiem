import { gridII, iiQuestion, iiiQuestion } from "../data/exams.js";

// Preserve physical positions. Never score a shorter number after a disputed digit.
export function assemble22(cols) {
  const start = cols.findIndex((t) => t.value);
  const last = cols.reduce((q, t, i) => (t.value ? i : q), -1);
  const interior = cols.some((t, i) => !t.value && start < i && i < last);
  const ambiguous = cols.some((t) => t.disputed || (!t.value && t.options.length > 0));
  return {
    value: interior || ambiguous ? "" : cols.map((t) => t.value).join(""),
    interior,
    ambiguous,
    start,
  };
}

export function readNumber(cols, question, flags) {
  const prefix = "III – câu " + (question + 1) + " ";
  const { value, interior, ambiguous, start } = assemble22(cols);
  if (interior) flags.push(prefix + "có ô trống giữa các ký tự, tạm để trống cả câu");
  else if (ambiguous) flags.push(prefix + "có ký tự chưa rõ, tạm để trống cả câu");
  else if (start > 0) flags.push(prefix + "có ô trống trước ký tự được tô");
  if (value && !/^-?(?:\d+(?:,\d+)?|,\d+)$/.test(value))
    flags.push(prefix + "không tạo thành một số hợp lệ");
  return value;
}

function mergeColumn(local, global, decision) {
  const q = iiiQuestion(decision.grid);
  const col = local.columns22[q][decision.col],
    other = global.columns22[q][decision.col];
  col.options = [
    ...new Set([col.value, ...col.options, other.value, ...other.options].filter(Boolean)),
  ];
  // Keep an agreed suggestion orange. Conflicting symbols or a mark versus a
  // blank require a review, even at the rightmost end of the number.
  if (col.value !== other.value || col.options.length > 1) {
    col.value = "";
    col.disputed = true;
    decision.index = -1;
  }
  return q;
}

export function reconcile(local, global) {
  const changed = new Set();
  for (const [k, a] of local.decisions.entries()) {
    const b = global.decisions[k];
    if (a.hint !== b.hint) a.hint = undefined;
    if (a.state === b.state && (a.state === "empty" || (a.state === "mark" && a.index === b.index)))
      continue;
    const marks = local.selected.filter((c) => c.label === a.label);
    const extra = global.selected.filter(
      (c) => c.label === a.label && !marks.some((v) => v.row === c.row && v.col === c.col),
    );
    const numeric = a.grid >= 5 && !gridII(a.grid);
    const field = a.grid < 2 ? "i" : "ii";
    const index = a.grid < 2 ? a.grid * 10 + a.row : iiQuestion(a.grid) * 4 + a.row;
    const sameReading = numeric
      ? local.columns22[iiiQuestion(a.grid)][a.col].value ===
        global.columns22[iiiQuestion(a.grid)][a.col].value
      : local.a[field][index] === global.a[field][index];
    if (a.state === "uncertain" && !extra.length && a.index === b.index && sameReading) continue;
    if (!b.risk && b.state === "uncertain") {
      if (
        a.state === "mark" &&
        a.index === b.top &&
        b.index === a.index &&
        !extra.length &&
        b.prob >= 0.48 &&
        b.norm >= 0.85
      )
        continue;
      if (a.state === "empty" && b.prob < 0.08 && b.norm < 0.18) continue;
    }
    if (a.state === "uncertain" && b.state === "empty" && sameReading) continue;
    local.flags.push(a.label + " – đối chiếu vị trí ô tô chưa thống nhất");
    for (const c of marks) c.uncertain = true;
    local.selected.push(...extra.map((c) => ({ ...c, uncertain: true })));
    a.state = "uncertain";
    a.risk = "registration";
    a.hint = undefined;
    if (numeric) changed.add(mergeColumn(local, global, a));
    else if (!sameReading) {
      // A differing registration can reveal a second fill under a previously green mark.
      local.a[field][index] = "";
      a.index = -1;
    }
  }
  for (const q of changed) {
    const prefix = "III – câu " + (q + 1) + " ";
    local.flags = local.flags.filter((f) => !f.startsWith(prefix));
    local.a.iii[q] = readNumber(local.columns22[q], q, local.flags);
  }
  local.flags = [...new Set(local.flags)];
}
