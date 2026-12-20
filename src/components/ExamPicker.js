import { $, id } from "../utils/dom.js";
import { state } from "../state/store.js";
import { grades, profile } from "../data/exams.js";
import { safeJSON, selectionStore } from "../utils/storage.js";
import { form, read } from "./AnswerForm.js";
import { cancelJob } from "../services/omr-client.js";

export function createExamPicker(app) {
  let activeSelection = "";
  function renderCodeTiles(selectId, tilesId) {
    let select = $(selectId),
      wrap = $(tilesId);
    wrap.replaceChildren(
      ...Array.from(select.options, (o) => {
        let btn = document.createElement("button");
        btn.type = "button";
        btn.className = "code-tile";
        btn.textContent = o.text.includes("chưa lưu") ? "Mã " + (Number(o.value) + 1) : o.text;
        btn.title = o.text;
        btn.setAttribute("aria-label", o.text);
        btn.setAttribute("aria-pressed", String(select.value === o.value));
        if (o.text.includes("chưa lưu")) btn.classList.add("empty");
        btn.onclick = () => {
          if (select.value !== o.value) {
            select.value = o.value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }
        };
        return btn;
      }),
    );
  }
  function populateSlots(preferred) {
    let slot = $("slot"),
      old = preferred ?? slot.value ?? "0";
    slot.replaceChildren(
      ...[0, 1, 2].map((n) => {
        let b = state.bank[$("grade").value + "-" + n];
        return new Option(b ? b.code : `Mã ${n + 1} – chưa lưu`, String(n));
      }),
    );
    slot.value = ["0", "1", "2"].includes(old) ? old : "0";
    renderCodeTiles("slot", "slotTiles");
  }
  function updateSelection(invalidate = false) {
    let b = state.bank[id()],
      newId = id(),
      cfg = profile($("grade").value);
    state.exam = $("grade").value;
    state.cloudFresh = state.freshness[cfg.branch];
    $("examSpec").textContent =
      `I: 12 câu / 3đ · II: ${cfg.nII} câu / ${cfg.nII}đ` +
      (cfg.nIII
        ? ` · III: ${cfg.nIII} câu / ${(cfg.nIII * cfg.shortPoints) / 100}đ`
        : " · Không có III");
    $("selectedStatus").textContent = b
      ? state.cloudFresh
        ? "Đã có đáp án chuẩn"
        : "Đáp án đã tải · chưa đồng bộ"
      : "Chưa có đáp án chuẩn.";
    $("selectedStatus").className = b && state.cloudFresh ? "ok" : "warn";
    try {
      localStorage.setItem(
        selectionStore,
        JSON.stringify({ grade: $("grade").value, slot: $("slot").value }),
      );
    } catch {}
    if (invalidate || activeSelection !== newId) {
      state.last = null;
      $("record").disabled = true;
      if (state.recognized) {
        $("report").textContent = "Mã đề hoặc đáp án đã thay đổi. Hãy kiểm tra rồi chấm lại.";
        app.results.renderGrade(read("a"), state.reviewPending);
      } else $("report").textContent = "Chưa có bài được chấm.";
    }
    renderCodeTiles("slot", "slotTiles");
    activeSelection = newId;
  }

  function mount() {
    const oldSel = safeJSON(selectionStore, {});
    if (grades.includes(oldSel.grade)) $("grade").value = oldSel.grade;
    populateSlots(oldSel.slot);
    form("answers", "a");
    updateSelection();
    $("grade").onchange = () => {
      state.scanGeneration++;
      cancelJob();
      app.results.resetCurrent({ dropImage: true });
      populateSlots("0");
      updateSelection(true);
      app.keys.refreshCloud();
    };
    $("slot").onchange = () => updateSelection(true);
  }

  return { mount, populateSlots, updateSelection, renderCodeTiles };
}
