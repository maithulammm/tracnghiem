import { EXAMS, slots } from "../data/exams.js";
import { legacyShort, valid, validEntry } from "../utils/validation.js";
import { canonical, copy } from "../utils/storage.js";

const DB =
  "https://gvcn-2627-default-rtdb.asia-southeast1.firebasedatabase.app/omr_lsdl_hki_v8.json";
const DB_THPT = DB.replace("omr_lsdl_hki_v8", "omr_thpt_hki_v15");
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
function branchData(data, branch) {
  return Object.fromEntries(
    Object.entries(data).filter(([g]) => EXAMS[g.slice(1)]?.branch === branch),
  );
}
// PUT replaces a whole branch. Keep the original spelling of untouched short answers.
function wireData(data, previous) {
  let out = copy(data);
  for (const [key, v] of Object.entries(out)) {
    const old = previous?.[key]?.shared?.iii;
    if (!v.shared.iii.length) delete v.shared.iii;
    else if (old)
      v.shared.iii = v.shared.iii.map((value, i) =>
        old[i] != null && canonical(legacyShort(old[i])) === canonical(value) ? old[i] : value,
      );
  }
  return out;
}

async function request(url, opt = {}) {
  let controller = new AbortController(),
    t = setTimeout(() => controller.abort(), 12000);
  try {
    let r = await fetch(url, {
      ...opt,
      signal: controller.signal,
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    let d = await r.json().catch(() => null);
    if (!r.ok) {
      let e = Error(
        d?.error?.message || (typeof d?.error === "string" ? d.error : "HTTP " + r.status),
      );
      e.status = r.status;
      throw e;
    }
    return { data: d, etag: r.headers.get("ETag") };
  } catch (e) {
    if (e.name === "AbortError") throw Error("Hết thời gian kết nối. Thử lại.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}
async function db(method = "GET", data, etag, branch, previous) {
  let headers = {};
  if (method === "GET") headers["X-Firebase-ETag"] = "true";
  else {
    if (!etag) throw Error("Không lấy được phiên bản dữ liệu, dừng lưu để tránh ghi đè.");
    headers["If-Match"] = etag;
    headers["Content-Type"] = "application/json";
  }
  return request(branch === "thpt" ? DB_THPT : DB, {
    method,
    headers,
    ...(method === "PUT" ? { body: JSON.stringify(wireData(data, previous)) } : {}),
  });
}

export { DB, normalizeCloud, flatten, db, fromLegacy, branchData, request };
