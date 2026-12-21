import { EXAMS, slots } from "../data/exams.js";
import { legacyShort, valid, validEntry } from "../utils/validation.js";
import { canonical } from "../utils/storage.js";

function normalizeCloud(raw, branch = null) {
  if (raw === null) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("Cấu trúc Firebase không hợp lệ.");
  let out = {};
  for (let [g, v] of Object.entries(raw)) {
    let key = g.slice(1),
      cfg = EXAMS[key];
    if (!g.startsWith("g") || !cfg || (branch && cfg.branch !== branch) || !v?.shared || !v?.codes)
      throw Error("Dữ liệu Firebase không hợp lệ tại " + g);
    if (!Array.isArray(v.shared.iii ?? [])) throw Error("Đáp án Phần III không hợp lệ tại " + g);
    let sh = { ii: v.shared.ii, iii: (v.shared.iii ?? []).map(legacyShort) };
    if (!valid({ i: Array(12).fill("A"), ...sh }, key))
      throw Error("Đáp án chung không hợp lệ tại " + g);

    let codes = {};
    for (let [s, b] of Object.entries(v.codes)) {
      if (
        !/^s[012]$/.test(s) ||
        !b ||
        !validEntry({ code: b.code, answers: { i: b.i, ...sh } }, key)
      )
        throw Error("Mã đề không hợp lệ tại " + g);
      if (Object.values(codes).some((x) => x.code === b.code)) throw Error("Trùng mã đề tại " + g);
      codes[s] = { code: b.code, i: b.i };
    }
    out[g] = { shared: sh, codes };
  }
  return out;
}
function flatten(data) {
  let out = {};
  for (let [g, v] of Object.entries(data))
    for (let [s, b] of Object.entries(v.codes))
      out[g.slice(1) + "-" + s.slice(1)] = {
        code: b.code,
        answers: { i: b.i, ...v.shared },
      };
  return out;
}
function fromLegacy(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw Error("Tệp không đúng cấu trúc.");
  let out = {};
  for (let [k, v] of Object.entries(b)) {
    let [g, s] = k.split("-");
    if (!EXAMS[g] || !slots.includes(s) || !Array.isArray(v?.answers?.iii))
      throw Error("Mã đề không hợp lệ: " + k);
    const answers = { ...v.answers, iii: v.answers.iii.map(legacyShort) };
    if (!validEntry({ ...v, answers }, g)) throw Error("Mã đề không hợp lệ: " + k);
    let sh = { ii: answers.ii, iii: answers.iii },
      node = out["g" + g];
    if (node && canonical(node.shared) !== canonical(sh))
      throw Error("Đáp án II/III khác nhau: " + g);
    if (!node) node = out["g" + g] = { shared: sh, codes: {} };
    node.codes["s" + s] = { code: v.code, i: v.answers.i };
  }
  return normalizeCloud(out);
}

const root =
  "https://gvcn-2627-default-rtdb.asia-southeast1.firebasedatabase.app/omr_v23/workspace";
async function get(path) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(root + "/" + path + ".json", {
      method: "GET",
      signal: ctl.signal,
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw Error("Không tải được dữ liệu chấm.");
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
export const directory = () => get("directory");
export function marking(id, slot) {
  if (!/^[a-z0-9_]{1,40}$/.test(id) || !slots.includes(slot)) throw Error("Mã không hợp lệ");
  return get("grading/" + id + "/s" + slot);
}
export { normalizeCloud, flatten, fromLegacy };
