import { $, id } from "../utils/dom.js";
import { state } from "../state/store.js";
import { profiles, profile, scale, slots } from "../data/exams.js";
import { safeJSON, selectionStore } from "../utils/storage.js";
import { form, read } from "./AnswerForm.js";
import { cancelJob } from "../services/omr-client.js";

export function selectors(
  subject,
  grade,
  preferred,
  all = false,
  filter = null,
  source = profiles(),
) {
  const rows = Object.entries(source).filter(([, c]) => all || c.enabled);
  const names = new Map(rows.map(([, c]) => [c.subjectId, c.subject]));
  const sub = filter ?? rows.find(([key]) => key === preferred)?.[1].subjectId;
  $(subject).replaceChildren(...Array.from(names, ([id, name]) => new Option(name, id)));
  if (names.has(sub)) $(subject).value = sub;
  const items = rows
    .filter(([, c]) => c.subjectId === $(subject).value)
    .sort((a, b) => a[1].grade - b[1].grade);
  $(grade).replaceChildren(
    ...items.map(([id, c]) => new Option(c.grade + (c.enabled ? "" : " · Ẩn"), id)),
  );
  if (items.some(([id]) => id === preferred)) $(grade).value = preferred;
}
export function createExamPicker(app) {
  let active = "";
  const old = safeJSON(selectionStore, {});
  function renderCodeTiles(selectId, tilesId) {
    const select = $(selectId);
    $(tilesId).replaceChildren(
      ...Array.from(select.options, (o) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "code-tile";
        b.textContent = o.dataset.empty ? "Mã " + (Number(o.value) + 1) : o.text;
        b.title = o.text;
        b.setAttribute("aria-label", o.text);
        b.setAttribute("aria-pressed", String(select.value === o.value));
        if (o.dataset.empty) b.classList.add("empty");
        b.onclick = () => {
          if (select.value !== o.value) {
            select.value = o.value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }
        };
        return b;
      }),
    );
  }
  function populateSlots(wanted) {
    const sel = $("slot"),
      cfg = profile($("grade").value);
    const chosen = wanted ?? sel.value;
    sel.replaceChildren(
      ...slots.map((s) => {
        const code = cfg.codes?.["s" + s];
        const o = new Option(code || "Mã " + (Number(s) + 1) + " – chưa lưu", s);
        if (!code) o.dataset.empty = "1";
        return o;
      }),
    );
    sel.value = slots.includes(chosen) ? chosen : "0";
    renderCodeTiles("slot", "slotTiles");
  }
  function updateSelection(invalidate = false) {
    state.exam = $("grade").value;
    const current = id(),
      cfg = profile(state.exam),
      b = state.bank[current];
    state.cloudFresh = state.synced === current;
    $("examSpec").textContent = [
      !state.exercise && cfg.grade === "12" ? "Phiếu trả lời trắc nghiệm TN THPT" : "",
      cfg.nI ? "I · " + cfg.nI : "",
      cfg.nII ? "II · " + cfg.nII : "",
      cfg.nIII ? "III · " + cfg.nIII : "",
      "Tổng " + scale(state.exam) + " điểm",
    ]
      .filter(Boolean)
      .join("   /   ");
    $("selectedStatus").textContent = !state.cloudFresh
      ? "Chờ đồng bộ"
      : b
        ? "Đã có đáp án"
        : "Mã đề chưa có đáp án";
    $("selectedStatus").className = b && state.cloudFresh ? "ok" : "warn";
    try {
      if (!state.exercise)
        localStorage.setItem(
          selectionStore,
          JSON.stringify({ grade: state.exam, slot: $("slot").value }),
        );
    } catch {}
    if (invalidate || current !== active) {
      state.last = null;
      $("record").disabled = true;
      if (state.recognized) app.results.renderGrade(read("a"), state.reviewPending);
      else $("report").textContent = "";
    }
    renderCodeTiles("slot", "slotTiles");
    active = current;
  }
  function selectCourse() {
    state.scanGeneration++;
    cancelJob();
    app.results.resetCurrent({ dropImage: true });
    populateSlots("0");
    updateSelection(true);
    app.keys.refreshCloud();
  }
  function mount() {
    selectors("subject", "grade", old.grade);
    populateSlots(old.slot);
    form("answers", "a");
    updateSelection();
    $("subject").onchange = () => {
      selectors("subject", "grade", null, false, $("subject").value);
      selectCourse();
    };
    $("grade").onchange = selectCourse;
    $("slot").onchange = () => {
      updateSelection(true);
      app.keys.refreshCloud();
    };
  }
  return { mount, populateSlots, updateSelection, renderCodeTiles, old };
}
