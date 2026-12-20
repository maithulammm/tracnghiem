import { DB } from "./firebase.js";
import { LEARN_SNAPSHOT21 } from "../data/learn-snapshot.js";

// V14: verified examples only. Labels describe visible marks, not correctness.
// No online weight updates, no upload without a separate, explicit action.
const LEARN_URL = DB.replace("/omr_lsdl_hki_v8.json", "/omr_training_v14");
const LEARN_DB = "lsdl-omr-learning-v14",
  LEARN_SCHEMA = "omr-bubbles-v14.1";
function semanticSample(p) {
  return [
    p.schema,
    p.section,
    p.patchSize,
    p.encoding,
    p.cells.map((c) => [c.symbol, c.patch, c.features, c.normalized, c.marked]),
  ];
}
async function alreadyInSnapshot(id, payload) {
  if (!Object.prototype.hasOwnProperty.call(LEARN_SNAPSHOT21, id) || !crypto.subtle) return false;
  try {
    let data = new TextEncoder().encode(JSON.stringify(semanticSample(JSON.parse(payload))));
    let digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("");
    return digest === LEARN_SNAPSHOT21[id];
  } catch {
    return false;
  }
}
let learnDBPromise = null;

function learnDB() {
  if (learnDBPromise) return learnDBPromise;
  let blocked = false;
  const pending = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(Error("Trình duyệt không hỗ trợ IndexedDB."));
    const request = indexedDB.open(LEARN_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("samples"))
        request.result.createObjectStore("samples", { keyPath: "id" });
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      const invalidate = () => {
        if (learnDBPromise === pending) learnDBPromise = null;
      };
      db.onclose = invalidate;
      db.onversionchange = () => {
        invalidate();
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error || Error("Không mở được kho mẫu."));
    request.onblocked = () => {
      blocked = true;
      reject(Error("Đóng tab OMR khác rồi thử lại."));
    };
  });
  learnDBPromise = pending;
  pending.catch(() => {
    if (learnDBPromise === pending) learnDBPromise = null;
  });
  return pending;
}
// A connection can have closed before the browser dispatches its close event.
// Retry opening a transaction only; never replay writes after a transaction starts.
async function samplesTransaction(mode) {
  const pending = learnDB();
  const db = await pending;
  try {
    return db.transaction("samples", mode);
  } catch (e) {
    if (e.name !== "InvalidStateError") throw e;
    if (learnDBPromise === pending) learnDBPromise = null;
    return (await learnDB()).transaction("samples", mode);
  }
}

async function learnAll() {
  const t = await samplesTransaction("readonly");
  return new Promise((resolve, reject) => {
    let r = t.objectStore("samples").getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    t.onabort = () => reject(t.error);
  });
}

function groupRows(rows) {
  const batches = new Map();
  for (const row of rows) {
    if (!batches.has(row.id)) batches.set(row.id, []);
    batches.get(row.id).push(row);
  }
  return batches;
}
async function learnPutMany(rows) {
  const batches = groupRows(rows);
  const t = await samplesTransaction("readwrite");
  return new Promise((resolve, reject) => {
    const store = t.objectStore("samples");
    let added = 0,
      duplicate = 0,
      conflict = 0;
    const marks = (row) => row.payload.cells.map((c) => c.marked).join(",");
    for (const [id, group] of batches) {
      const get = store.get(id);
      get.onsuccess = () => {
        const reference = get.result || group[0];
        let start = 0;
        if (!get.result) {
          store.add(reference);
          added++;
          start = 1;
        }
        for (const row of group.slice(start)) {
          if (marks(reference) === marks(row)) duplicate++;
          else conflict++;
        }
      };
    }
    t.oncomplete = () => resolve({ added, duplicate, conflict });
    t.onabort = () => reject(t.error || Error("Không lưu được mẫu."));
  });
}

async function learnMarkSent(id) {
  const t = await samplesTransaction("readwrite");
  return new Promise((resolve, reject) => {
    let s = t.objectStore("samples"),
      r = s.get(id);
    r.onsuccess = () => {
      if (r.result) s.put({ ...r.result, sent: true });
    };
    t.oncomplete = resolve;
    t.onerror = t.onabort = () => reject(t.error);
  });
}
async function learnClear() {
  const t = await samplesTransaction("readwrite");
  return new Promise((resolve, reject) => {
    t.objectStore("samples").clear();
    t.oncomplete = resolve;
    t.onerror = t.onabort = () => reject(t.error);
  });
}
// Independent, resumable queue. Never overwrite another verified sample.
async function sendLearnQueue(rows, send, mark, progress = () => {}) {
  let sent = 0,
    matched = 0,
    errors = [],
    stopped = false;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    progress(i + 1, rows.length, sent + matched, errors.length);
    let phase = "local";
    try {
      if (typeof r.id !== "string" || !/^[a-f0-9]{64}$/.test(r.id))
        throw Error("Mã mẫu không đúng định dạng");
      const payload = JSON.stringify(r.payload);
      if (typeof payload !== "string" || payload.length < 100 || payload.length > 24000)
        throw Error("Kích thước mẫu không hợp lệ");
      phase = "send";
      const outcome = await send(r.id, payload);
      phase = "mark";
      await mark(r.id);
      if (outcome === "snapshot") matched++;
      else sent++;
    } catch (e) {
      const status = Number(e?.status) || 0;
      errors.push({
        id: String(r.id || "?").slice(0, 12),
        status,
        phase,
        message: String(e?.message || e),
      });
      // A rules rejection is record-specific: try the remaining records.
      // Stop on network/server failure or local persistence failure; retry later.
      if (phase === "mark" || (phase === "send" && ![400, 401, 403, 409, 412].includes(status))) {
        stopped = true;
        break;
      }
    }
  }
  return {
    sent,
    matched,
    errors,
    stopped,
    total: rows.length,
    remaining: rows.length - sent - matched,
  };
}
function explainLearnQueue(result) {
  const { sent, matched, errors, remaining, total, stopped } = result;
  let summary =
    "Đã gửi mới " +
    sent +
    " nhóm" +
    (matched
      ? " · " + matched + " nhóm khớp bản xuất Firebase 19/12/2026, đã đánh dấu có sẵn"
      : "");
  if (!remaining) return { kind: "ok", message: summary + ". Không còn nhóm chờ gửi." };
  const denied = errors.filter((e) => e.status === 401 || e.status === 403).length;
  const local = errors.filter((e) => e.phase === "local").length;
  const details = [
    ...new Set(
      errors.slice(0, 5).map((e) => (e.status ? "HTTP " + e.status + " · " : "") + e.message),
    ),
  ].join(" | ");
  let message = summary + "; " + remaining + " nhóm còn giữ trên máy.";
  if (denied)
    message +=
      " Firebase từ chối " +
      denied +
      " nhóm. Kiểm tra Rules omr_training_v14; mã đã tồn tại nhưng nội dung khác cũng có thể bị từ chối.";
  if (local) message += " " + local + " nhóm có mã hoặc kích thước không hợp lệ.";
  if (stopped) message += " Đã tạm dừng vì lỗi kết nối, máy chủ hoặc lưu trên máy. Có thể gửi lại.";
  if (details) message += " Chi tiết: " + details;
  return { kind: "warn", message };
}
async function groupId(g) {
  if (!crypto.subtle) throw Error("Cần HTTPS hoặc localhost để tạo mã mẫu an toàn.");
  let bytes = new TextEncoder().encode(
    JSON.stringify([g.section, g.cells.map((c) => [c.symbol, c.patch])]),
  );
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}

export {
  learnDB,
  learnAll,
  LEARN_SCHEMA,
  learnClear,
  sendLearnQueue,
  alreadyInSnapshot,
  LEARN_URL,
  learnMarkSent,
  explainLearnQueue,
  groupId,
  learnPutMany,
};
