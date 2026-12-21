import { EXAMS, subjects, slots } from "../data/exams.js";
import { canonicalShort, validShortKey } from "../utils/validation.js";
const check = (ok, message) => {
  if (!ok) throw Error(message);
};
const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
const integer = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const safeId = (k) =>
  typeof k === "string" &&
  /^[a-z0-9][a-z0-9_]{0,39}$/.test(k) &&
  !Object.hasOwn(Object.prototype, k);
const title = (v, size = 64) =>
  typeof v === "string" &&
  v.trim() === v &&
  v.length > 0 &&
  v.length <= size &&
  !/[<>\u0000-\u001f]/.test(v);
export function cleanEntry(v, c) {
  const { i, ii = [], iii = [] } = v?.answers || {};
  check(title(v?.code, 40), "Tên mã đề phải có từ 1 đến 40 ký tự.");
  check(
    Array.isArray(i) && i.length === c.nI && i.every((x) => ["A", "B", "C", "D"].includes(x)),
    "Điền đủ phần I.",
  );
  check(
    Array.isArray(ii) && ii.length === 4 * c.nII && ii.every((x) => ["Đ", "S"].includes(x)),
    "Điền đủ phần II.",
  );
  check(
    Array.isArray(iii) && iii.length === c.nIII && iii.every(validShortKey),
    "Điền đủ phần III, không nhập số trùng.",
  );
  return { code: v.code, answers: { i: [...i], ii: [...ii], iii: iii.map(canonicalShort) } };
}
export function catalog(raw) {
  check(
    raw?.version === 23 &&
      integer(raw.revision, 1, 2147483647) &&
      obj(raw.subjects) &&
      obj(raw.courses),
    "Danh mục không hợp lệ.",
  );
  const names = {},
    courses = {},
    seen = new Set();
  check(
    Object.keys(raw.subjects).length <= 100 && Object.keys(raw.courses).length <= 500,
    "Danh mục vượt giới hạn.",
  );
  for (const [id, name] of Object.entries(raw.subjects)) {
    check(
      safeId(id) &&
        title(name) &&
        !Object.values(names).some(
          (n) => n.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"),
        ),
      "Tên môn không hợp lệ hoặc bị trùng.",
    );
    names[id] = name;
  }
  for (const [id, c] of Object.entries(raw.courses)) {
    check(
      safeId(id) &&
        obj(c) &&
        safeId(c.subjectId) &&
        Object.hasOwn(names, c.subjectId) &&
        typeof c.grade === "string" &&
        /^(?:[1-9]|1[012])$/.test(c.grade) &&
        typeof c.enabled === "boolean",
      "Môn hoặc khối không hợp lệ.",
    );
    const { subjectId, grade, enabled, nI, nII, nIII, choicePoints, shortPoints, levels } = c;
    const pair = subjectId + ":" + grade;
    check(!seen.has(pair), "Môn đã có khối này.");
    seen.add(pair);
    check(
      integer(nI, 1, grade === "12" ? 40 : 12) &&
        integer(nII, 0, grade === "12" ? 8 : 4) &&
        integer(nIII, 0, grade === "12" ? 6 : 4),
      "Số câu vượt mẫu phiếu hiện có.",
    );
    check(
      integer(choicePoints, 1, 10000) &&
        integer(shortPoints, nIII ? 1 : 0, 10000) &&
        Array.isArray(levels) &&
        levels.length === 5 &&
        levels[0] === 0 &&
        levels.every((p, i) => integer(p, 0, 10000) && (!i || p >= levels[i - 1])) &&
        (!nII || levels[4] > 0),
      "Kiểm tra lại thang điểm và các mức đúng sai.",
    );
    const codes = {};
    for (const [s, code] of Object.entries(c.codes || {})) {
      check(
        /^s[012]$/.test(s) && title(code, 40) && !Object.values(codes).includes(code),
        "Mã đề sai hoặc bị trùng.",
      );
      codes[s] = code;
    }
    courses[id] = {
      subjectId,
      grade,
      enabled,
      nI,
      nII,
      nIII,
      choicePoints,
      shortPoints,
      levels: [...levels],
      codes,
    };
  }
  check(
    Object.values(courses).some((c) => c.enabled),
    "Cần ít nhất một môn và khối đang sử dụng.",
  );
  return { version: 23, revision: raw.revision, subjects: names, courses };
}
export function makeProfiles(data) {
  return Object.fromEntries(
    Object.entries(data.courses).map(([id, c]) => [
      id,
      {
        ...c,
        subject: data.subjects[c.subjectId],
        label: data.subjects[c.subjectId] + " " + c.grade,
      },
    ]),
  );
}
export function workspace(raw) {
  const data = catalog(raw),
    keys = {};
  for (const c of Object.values(data.courses)) c.codes = {};
  for (const [id, variants] of Object.entries(raw.keys || {})) {
    check(Object.hasOwn(data.courses, id) && obj(variants), "Môn chứa mã đề không tồn tại.");
    const course = data.courses[id];
    for (const [s, v] of Object.entries(variants)) {
      check(/^s[012]$/.test(s), "Vị trí mã đề không hợp lệ.");
      const entry = cleanEntry(v, course);
      check(
        !Object.values(course.codes).includes(entry.code),
        "Trùng mã đề trong cùng môn và khối.",
      );
      course.codes[s] = entry.code;
      (keys[id] ??= {})[s] = entry;
    }
  }
  return { ...data, keys };
}
export function publication(raw) {
  const draft = workspace(raw);
  const courses = Object.fromEntries(Object.entries(draft.courses).filter(([, c]) => c.enabled));
  const used = new Set(Object.values(courses).map((c) => c.subjectId));
  const directory = {
    version: 23,
    revision: draft.revision,
    courses,
    subjects: Object.fromEntries(Object.entries(draft.subjects).filter(([id]) => used.has(id))),
  };
  const grading = {};
  for (const [id, c] of Object.entries(courses)) {
    for (const s of Object.keys(c.codes)) {
      (grading[id] ??= {})[s] = { revision: draft.revision, ...draft.keys[id][s] };
    }
  }
  return { draft, directory, grading };
}
export function migrateLegacy(bank) {
  const keys = {};
  for (const id of Object.keys(EXAMS))
    for (const s of slots) {
      if (bank[id + "-" + s]) (keys[id] ??= {})["s" + s] = bank[id + "-" + s];
    }
  return workspace({ version: 23, revision: 1, subjects, courses: EXAMS, keys });
}
