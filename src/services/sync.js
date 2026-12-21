import { state } from "../state/store.js";
import { $, id } from "../utils/dom.js";
import { catalog, cleanEntry, makeProfiles } from "./catalog.js";
import { directory, marking } from "./firebase.js";
import { profile, setProfiles } from "../data/exams.js";
import { selectors } from "../components/ExamPicker.js";
import { cancelJob } from "./omr-client.js";
import { form, read } from "../components/AnswerForm.js";
import { canonical } from "../utils/storage.js";
export function createSync(app) {
  let task = 0,
    first = true;
  function badge(text, kind, label = text) {
    const el = $("cloudBadge");
    el.textContent = text;
    el.className = "small " + kind;
    el.title = label;
    el.setAttribute("aria-label", label);
  }
  function showCatalog(data) {
    const was = profile(state.exam),
      previous = state.exam,
      slot = $("slot").value;
    const preferred =
      first && app.exam.old.grade && previous === state.startExam ? app.exam.old.grade : previous;
    first = false;
    setProfiles(makeProfiles(data));
    selectors("subject", "grade", preferred);
    const next = $("grade").value,
      cfg = profile(next);
    const reset = next !== previous || ["nI", "nII", "nIII"].some((k) => cfg[k] !== was[k]);
    if (reset) {
      if (app.camera.cameraPanelOpen()) app.camera.closeCameraPanel();
      state.scanGeneration++;
      cancelJob();
      app.results.resetCurrent({ dropImage: true });
      form("answers", "a");
    }
    app.exam.populateSlots(next === previous || preferred === next ? slot : "0");
  }
  function pause() {
    ++task;
    state.syncBusy = false;
    $("refreshCloud").disabled = false;
    badge("Phiếu cá nhân", "ok");
  }
  async function refreshCloud() {
    if (state.exercise) return;
    const sequence = ++task;
    const before = canonical([state.bank[id()], profile(state.exam)]),
      fresh = state.cloudFresh;
    const current = id();
    state.syncBusy = true;
    $("refreshCloud").disabled = true;
    badge("Đang đồng bộ…", "muted");
    try {
      const data = catalog(await directory());
      if (sequence !== task || current !== id()) return;
      const preferred =
        first && app.exam.old.grade && state.exam === state.startExam
          ? app.exam.old.grade
          : state.exam;
      const course = data.courses[preferred]?.enabled
        ? preferred
        : Object.keys(data.courses).find((k) => data.courses[k].enabled);
      const cfg = data.courses[course],
        slot = course === state.exam || course === preferred ? $("slot").value : "0";
      const code = cfg.codes["s" + slot];
      const v = code ? await marking(course, slot) : null;
      if (sequence !== task || current !== id()) return;
      if (code && (v?.code !== code || v.revision !== data.revision))
        throw Error("Dữ liệu đã thay đổi. Hãy đồng bộ lại.");
      const entry = code ? cleanEntry(v, cfg) : null;
      showCatalog(data);
      if (id() !== course + "-" + slot) {
        return refreshCloud();
      }
      state.bank = entry ? { [id()]: entry } : {};
      state.synced = id();
      state.cloudFresh = true;
      badge("", "ok", "Đã đồng bộ");
      app.exam.updateSelection();
      if (
        (state.recognized || $("report").textContent) &&
        (!fresh || before !== canonical([entry || undefined, profile(state.exam)]))
      )
        app.results.renderGrade(read("a"), state.reviewPending);
    } catch (e) {
      if (sequence !== task) return;
      state.synced = null;
      state.cloudFresh = false;
      state.last = null;
      $("record").disabled = true;
      if (state.recognized || $("report").textContent) app.results.renderGrade(read("a"), true);
      app.exam.updateSelection();
      badge("Chưa đồng bộ · Thử lại", "warn");
    } finally {
      if (sequence === task) {
        state.syncBusy = false;
        $("refreshCloud").disabled = false;
        if (app.camera.cameraPanelOpen()) {
          app.camera.syncLiveSelectors();
          app.camera.refreshStill();
        }
      }
    }
  }
  return {
    pause,
    refreshCloud,
    mount() {
      state.startExam = state.exam;
      $("refreshCloud").onclick = refreshCloud;
    },
  };
}
