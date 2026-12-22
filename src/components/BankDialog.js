import { $, download, fmt, setStatus } from "../utils/dom.js";
import { canonical, store, safeJSON } from "../utils/storage.js";
import { selectors } from "./ExamPicker.js";
import { form, read } from "./AnswerForm.js";
import { migrateLegacy, workspace, makeProfiles, cleanEntry } from "../services/catalog.js";
import { adminRequest, authorized, endSession, localAdmin, logout } from "../services/admin.js";
import { flatten, fromLegacy, normalizeCloud } from "../services/firebase.js";
import { state } from "../state/store.js";

const grade = () => $("bankGrade").value;
const slot = () => "s" + $("bankSlot").value;
const uid = (prefix) => prefix + crypto.randomUUID().replaceAll("-", "");
const message = (s, kind = "warn") => setStatus($("status"), s, kind);
function points(el) {
  const text = $(el).value.trim().replace(",", ".");
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text))
    throw Error("Nhập số điểm với tối đa hai chữ số thập phân.");
  return Math.round(Number(text) * 100);
}
function readRules() {
  return {
    nI: Number($("nI").value),
    nII: Number($("nII").value),
    nIII: Number($("nIII").value),
    choicePoints: points("choicePoints"),
    shortPoints: points("shortPoints"),
    levels: [0, ...[1, 2, 3, 4].map((i) => points("level" + i))],
  };
}
function preview() {
  try {
    const c = readRules();
    $("ruleTotal").textContent =
      fmt((c.nI * c.choicePoints + c.nII * c.levels[4] + c.nIII * c.shortPoints) / 100) + " điểm";
  } catch {
    $("ruleTotal").textContent = "Kiểm tra điểm";
  }
}
export function createBankDialog(app) {
  let courses = {},
    draft = null,
    busy = false,
    timer,
    currentPane = "coursePane";
  const dialog = $("bankDialog");
  function showPane(pane) {
    currentPane = pane;
    document.querySelectorAll(".admin-pane").forEach((el) => (el.hidden = el.id !== pane));
    document
      .querySelectorAll("[data-pane]")
      .forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.pane === pane)));
    $("adminPair").hidden = pane === "securityPane";
    message("", "muted");
    dialog.scrollTop = 0;
  }
  function loadBank() {
    const c = courses[grade()],
      entry = draft.keys[grade()]?.[slot()];
    $("code").value = entry?.code || "";
    $("archiveKey").disabled = !entry;
    form("key", "k", entry?.answers, c);
    const h = $("key").querySelectorAll("h3");
    h[0].textContent = "Phần I · " + c.nI + " câu";
    if (c.nII) h[1].textContent = "Phần II · " + c.nII + " câu";
    if (c.nIII) h[c.nII ? 2 : 1].textContent = "Phần III · " + c.nIII + " câu";
    message(entry ? "Đã tải mã " + entry.code + "." : "Vị trí chưa có đáp án.", "muted");
  }
  function render(key = grade()) {
    courses = makeProfiles(draft);
    selectors("bankSubject", "bankGrade", key, true, null, courses);
    const c = courses[grade()];
    $("subjectName").value = c.subject;
    $("courseGrade").value = c.grade;
    $("courseEnabled").checked = c.enabled;
    $("newSubject").value = "";
    $("subjectList").replaceChildren(...Object.values(draft.subjects).map((n) => new Option(n, n)));
    $("courseList").replaceChildren(
      ...Object.entries(draft.courses).map(([k, v]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent =
          draft.subjects[v.subjectId] +
          " · Khối " +
          v.grade +
          " · " +
          (v.enabled ? Object.keys(v.codes).length + " mã" : "Đã ẩn");
        b.onclick = () => {
          render(k);
          dialog.scrollTop = 0;
        };
        return b;
      }),
    );
    for (const f of ["nI", "nII", "nIII"]) $(f).value = c[f];
    for (const f of ["choicePoints", "shortPoints"]) $(f).value = fmt(c[f] / 100);
    for (let i = 1; i <= 4; i++) $("level" + i).value = fmt(c.levels[i] / 100);
    const tn = c.grade === "12";
    $("nI").max = tn ? 40 : 12;
    $("nII").max = tn ? 8 : 4;
    $("nIII").max = tn ? 6 : 4;
    const locked = !!Object.keys(c.codes).length;
    for (const f of ["nI", "nII", "nIII"]) $(f).disabled = locked;
    $("pointNote").textContent =
      (tn ? "Lớp 12 · Phiếu trả lời trắc nghiệm TN THPT (tối đa 40 / 8 / 6). " : "") +
      (locked
        ? "Muốn đổi số câu, hãy sao lưu và gỡ các mã đề hiện có. Điểm mới áp dụng cho mọi mã của môn và khối này."
        : tn
          ? ""
          : "Mẫu hiện tại hỗ trợ 1–12 câu phần I, 0–4 câu phần II và 0–4 câu phần III.");
    preview();
    loadBank();
    showPane(currentPane);
    $("adminInfo").textContent =
      Object.keys(draft.subjects).length +
      " môn · " +
      Object.keys(draft.courses).length +
      " môn–khối · Bản " +
      draft.revision;
  }
  function setBusy(v) {
    busy = v;
    for (const el of dialog.querySelectorAll(".admin-pane,#adminTabs,#adminPair,.admin-footer"))
      el.inert = v;
    $("closeBank").disabled = v;
  }
  async function save(change) {
    if (!authorized() || !draft || busy) return;
    try {
      const next = structuredClone(draft);
      const selection = change(next);
      if (selection === false) return;
      const data = workspace(next);
      setBusy(true);
      message("Đang lưu…", "muted");
      const result = await adminRequest("save", data);
      if (!authorized()) return;
      draft = workspace(result);
      render(selection || grade());
      message("Đã lưu và đồng bộ.", "ok");
    } catch (e) {
      message(e.message);
    } finally {
      setBusy(false);
      dialog.scrollTop = 0;
    }
  }
  async function open() {
    if (!authorized() || busy || dialog.open) return;
    setBusy(true);
    try {
      const data = await adminRequest("load");
      if (!authorized()) return;
      draft = workspace(data);
      $("bankSlot").value = $("slot").value;
      currentPane = "coursePane";
      render(state.exam);
      $("adminLogin").close();
      dialog.showModal();
    } catch (e) {
      if ($("adminLogin").open) setStatus($("loginStatus"), e.message, "warn");
      else setStatus($("guide"), e.message, "warn");
    } finally {
      setBusy(false);
    }
  }
  function launch() {
    if (app.camera.cameraPanelOpen()) return;
    if (authorized()) return open();
    $("localHelp").hidden = localAdmin;
    $("loginForm").hidden = !localAdmin;
    $("loginForm").reset();
    $("loginStatus").textContent = "";
    $("adminLogin").showModal();
  }
  function importKeys(raw) {
    return save((next) => {
      const input =
        raw.version === 23
          ? workspace(raw)
          : migrateLegacy(
              flatten(
                Object.keys(raw).every((k) => k.startsWith("g"))
                  ? normalizeCloud(raw)
                  : fromLegacy(raw),
              ),
            );
      for (const [id, sub] of Object.entries(input.subjects)) {
        if (next.subjects[id] && next.subjects[id] !== sub)
          throw Error("Tên môn khác dữ liệu hiện tại.");
        next.subjects[id] = sub;
      }
      for (const [id, c] of Object.entries(input.courses)) {
        next.courses[id] ??= c;
        for (const [s, entry] of Object.entries(input.keys[id] || {})) {
          const k = (next.keys[id] ??= {});
          if (k[s] && canonical(k[s]) !== canonical(entry))
            throw Error("Trùng vị trí đã có đáp án khác.");
          k[s] = entry;
        }
      }
      if (!confirm("Nhập các mã còn thiếu và giữ dữ liệu hiện có?")) return false;
    });
  }
  function mount() {
    $("openBank").onclick = launch;
    let secretTaps = 0,
      secretTimer = 0;
    const brand = document.querySelector(".brand");
    if (brand) {
      brand.addEventListener("click", () => {
        clearTimeout(secretTimer);
        if (++secretTaps >= 5) {
          secretTaps = 0;
          launch();
          return;
        }
        secretTimer = setTimeout(() => {
          secretTaps = 0;
        }, 1200);
      });
    }
    window.addEventListener("keydown", (e) => {
      if (
        e.altKey &&
        e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.code === "KeyQ" &&
        !dialog.open &&
        !$("adminLogin").open
      ) {
        e.preventDefault();
        launch();
      }
    });
    const openFromHash = () => {
      if (location.hash === "#admin") {
        history.replaceState(null, "", location.pathname + location.search);
        launch();
      }
    };
    window.addEventListener("hashchange", openFromHash);
    $("loginClose").onclick = () => $("adminLogin").close();
    $("loginForm").onsubmit = async (e) => {
      e.preventDefault();
      $("loginSubmit").disabled = true;
      try {
        const password = $("adminPassword").value;
        $("adminPassword").value = "";
        const result = await adminRequest("login", { password });
        $("defaultWarning").hidden = !result.initial;
        document.body.classList.add("administrator");
        clearTimeout(timer);
        timer = setTimeout(endSession, 1800000);
        if ($("adminLogin").open) await open();
      } catch (error) {
        setStatus($("loginStatus"), error.message, "warn");
      } finally {
        $("loginSubmit").disabled = false;
      }
    };
    window.addEventListener("admin-end", () => {
      clearTimeout(timer);
      draft = null;
      state.learnEnabled = false;
      location.replace(location.pathname);
      location.reload();
    });
    $("logout").onclick = logout;
    $("changePassword").onsubmit = async (e) => {
      e.preventDefault();
      if ($("newPassword").value !== $("repeatPassword").value)
        return message("Mật khẩu mới chưa khớp.");
      try {
        await adminRequest("password", {
          current: $("currentPassword").value,
          next: $("newPassword").value,
        });
        endSession();
      } catch (e) {
        message("Kiểm tra lại mật khẩu hiện tại và mật khẩu mới.");
      } finally {
        $("changePassword").reset();
      }
    };
    for (const id of ["courseGrade", "newGrade"])
      $(id).replaceChildren(
        ...Array.from({ length: 12 }, (_, i) => new Option(String(i + 1), String(i + 1))),
      );
    $("newGrade").value = "6";
    $("levels").innerHTML = [1, 2, 3, 4]
      .map((i) => "<label>" + i + ' ý đúng<input inputmode="decimal" id="level' + i + '"></label>')
      .join("");
    $("rulePane").oninput = preview;
    for (const btn of document.querySelectorAll("[data-pane]"))
      btn.onclick = () => showPane(btn.dataset.pane);
    $("bankSubject").onchange = () => {
      selectors("bankSubject", "bankGrade", null, true, $("bankSubject").value, courses);
      render();
    };
    $("bankGrade").onchange = () => render();
    $("bankSlot").onchange = loadBank;
    $("updateCourse").onclick = () =>
      save((next) => {
        const c = next.courses[grade()],
          name = $("subjectName").value.trim();
        if (
          next.subjects[c.subjectId] !== name &&
          !confirm("Đổi tên môn cho tất cả các khối của môn này?")
        )
          return false;
        next.subjects[c.subjectId] = name;
        c.grade = $("courseGrade").value;
        c.enabled = $("courseEnabled").checked;
      });
    $("addCourse").onclick = () =>
      save((next) => {
        const name = $("newSubject").value.trim();
        const subjectId =
          Object.keys(next.subjects).find(
            (k) => next.subjects[k].toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"),
          ) || uid("s");
        next.subjects[subjectId] ??= name;
        const key = uid("c");
        next.courses[key] = {
          ...next.courses[grade()],
          ...($("newGrade").value !== "12" && next.courses[grade()].grade === "12"
            ? { nI: 12, nII: 3, nIII: 4, shortPoints: 25 }
            : {}),
          codes: {},
          subjectId,
          grade: $("newGrade").value,
          enabled: true,
        };
        return key;
      });
    $("saveRules").onclick = () =>
      save((next) => {
        const c = readRules();
        if (!confirm("Áp dụng thang điểm mới cho " + courses[grade()].label + "?")) return false;
        Object.assign(next.courses[grade()], c);
      });
    $("save").onclick = $("saveBottom").onclick = () =>
      save((next) => {
        const entry = cleanEntry(
          { code: $("code").value.trim(), answers: read("k", courses[grade()]) },
          next.courses[grade()],
        );
        (next.keys[grade()] ??= {})[slot()] = entry;
      });
    $("archiveKey").onclick = () =>
      save((next) => {
        const entry = next.keys[grade()]?.[slot()];
        if (
          !entry ||
          !confirm(
            "Gỡ mã " +
              entry.code +
              " khỏi môn và khối này? Máy quản trị sẽ giữ bản sao trước khi ghi.",
          )
        )
          return false;
        delete next.keys[grade()][slot()];
      });
    $("export").onclick = () => {
      if (authorized() && draft)
        download("OMR-v23.json", JSON.stringify(draft, null, 2), "application/json");
    };
    $("import").onchange = async (e) => {
      try {
        const file = e.target.files[0];
        if (file && file.size <= 1048576) await importKeys(JSON.parse(await file.text()));
        else message("Tệp vượt 1 MB.");
      } catch {
        message("Không đọc được bản sao.");
      } finally {
        e.target.value = "";
      }
    };
    $("migrateLocal").onclick = () => importKeys(safeJSON(store, {}));
    dialog.oncancel = (e) => {
      if (busy) e.preventDefault();
    };
    $("closeBank").onclick = () => {
      if (!busy) dialog.close();
    };
    dialog.onclose = () => {
      $("changePassword").reset();
      $("key").replaceChildren();
      courses = {};
      draft = null;
      app.keys.refreshCloud();
    };
    openFromHash();
  }
  return { mount };
}
