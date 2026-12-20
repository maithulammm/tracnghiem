const store = "lsdl-omr-bank-v1",
  hist = "lsdl-omr-results-v1",
  selectionStore = "lsdl-omr-selection-v1";
function safeJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
const copy = (x) => JSON.parse(JSON.stringify(x));
const canonical = (x) =>
  JSON.stringify(x, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );

function saveLocal(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    alert("Không thể lưu dữ liệu trên trình duyệt. Hãy kiểm tra bộ nhớ hoặc xuất file sao lưu.");
    return false;
  }
}

function appendRecord(records, last) {
  return [...records, copy(last)];
}
export { safeJSON, hist, canonical, copy, selectionStore, store, appendRecord, saveLocal };
