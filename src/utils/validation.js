import { profile } from "../data/exams.js";

function num(x) {
  return typeof x === "string" && /^-?(?:\d+(?:[,.]\d+)?|[,.]\d+)$/.test(x)
    ? Number(x.replace(",", "."))
    : NaN;
}
// Preserve literal answers except for the decimal separator.
function normalizeShort(x) {
  return typeof x === "string" ? x.replaceAll(".", ",") : x;
}

const MAX_SHORT_OPTIONS = 10,
  MAX_SHORT_LENGTH = 12;
const shortOptions = (key) =>
  (Array.isArray(key) ? key : typeof key === "string" ? [key] : []).map(normalizeShort);

const validShort = (x) =>
  typeof x === "string" && x.length <= MAX_SHORT_LENGTH && Number.isFinite(num(x));
const validShortKey = (key) => {
  let a = shortOptions(key);
  return (
    a.length >= 1 &&
    a.length <= MAX_SHORT_OPTIONS &&
    a.every(validShort) &&
    new Set(a).size === a.length
  );
};
const packShort = (a) => (a.length === 1 ? a[0] : a);
function canonicalShort(key) {
  return packShort([...new Set(shortOptions(key))]);
}
function shortCorrect(student, key) {
  return validShort(student) && shortOptions(key).includes(normalizeShort(student));
}
function shortKeyLabel(key) {
  return shortOptions(key).join(" / ");
}
function legacyShort(key) {
  const raw = Array.isArray(key) ? key : [key];
  if (
    !raw.length ||
    raw.length > MAX_SHORT_OPTIONS ||
    !raw.every(validShort) ||
    new Set(raw).size !== raw.length
  )
    throw Error("Đáp án Phần III không hợp lệ.");
  return canonicalShort(key);
}
function valid(a, g = "6") {
  let p = profile(g);
  return (
    a &&
    Array.isArray(a.i) &&
    a.i.length === p.nI &&
    a.i.every((x) => ["A", "B", "C", "D"].includes(x)) &&
    Array.isArray(a.ii) &&
    a.ii.length === p.nII * 4 &&
    a.ii.every((x) => ["Đ", "S"].includes(x)) &&
    Array.isArray(a.iii) &&
    a.iii.length === p.nIII &&
    a.iii.every(validShortKey)
  );
}
function validEntry(v, g = "6") {
  return (
    v && typeof v.code === "string" && v.code.trim() && v.code.length <= 40 && valid(v.answers, g)
  );
}

export {
  legacyShort,
  valid,
  validEntry,
  canonicalShort,
  shortCorrect,
  shortKeyLabel,
  shortOptions,
  normalizeShort,
  validShort,
  MAX_SHORT_OPTIONS,
  MAX_SHORT_LENGTH,
  packShort,
  validShortKey,
  num,
};
