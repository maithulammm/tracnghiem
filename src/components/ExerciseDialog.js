import { $, fmt, setStatus, download } from "../utils/dom.js";
import { state } from "../state/store.js";
import { profiles, profile, setProfiles, emptyAnswers } from "../data/exams.js";
import {
  exercise,
  exerciseProfile,
  listExercises,
  storeExercise,
  maximum,
  maxChoice,
  storageKey,
} from "../services/exercises.js";
import { form, read } from "./AnswerForm.js";
import { selectors } from "./ExamPicker.js";
import { cancelJob } from "../services/omr-client.js";
import { blankPdf } from "../services/blank-pdf.js";
import { canCompact } from "../data/tn-layout.js";
import { blankPaper, printPaper } from "./ExercisePaper.js";
import { paperId } from "../data/exercise-layout.js";

const uuid = () => crypto.randomUUID().replaceAll("-", "");
const dialog = $("exerciseDialog");
const error = (msg) => ($("exError").textContent = msg);
function amount(id) {
  const v = $(id).value.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v))
    throw Error("Nhập điểm từ 0 đến 100, tối đa hai chữ số thập phân.");
  return Math.round(Number(v) * 100);
}
function rules() {
  const count = (id) => $(id).valueAsNumber;
  const nI = count("exI"),
    nII = count("exII"),
    nIII = count("exIII");
  return {
    nI,
    nII,
    nIII,
    choicePoints: nI ? amount("exChoice") : 0,
    shortPoints: nIII ? amount("exShort") : 0,
    levels: nII ? [0, ...[1, 2, 3, 4].map((i) => amount("exLevel" + i))] : [0, 10, 25, 50, 100],
  };
}
function preview() {
  const type = $("exType").value;
  const tn = type === "tn";
  $("tnOptions").hidden = !tn;
  $("exII").max = tn ? 8 : 4;
  $("exIII").max = tn ? 6 : 4;
  $("exI").max = maxChoice(type);
  $("exHint").textContent = tn
    ? "Tối đa 40 / 8 / 6 câu. Chọn đúng mã đề trước khi chấm. Dùng mặt trước mẫu 2025 hoặc 2026."
    : type === "print"
      ? "PDF theo số câu đã chọn. Tối đa 40 câu phần I, 4 câu phần II và 4 câu phần III."
      : "Dùng giấy của trường hoặc bản PDF trống. Chấm tối đa 12 câu đầu phần I, 4 câu đầu phần II và 4 câu đầu phần III.";
  const compact = canCompact({
    type,
    nI: $("exI").valueAsNumber,
    nII: $("exII").valueAsNumber,
    nIII: $("exIII").valueAsNumber,
  });
  $("tnPaperOptions").hidden = !compact;
  $("blankHelp").textContent =
    compact && $("tnPaper").value === "compact"
      ? "PDF A4 theo đúng số câu. In ở tỉ lệ 100%."
      : type === "print"
        ? "PDF A4 không có đáp án. Lưu bài tập này để quét đúng mã phiếu đã tải."
        : "PDF A4 đủ 40 / 8 / 6 câu. Học sinh chỉ tô số câu đã chọn. In ở tỉ lệ 100%.";
  $("exChoice").disabled = !$("exI").valueAsNumber;
  $("exShort").disabled = !$("exIII").valueAsNumber;
  $("exLevels").hidden = !$("exII").valueAsNumber;
  let total;
  try {
    total = maximum(rules());
  } catch {}
  $("exTotal").textContent = Number.isFinite(total) ? fmt(total) + " điểm" : "Kiểm tra điểm";
}
export function createExercises(app) {
  let shared,
    rows = [],
    draft,
    dirty = false;
  function list(items) {
    rows = items;
    $("exerciseTabs").hidden = !rows.length;
    $("ownMode").textContent = "Phiếu của tôi (" + rows.length + ")";
    $("ownPick").replaceChildren(...rows.map((r) => new Option(r.name + " · " + r.code, r.id)));
    if (state.exercise) $("ownPick").value = state.exercise.id;
  }
  function activate(item) {
    if (app.camera.cameraPanelOpen()) app.camera.closeCameraPanel();
    state.scanGeneration++;
    cancelJob();
    if (!state.exercise) shared = { data: profiles(), exam: state.exam, slot: $("slot").value };
    const previous = state.exercise;
    const keep =
      previous &&
      item &&
      previous.id === item.id &&
      previous.type === item.type &&
      paperId(previous) === paperId(item) &&
      state.recognized;
    app.keys.pause();
    state.exercise = item;
    const on = !!item;
    document.body.classList.toggle("using-exercise", on);
    $("ownMode").setAttribute("aria-pressed", String(on));
    $("sharedMode").setAttribute("aria-pressed", String(!on));
    $("sharedPicker").hidden = on;
    $("ownPanel").hidden = !on;
    $("refreshCloud").hidden = on;
    $("liveSelect").hidden = on;
    $("liveExercise").hidden = !on;
    const key = on ? "ex" + item.id : shared.exam;
    setProfiles(on ? { [key]: exerciseProfile(item) } : shared.data);
    selectors("subject", "grade", key);
    app.exam.populateSlots(on ? "0" : shared.slot);
    state.synced = on ? key + "-0" : null;
    state.bank = on ? { [state.synced]: { code: item.code, answers: item.answers } } : {};
    if (!keep) app.results.resetCurrent({ dropImage: true, dropStudent: true });
    app.exam.updateSelection(true);
    if (on) {
      $("ownPick").value = item.id;
      $("ownMeta").textContent =
        item.subject +
        " · Lớp " +
        item.grade +
        " · " +
        (item.type === "tn"
          ? "Phiếu trả lời trắc nghiệm TN THPT"
          : item.type === "print"
            ? "A4 tự in"
            : "OMR của trường");
      $("printExercise").hidden = item.type !== "print";
      $("liveExercise").textContent = item.name + " · " + item.grade + " · Mã " + item.code;
      if (keep) setStatus($("guide"), "Đã cập nhật điểm trên phiếu hiện tại.", "ok");
      else
        setStatus(
          $("guide"),
          item.type === "tn"
            ? "Chụp dọc mặt trước, đủ cả ba vùng trả lời TN THPT."
            : item.type === "print"
              ? "Chụp đủ 4 góc đen và dải mã của phiếu A4."
              : "Quét phiếu OMR của trường như thường lệ.",
        );
    } else {
      app.keys.refreshCloud();
      setStatus($("guide"), "Sẵn sàng quét phiếu.");
    }
  }
  function step(key) {
    $("exerciseSetup").hidden = key;
    $("exerciseAnswers").hidden = !key;
    $("exerciseStep").textContent = key ? "BƯỚC 2 / 2   ·   ĐÁP ÁN" : "BƯỚC 1 / 2   ·   THIẾT LẬP";
    $("exNext").textContent = key ? "Lưu và chấm" : "Nhập đáp án →";
    $("exBack").textContent = key ? "Quay lại" : "Hủy";
    dialog.scrollTop = 0;
    error("");
  }
  function start(item, copy = false, tn = false) {
    $("tnPaper").value = item?.compact ? "compact" : "full";
    $("tnPreset").value = "";
    const current = profile(state.exam);
    dirty = false;
    $("exportExercise").hidden = !item || copy;
    $("importExercise").hidden = !!item;
    draft = item
      ? structuredClone(item)
      : {
          id: uuid(),
          name: "",
          subject: current.subject,
          grade: current.grade,
          code: "01",
          type: "print",
          nI: 10,
          nII: 0,
          nIII: 0,
          choicePoints: 100,
          shortPoints: 100,
          levels: [0, 10, 25, 50, 100],
        };
    if (tn) {
      Object.assign(draft, {
        type: "tn",
        grade: "12",
        subject: current.grade === "12" ? current.subject : "",
        code: "001",
        nI: 12,
        nII: 4,
        nIII: 6,
        choicePoints: 25,
        shortPoints: 50,
      });
      $("tnPreset").value = "12";
    }
    if (copy) {
      draft.id = uuid();
      draft.name = draft.name.slice(0, 44) + " (bản sao)";
    }
    $("exerciseTitle").textContent = item && !copy ? "Sửa phiếu chấm" : "Tạo phiếu chấm";
    for (const f of ["Name", "Subject", "Grade", "Code", "Type"])
      $("ex" + f).value = draft[f.toLowerCase()];
    for (const part of ["I", "II", "III"]) $("ex" + part).value = draft["n" + part];
    $("exChoice").value = fmt((draft.choicePoints || 100) / 100);
    $("exShort").value = fmt((draft.shortPoints || 100) / 100);
    for (let i = 1; i <= 4; i++) $("exLevel" + i).value = fmt(draft.levels[i] / 100);
    preview();
    step(false);
    dialog.showModal();
    $("exName").focus();
  }
  function close() {
    if (!dirty || confirm("Đóng và bỏ những thay đổi chưa lưu?")) dialog.close();
  }
  function showKey(a) {
    form("exKey", "p", a, draft);
    for (const el of $("exKey").querySelectorAll("input.short")) el.maxLength = 4;
  }
  function setupData() {
    return exercise(
      {
        ...rules(),
        id: draft.id,
        name: $("exName").value,
        subject: $("exSubject").value,
        grade: $("exGrade").value,
        code: $("exCode").value,
        type: $("exType").value,
        compact: $("tnPaper").value === "compact",
      },
      false,
    );
  }
  async function exportBlank(button, setup) {
    if (button.disabled) return;
    button.disabled = true;
    const title = button.textContent;
    button.textContent = "Đang tạo…";
    try {
      if (setup) error("");
      const item = setup ? setupData() : state.exercise;
      const pdf = await blankPdf(blankPaper(item));
      const label = { tn: "TN-THPT", school: "OMR-truong", print: "A4" }[item.type];
      download(
        "GradEz-" + label + "-" + item.code.replace(/[^a-zA-Z0-9_-]/g, "_") + ".pdf",
        pdf,
        "application/pdf",
      );
    } catch (e) {
      const message = e.message || "Không thể xuất PDF. Vui lòng thử lại.";
      if (setup) error(message);
      else setStatus($("guide"), message, "warn");
    } finally {
      button.disabled = false;
      button.textContent = title;
    }
  }
  function prepare() {
    const data = setupData();
    const answers = emptyAnswers(data);
    for (const field of ["i", "ii", "iii"])
      answers[field] = answers[field].map((_, j) => draft.answers?.[field]?.[j] || "");
    draft = { ...data, answers };
    $("exerciseSummary").textContent =
      data.name + " · Mã " + data.code + " · " + fmt(maximum(data)) + " điểm";
    $("quickBlock").hidden = !data.nI;
    $("exQuick").value = "";
    $("exInstructions").textContent =
      (data.nI ? "Chọn từng ô hoặc dán chuỗi " + data.nI + " chữ A–D rồi bấm Điền. " : "") +
      (data.nIII ? "Phần III nhập tối đa 4 ký tự mỗi câu, tính cả dấu âm và dấu phẩy." : "");
    showKey(answers);
    step(true);
  }
  function applyQuick() {
    const v = $("exQuick")
      .value.toUpperCase()
      .replace(/[\s,;.\-]+/g, "");
    if (v.length !== draft.nI || !/^[ABCD]+$/.test(v))
      throw Error("Cần đúng " + draft.nI + " chữ A, B, C hoặc D.");
    showKey({ ...read("p", draft), i: Array.from(v) });
    $("exQuick").value = "";
    error("");
    dirty = true;
  }
  function save() {
    if ($("exQuick").value.trim()) applyQuick();
    const item = exercise({ ...draft, answers: read("p", draft) });
    const prev = rows.find((r) => r.id === item.id);
    if (
      prev?.type === "print" &&
      (item.type !== "print" || paperId(prev) !== paperId(item)) &&
      !confirm("Thay đổi này làm phiếu đã in không còn khớp. Bạn muốn tiếp tục?")
    )
      return;
    list(storeExercise(item));
    activate(item);
    dialog.close();
    $("ownPick").focus();
  }
  function handle(action) {
    try {
      action();
    } catch (e) {
      error(e.name === "QuotaExceededError" ? "Bộ nhớ trình duyệt đã đầy." : e.message);
    }
  }
  function mount() {
    $("exLevels").replaceChildren(
      ...[1, 2, 3, 4].map((i) => {
        const l = document.createElement("label"),
          input = document.createElement("input");
        l.textContent = i + " ý đúng";
        input.id = "exLevel" + i;
        input.inputMode = "decimal";
        l.append(input);
        return l;
      }),
    );
    $("exportExercise").onclick = () => {
      if (!state.exercise) return;
      download(
        "OMR-" + state.exercise.id.slice(0, 8) + ".json",
        JSON.stringify({ format: "omr-exercise-v1", item: state.exercise }),
        "application/json",
      );
    };
    $("importExercise").onclick = () => $("exFile").click();
    $("exFile").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        if (file.size > 32768) throw Error();
        const v = JSON.parse(await file.text());
        if (v.format !== "omr-exercise-v1") throw Error();
        const data = exercise(v.item);
        if (
          !dialog.open ||
          !confirm(
            "Mở phiếu “" +
              data.name +
              "” trên máy này?" +
              (rows.some((r) => r.id === data.id)
                ? " Phiếu cùng mã định danh sẽ được cập nhật."
                : ""),
          )
        )
          return;
        handle(() => {
          list(storeExercise(data));
          activate(data);
          dialog.close();
        });
      } catch {
        error("Tệp phiếu không hợp lệ. Hãy dùng tệp JSON đã xuất từ Phiếu của tôi.");
      }
    };
    $("createExercise").onclick = () =>
      start(null, false, profile(state.exam).grade === "12" && !state.exercise);
    $("exType").onchange = () => {
      if ($("exType").value === "tn" && $("exGrade").value === profile(state.exam).grade)
        $("exGrade").value = "12";
    };
    $("tnPreset").onchange = () => {
      const n = Number($("tnPreset").value);
      if (!n) return;
      $("exI").value = n;
      $("exII").value = n === 40 ? 0 : 4;
      $("exIII").value = n < 24 ? 6 : 0;
      $("exChoice").value = "0,25";
      $("exShort").value = n === 12 ? "0,50" : "0,25";
      [10, 25, 50, 100].forEach((v, i) => ($("exLevel" + (i + 1)).value = fmt(v / 100)));
      preview();
    };
    $("ownMode").onclick = () => {
      if (!state.exercise && rows.length)
        activate(rows.find((r) => r.id === $("ownPick").value) || rows[0]);
    };
    $("sharedMode").onclick = () => {
      if (state.exercise) activate(null);
    };
    $("ownPick").onchange = () => activate(rows.find((r) => r.id === $("ownPick").value));
    $("editExercise").onclick = () => start(state.exercise);
    $("copyExercise").onclick = () => start(state.exercise, true);
    $("blankPdf").onclick = () => exportBlank($("blankPdf"), true);
    $("downloadExercise").onclick = () => exportBlank($("downloadExercise"), false);
    $("printExercise").onclick = () => printPaper(state.exercise);
    $("deleteExercise").onclick = () => {
      if (!confirm("Xóa phiếu “" + state.exercise.name + "” và đáp án khỏi trình duyệt này?"))
        return;
      try {
        list(storeExercise(state.exercise, true));
        activate(rows[0] || null);
      } catch {
        setStatus($("guide"), "Không xóa được phiếu trên thiết bị.", "warn");
      }
    };
    $("exerciseSetup").oninput = (e) => {
      if (/^ex(I+|Choice|Short|Level\d|Type)$/.test(e.target.id)) $("tnPreset").value = "";
      preview();
    };
    dialog.oninput = () => {
      dirty = true;
      error("");
    };
    dialog.oncancel = (e) => {
      e.preventDefault();
      close();
    };
    dialog.onclose = () => {
      draft = null;
      $("exKey").replaceChildren();
    };
    $("closeExercise").onclick = close;
    $("applyQuick").onclick = () => handle(applyQuick);
    $("exNext").onclick = () => handle($("exerciseSetup").hidden ? save : prepare);
    $("exBack").onclick = () => {
      if (!$("exerciseSetup").hidden) return close();
      if ($("exQuick").value.trim()) {
        try {
          applyQuick();
        } catch (e) {
          error(e.message);
          return;
        }
      }
      draft.answers = read("p", draft);
      step(false);
    };
    function reload() {
      try {
        let skipped = false;
        list(
          listExercises(() => {
            skipped = true;
          }),
        );
        if (skipped)
          setStatus(
            $("guide"),
            "Có phiếu cá nhân lỗi định dạng. Dữ liệu vẫn được giữ trên máy.",
            "warn",
          );
        if (state.exercise) {
          const changed = rows.find((r) => r.id === state.exercise.id);
          if (JSON.stringify(changed) !== JSON.stringify(state.exercise)) activate(changed || null);
        }
      } catch {
        setStatus($("guide"), "Không đọc được phiếu cá nhân. Kiểm tra bộ nhớ trình duyệt.", "warn");
      }
    }
    window.addEventListener("storage", (e) => {
      if (e.key === storageKey || e.key === null) reload();
    });
    reload();
  }
  return { mount };
}
