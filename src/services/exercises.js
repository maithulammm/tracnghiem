import { canCompact } from "../data/tn-layout.js";
import { cleanEntry } from "./catalog.js";
import { normalizeShort, validShort } from "../utils/validation.js";
export const storageKey = "omr-exercises-v1";
export const maxChoice = (type) => (type === "school" ? 12 : 40);
export function maximum(c) {
  return (c.nI * c.choicePoints + c.nII * c.levels[4] + c.nIII * c.shortPoints) / 100;
}
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function label(s, size, name) {
  check(
    typeof s === "string" && s.trim() && s.length <= size && !/[<>\x00-\x1f]/.test(s),
    "Kiểm tra " + name + ".",
  );
  return s.trim();
}
export function exercise(raw, requireKey = true) {
  const { id, type, nI, nII, nIII, levels, choicePoints, shortPoints } = raw;
  check(
    typeof id === "string" && /^[a-f0-9]{32}$/.test(id) && ["print", "school", "tn"].includes(type),
    "Phiếu không hợp lệ.",
  );
  const name = label(raw.name, 56, "tên bài tập"),
    subject = label(raw.subject, 36, "môn học"),
    grade = label(raw.grade, 12, "lớp"),
    code = label(raw.code, 12, "mã đề");
  const range = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
  check(
    range(nI, 0, maxChoice(type)) &&
      range(nII, 0, type === "tn" ? 8 : 4) &&
      range(nIII, 0, type === "tn" ? 6 : 4) &&
      nI + nII + nIII > 0,
    "Chọn ít nhất một câu trong giới hạn của mẫu.",
  );
  check(
    range(choicePoints, nI ? 1 : 0, 10000) && range(shortPoints, nIII ? 1 : 0, 10000),
    "Kiểm tra điểm mỗi câu.",
  );
  check(
    Array.isArray(levels) &&
      levels.length === 5 &&
      levels[0] === 0 &&
      levels.every((v, i) => range(v, 0, 10000) && (!i || levels[i - 1] <= v)) &&
      (!nII || levels[4] > 0),
    "Điểm phần II phải tăng dần hoặc bằng nhau và có mức tối đa lớn hơn 0.",
  );
  const item = {
    id,
    name,
    subject,
    grade,
    code,
    type,
    nI,
    nII,
    nIII,
    levels: [...levels],
    choicePoints,
    shortPoints,
  };
  if (raw.compact === true && canCompact(item)) item.compact = true;
  if (requireKey) {
    const a = raw.answers;
    for (const [k, n, opts] of [
      ["i", nI, "ABCD"],
      ["ii", 4 * nII, "ĐS"],
      ["iii", nIII, ""],
    ]) {
      for (let j = 0; j < n; j++) {
        const v = a?.[k]?.[j];
        if (opts)
          check(
            typeof v === "string" && v.length === 1 && opts.includes(v),
            "Thiếu đáp án phần " +
              k.toUpperCase() +
              ", câu " +
              (k === "i" ? j + 1 : Math.floor(j / 4) + 1 + "abcd"[j % 4]) +
              ".",
          );
        else {
          const norm = normalizeShort(v);
          check(
            validShort(norm) && norm.length <= 4 && norm[0] !== ",",
            "Phần III, câu " + (j + 1) + " cần số tối đa 4 ký tự, ví dụ 0,25.",
          );
        }
      }
    }
    item.answers = cleanEntry({ code, answers: a }, item).answers;
  }
  return item;
}
export function exerciseProfile(item) {
  return {
    nI: item.nI,
    nII: item.nII,
    nIII: item.nIII,
    choicePoints: item.choicePoints,
    shortPoints: item.shortPoints,
    levels: item.levels,
    subject: item.subject,
    subjectId: "exercise",
    grade: item.grade,
    enabled: true,
    label: item.name + " · Lớp " + item.grade,
    codes: { s0: item.code },
  };
}
function storedRows() {
  const rows = JSON.parse(localStorage.getItem(storageKey) || "[]");
  if (!Array.isArray(rows)) throw Error("Kho phiếu trên máy không hợp lệ.");
  return rows;
}
export function listExercises(onInvalid) {
  const valid = [];
  for (const row of storedRows()) {
    try {
      valid.push(exercise(row));
    } catch {
      onInvalid?.();
    }
  }
  return valid;
}
export function storeExercise(item, remove = false) {
  // Keep unreadable rows intact when saving other exercises.
  const rows = storedRows().filter((r) => r?.id !== item.id);
  if (!remove) rows.unshift(exercise(item));
  localStorage.setItem(storageKey, JSON.stringify(rows));
  return listExercises();
}
