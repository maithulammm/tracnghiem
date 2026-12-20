import { canonical, safeJSON, store } from "../utils/storage.js";
import { state } from "../state/store.js";
import { $, download, fmt, id, kid, setStatus } from "../utils/dom.js";
import { form, read } from "./AnswerForm.js";
import { EXAMS, blank, profile } from "../data/exams.js";
import { branchData, db, flatten, fromLegacy, normalizeCloud } from "../services/firebase.js";
import { valid, validEntry, validShortKey } from "../utils/validation.js";

export function createBankDialog(app) {
  const rawBank = safeJSON(store, {}),
    cloudFor = { thcs: {}, thpt: {} };
  let bankBase = "";
  function loadBank() {
    let b = state.bank[kid()],
      g = state.cloud["g" + $("bankGrade").value];
    bankBase = canonical(g || null);
    $("code").value = b?.code || "";
    form("key", "k", {
      i: b?.answers.i || blank($("bankGrade").value).i,
      ii: g?.shared.ii || blank($("bankGrade").value).ii,
      iii: g?.shared.iii || blank($("bankGrade").value).iii,
    });
    let h = $("key").querySelectorAll("h3");
    let cfg = profile($("bankGrade").value);
    h[0].textContent = "PHẦN I · 12 câu · 3đ · Riêng mã đề";
    h[1].textContent = `PHẦN II · ${cfg.nII} câu · ${cfg.nII}đ · Dùng chung`;
    if (h[2])
      h[2].textContent = `PHẦN III · ${cfg.nIII} câu · ${fmt(cfg.shortPoints / 100)}đ/câu · Dùng chung`;
    let ready = state.freshness[profile($("bankGrade").value).branch];
    setStatus(
      $("status"),
      ready ? (b ? "Đã có đáp án." : "Nhập mã đề mới.") : "Chưa kết nối Firebase cho môn–khối này.",
      ready ? "ok" : "warn",
    );
    refreshButtons();
  }
  function syncLabel(text, kind = "") {
    $("cloudBadge").textContent = text;
    $("cloudBadge").className = "small " + (kind || "muted");
  }
  function refreshButtons() {
    $("refreshCloud").disabled = state.syncBusy;
    for (let el of ["save", "saveBottom", "import", "migrateLocal"])
      $(el).disabled = state.syncBusy || !state.freshness[profile($("bankGrade").value).branch];
    for (let el of ["bankGrade", "bankSlot", "closeBank", "openBank"])
      $(el).disabled = state.syncBusy;
    $("key").inert = state.syncBusy;
    $("code").disabled = state.syncBusy;
    $("export").disabled = state.syncBusy;
  }
  function syncCurrentLabel() {
    const ready = state.freshness[profile($("grade").value).branch];
    syncLabel(ready ? "Đã đồng bộ" : "Chưa đồng bộ môn đang chọn", ready ? "ok" : "warn");
  }
  function setBusy(v) {
    state.syncBusy = v;
    refreshButtons();
  }
  function applyCloud(data, branch = profile($("grade").value).branch) {
    let before = canonical(state.bank[id()] || null),
      chosen = $("slot").value,
      wasFresh = state.cloudFresh;
    cloudFor[branch] = normalizeCloud(data, branch);
    state.cloud = { ...cloudFor.thcs, ...cloudFor.thpt };
    state.bank = flatten(state.cloud);
    state.freshness[branch] = true;
    state.cloudFresh = state.freshness[profile($("grade").value).branch];
    app.exam.populateSlots(chosen);
    let changed = before !== canonical(state.bank[id()] || null);
    if (changed) {
      state.last = null;
      $("record").disabled = true;
    }
    app.exam.updateSelection(false);
    if (state.recognized && (changed || (!wasFresh && state.cloudFresh))) {
      app.results.renderGrade(read("a"), state.reviewPending);
      if (!state.reviewPending)
        setStatus(
          $("guide"),
          state.cloudFresh && validEntry(state.bank[id()], $("grade").value)
            ? "Đã chấm lại theo đáp án đã đồng bộ."
            : "Chọn mã đề có đáp án chuẩn.",
          state.cloudFresh && validEntry(state.bank[id()], $("grade").value) ? "ok" : "warn",
        );
    }
    if (app.camera.cameraPanelOpen()) {
      app.camera.syncLiveSelectors();
      app.camera.refreshStill();
    }
  }
  let pendingRefresh = null;
  async function refreshCloud(g = $("grade").value) {
    let branch = profile(g).branch;
    if (state.syncBusy) {
      pendingRefresh = g;
      return;
    }
    setBusy(true);
    syncLabel("Đang đồng bộ…");
    try {
      let r = await db("GET", undefined, undefined, branch);
      applyCloud(r.data, branch);
      syncCurrentLabel();
    } catch (err) {
      state.freshness[branch] = false;
      state.cloudFresh = state.freshness[profile($("grade").value).branch];
      if (!state.cloudFresh) {
        state.last = null;
        $("record").disabled = true;
        if (state.recognized) app.results.renderGrade(read("a"), true);
        app.camera.refreshStill();
      }
      app.exam.updateSelection(false);
      if (branch !== profile($("grade").value).branch) syncCurrentLabel();
      else
        syncLabel(
          err.status === 401 || err.status === 403
            ? "Firebase từ chối · Kiểm tra Rules " + branch.toUpperCase()
            : "Chưa đồng bộ · " + err.message,
          "warn",
        );
    } finally {
      setBusy(false);
      if (pendingRefresh !== null) {
        let p = pendingRefresh;
        pendingRefresh = null;
        refreshCloud(p);
      }
    }
  }
  async function saveBank() {
    let key = $("bankGrade").value,
      branch = profile(key).branch;
    if (!state.freshness[branch] || state.syncBusy) return;
    let a = read("k"),
      code = $("code").value.trim(),
      g = "g" + key,
      s = "s" + $("bankSlot").value;
    if (a.iii.some((x) => !validShortKey(x)))
      return setStatus(
        $("status"),
        "Phần III: mỗi câu cần ít nhất một đáp án số hợp lệ; xóa ô thêm bị trống hoặc trùng.",
        "warn",
      );
    if (!code || code.length > 40 || !valid(a, key))
      return setStatus($("status"), "Nhập mã đề và đủ đáp án các phần đang hiển thị.", "warn");
    let sh = { ii: a.ii, iii: a.iii };
    setBusy(true);
    try {
      let r = await db("GET", undefined, undefined, branch),
        fresh = normalizeCloud(r.data, branch),
        node = fresh[g];
      if (canonical(node || null) !== bankBase)
        throw Error(
          "Khối này đã được thay đổi bởi giáo viên khác. Sao chép phần đang nhập nếu cần, đóng và mở lại ngân hàng để tải bản mới.",
        );
      if (Object.entries(node?.codes || {}).some(([k, b]) => k !== s && b.code === code))
        throw Error("Mã đề đã tồn tại trong khối.");
      if (
        node &&
        canonical(sh) !== canonical(node.shared) &&
        !confirm(
          "Thay đổi đáp án chung sẽ áp dụng cho TẤT CẢ mã đề " + profile(key).label + ". Tiếp tục?",
        )
      )
        return;
      let next = {
        ...fresh,
        [g]: {
          shared: sh,
          codes: { ...node?.codes, [s]: { code, i: a.i } },
        },
      };
      await db("PUT", next, r.etag, branch, r.data);
      applyCloud(next, branch);
      loadBank();
      setStatus($("status"), "Đã lưu Firebase. Đáp án chung áp dụng cho 3 mã đề.", "ok");
      syncCurrentLabel();
    } catch (err) {
      setStatus(
        $("status"),
        err.status === 412
          ? "Có thay đổi đồng thời. Mở lại ngân hàng và kiểm tra trước khi lưu."
          : err.status === 401 || err.status === 403
            ? "Firebase không cho phép lưu. Kiểm tra quyền ghi trong Rules."
            : "Chưa lưu: " + err.message,
        "warn",
      );
    } finally {
      setBusy(false);
    }
  }
  async function importCloud(raw) {
    let branch = profile($("bankGrade").value).branch;
    if (!state.freshness[branch] || state.syncBusy) return;
    let incoming;
    try {
      incoming = Object.keys(raw || {}).every((k) => k.startsWith("g") && EXAMS[k.slice(1)])
        ? normalizeCloud(raw)
        : fromLegacy(raw);
      if (Object.keys(incoming).some((k) => EXAMS[k.slice(1)].branch !== branch))
        throw Error("Chọn đúng nhóm THCS hoặc THPT; nhập tệp của từng nhóm riêng.");
      if (!Object.keys(incoming).length) throw Error("Không có đáp án để nhập.");
    } catch (e) {
      return setStatus($("status"), e.message, "warn");
    }
    if (!confirm("Nhập các mã đề chưa tồn tại vào Firebase? Không ghi đè dữ liệu đã có.")) return;
    setBusy(true);
    try {
      let r = await db("GET", undefined, undefined, branch),
        next = normalizeCloud(r.data, branch);
      for (let [g, v] of Object.entries(incoming)) {
        let old = next[g];
        if (!old) {
          next[g] = v;
          continue;
        }
        if (canonical(old.shared) !== canonical(v.shared))
          throw Error(
            "Đáp án chung khối " + g.slice(1) + " khác Firebase. Không nhập để tránh ghi đè.",
          );
        for (let [s, b] of Object.entries(v.codes)) {
          if (old.codes[s] && canonical(old.codes[s]) !== canonical(b))
            throw Error(
              "Vị trí mã đề " +
                g.slice(1) +
                " / " +
                (Number(s.slice(1)) + 1) +
                " đã có dữ liệu khác.",
            );
          if (Object.entries(old.codes).some(([k, c]) => k !== s && c.code === b.code))
            throw Error("Trùng mã đề " + b.code);
          old.codes[s] = b;
        }
      }
      await db("PUT", next, r.etag, branch, r.data);
      applyCloud(next, branch);
      loadBank();
      setStatus($("status"), "Đã nhập vào Firebase.", "ok");
      syncCurrentLabel();
    } catch (e) {
      setStatus($("status"), "Chưa nhập: " + e.message, "warn");
    } finally {
      setBusy(false);
    }
  }

  function mount() {
    $("bankGrade").onchange = async () => {
      await refreshCloud($("bankGrade").value);
      loadBank();
    };
    $("bankSlot").onchange = loadBank;

    $("openBank").onclick = async () => {
      const dialog = $("bankDialog");
      if (
        state.syncBusy ||
        dialog.open ||
        app.camera.cameraPanelOpen() ||
        document.querySelector("dialog[open]")
      )
        return;
      const grade = $("grade").value;
      $("bankGrade").value = grade;
      $("bankSlot").value = $("slot").value;
      loadBank();
      setStatus($("status"), "Đang tải đáp án…");
      dialog.showModal();
      await refreshCloud(grade);
      if (dialog.open && $("bankGrade").value === grade) loadBank();
    };
    $("bankDialog").addEventListener("cancel", (e) => {
      if (state.syncBusy) e.preventDefault();
    });
    $("closeBank").onclick = () => {
      if (!state.syncBusy) $("bankDialog").close();
    };

    $("refreshCloud").onclick = () => refreshCloud();
    refreshButtons();
    syncLabel("Đang kết nối Firebase…");

    $("save").onclick = $("saveBottom").onclick = saveBank;
    $("export").onclick = () =>
      download(
        "ngan_hang_" + profile($("bankGrade").value).branch + "_v18.json",
        JSON.stringify(branchData(state.cloud, profile($("bankGrade").value).branch), null, 2),
        "application/json",
      );
    $("migrateLocal").onclick = () => importCloud(rawBank);
    $("import").onchange = async (e) => {
      try {
        if (e.target.files[0]) await importCloud(JSON.parse(await e.target.files[0].text()));
      } catch (err) {
        setStatus($("status"), "Không đọc được JSON: " + err.message, "warn");
      } finally {
        e.target.value = "";
      }
    };
  }

  return { mount, refreshCloud };
}
