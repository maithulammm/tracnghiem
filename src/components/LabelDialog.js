import { authorized } from "../services/admin.js";
import { cellsFor21 } from "../services/review.js";
import { $, setStatus } from "../utils/dom.js";
import { state } from "../state/store.js";
import { getGroups } from "../services/samples.js";
import { read } from "./AnswerForm.js";
import { LEARN_SCHEMA, groupId, learnPutMany } from "../services/learning-db.js";

export function createLabelDialog(app) {
  let labelBusy = false,
    labelSession = null;
  const sheetTokens = new WeakMap();
  function makeThumb(base64) {
    let c = document.createElement("canvas");
    c.width = c.height = 24;
    let ctx = c.getContext("2d"),
      im = ctx.createImageData(24, 24),
      data = atob(base64);
    for (let i = 0; i < 576; i++) {
      let v = data.charCodeAt(i);
      im.data.set([v, v, v, 255], i * 4);
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }
  // This hint only compares a checkbox with ink on a verified training crop.
  // It never edits a label or a grade.
  function labelHint21(group) {
    const pale = [],
      dark = [];
    for (const c of group.cells) {
      const [contrast, depth, coverage] = c.features;
      if (c.marked && contrast < 9 && coverage < 0.16) pale.push(c.symbol);
      if (!c.marked && contrast >= 40 && depth >= 26 && coverage >= 0.8) dark.push(c.symbol);
    }
    const list = (a) => a.map((x) => "“" + x + "”").join(", ");
    return [
      pale.length ? "Ô " + list(pale) + " đã chọn nhưng nét rất nhạt." : "",
      dark.length ? "Ô " + list(dark) + " có nét đậm và chưa được chọn." : "",
      pale.length || dark.length ? "Hãy đối chiếu với phiếu gốc." : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  // The reference photograph stays in memory. Only verified 24px tiles are exported.
  function addSource22(box, g) {
    const session = labelSession;
    const [sec, q, sub] = g.key.split(":");
    const item = {
      sec,
      q: Number(q),
      sub: Number(sub),
      cols: sec === "III" ? [Number(sub)] : [],
    };
    if (!session?.frame || !cellsFor21(session.source, item).length) return;
    const details = document.createElement("details"),
      title = document.createElement("summary");
    details.className = "proof22";
    title.textContent = "Xem trên phiếu gốc";
    details.append(title);
    details.ontoggle = () => {
      if (!details.open || session !== labelSession || details.children.length > 1) return;
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-label", g.label + " trên phiếu");
      const ctrl = document.createElement("button");
      ctrl.type = "button";
      let outlined = true;
      const paint = () => {
        app.review.drawRegion22(item, session.source, session.frame, canvas, outlined);
        ctrl.textContent = outlined ? "Ẩn khung" : "Hiện khung";
      };
      ctrl.onclick = () => {
        outlined = !outlined;
        paint();
      };
      details.append(canvas, ctrl);
      paint();
    };
    box.append(details);
  }
  function countLabels22() {
    const total = labelSession?.groups.filter((g) => g.verified).length || 0;
    $("labelSave").textContent = total
      ? "Lưu " + total + " nhóm đã xác minh"
      : "Lưu nhóm đã xác minh";
  }
  function renderLabelGroups(all) {
    if (!labelSession) return;
    countLabels22();
    labelSession.all = all;
    let wrap = $("labelGroups");
    wrap.replaceChildren();
    let show = labelSession.groups.filter((g) => all || g.flagged || g.changed);
    $("labelAll").disabled = all;
    $("labelErrors").disabled = !all;
    if (!show.length) {
      wrap.textContent =
        "Không có nhóm lỗi hoặc cảnh báo. Có thể chọn Hiện cả phiếu để bổ sung mẫu bình thường.";
      return;
    }
    for (let g of show) {
      let box = document.createElement("div");
      box.className = "learn-group";
      let h = document.createElement("h3");
      h.textContent = g.label + (g.flagged ? " · Cảnh báo" : g.changed ? " · Đã sửa" : "");
      box.append(h);
      addSource22(box, g);
      const hint = document.createElement("p");
      hint.className = "small warn";
      hint.setAttribute("aria-live", "polite");
      const valueLabel = document.createElement("span");
      function updateHint() {
        hint.textContent = labelHint21(g);
        hint.hidden = !hint.textContent;
        const chosen = g.cells
          .filter((c) => c.marked)
          .map((c) => (c.symbol === "," ? "dấu phẩy" : c.symbol === "-" ? "dấu trừ" : c.symbol));
        valueLabel.textContent = chosen.length
          ? "Xác nhận tô " + chosen.join(" + ")
          : "Xác nhận không tô ô nào";
      }
      updateHint();
      let cells = document.createElement("div");
      cells.className = "learn-cells";
      for (let c of g.cells) {
        let l = document.createElement("label");
        l.className = "learn-cell";
        let span = document.createElement("span");
        span.textContent = c.symbol;
        if (g.flagged && c.aux >= 0.95) {
          span.textContent += " · kiểm tra";
          l.style.borderColor = "#b56c00";
          l.title = "Đối chiếu ảnh trước khi xác minh nét tô";
        }
        let input = document.createElement("input");
        input.type = "checkbox";
        input.checked = !!c.marked;
        input.setAttribute("aria-label", g.label + " ô " + c.symbol + " có nét tô");
        input.onchange = () => {
          c.marked = input.checked ? 1 : 0;
          g.verified = false;
          check.checked = false;
          updateHint();
          countLabels22();
        };
        l.append(span, makeThumb(c.patch), input);
        cells.append(l);
      }
      box.append(cells, hint);
      let v = document.createElement("label");
      v.className = "learn-confirm";
      let check = document.createElement("input");
      check.type = "checkbox";
      check.checked = !!g.verified;
      check.onchange = () => {
        g.verified = check.checked;
        countLabels22();
      };
      v.append(check, valueLabel);
      box.append(v);
      wrap.append(box);
    }
  }
  function openLabelReview(all = false, fallback = false) {
    if (!authorized()) return;
    if (!state.recognized || !state.latestFrame || !state.recognized.cells?.some((c) => c.sample))
      return alert("Cần quét phiếu có định vị thành công trước.");
    if ($("labelDialog").open || labelBusy) return;
    try {
      let groups = getGroups(state.recognized, read("a"), state.latestFrame);
      if (!all && !groups.some((g) => g.flagged || g.changed)) {
        if (!fallback) return;
        all = true;
      }
      if (!sheetTokens.has(state.recognized))
        sheetTokens.set(
          state.recognized,
          crypto.randomUUID
            ? crypto.randomUUID()
            : Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
                x.toString(16).padStart(2, "0"),
              ).join(""),
        );
      labelSession = {
        groups,
        sheet: sheetTokens.get(state.recognized),
        source: state.recognized,
        frame: state.latestFrame,
      };
      setStatus($("labelStatus"), "Chưa lưu mẫu nào.");
      renderLabelGroups(all);
      $("labelDialog").showModal();
    } catch (e) {
      alert("Không tạo được mẫu: " + e.message);
    }
  }
  function labelClose() {
    if (labelBusy) return;
    $("labelDialog").close();
    labelSession = null;
  }

  function mount() {
    $("learnReview").onclick = () => openLabelReview(false, true);
    $("labelAll").onclick = () => renderLabelGroups(true);
    $("labelErrors").onclick = () => renderLabelGroups(false);
    $("labelClose").onclick = $("labelSkip").onclick = labelClose;
    $("labelDialog").addEventListener("cancel", (e) => {
      if (labelBusy) e.preventDefault();
      else labelSession = null;
    });
    $("labelSave").onclick = async () => {
      if (!authorized() || !labelSession || labelBusy) return;
      let groups = labelSession.groups.filter((g) => g.verified);
      if (!groups.length)
        return setStatus($("labelStatus"), "Chọn ít nhất một nhóm đã đối chiếu.", "warn");
      labelBusy = true;
      for (let id of ["labelSave", "labelClose", "labelSkip", "labelAll", "labelErrors"])
        $(id).disabled = true;
      for (let el of $("labelGroups").querySelectorAll("input")) el.disabled = true;
      try {
        let rows = [];
        for (let g of groups) {
          let id = await groupId(g),
            payload = {
              schema: LEARN_SCHEMA,
              sourceModel: "V23.5.0-Verified-Learning",
              sheet: labelSession.sheet,
              section: g.section,
              reason: g.flagged ? "warning" : g.changed ? "correction" : "verified-normal",
              patchSize: 24,
              encoding: "grayscale8-base64",
              cells: g.cells.map(({ aux, ...c }) => c),
            };
          rows.push({ id, payload, sent: false });
        }
        let r = await learnPutMany(rows);
        setStatus(
          $("labelStatus"),
          `Đã lưu ${r.added} nhóm · ${r.duplicate} trùng · ${r.conflict} mâu thuẫn (không ghi đè).`,
          r.conflict ? "warn" : "ok",
        );
        for (let g of groups) g.verified = false;
        renderLabelGroups(labelSession.all);
        await app.learn.refreshLearn();
      } catch (e) {
        setStatus($("labelStatus"), "Không lưu được: " + e.message, "warn");
      } finally {
        labelBusy = false;
        for (let id of ["labelSave", "labelClose", "labelSkip"]) $(id).disabled = false;
        for (let el of $("labelGroups").querySelectorAll("input")) el.disabled = false;
        if (labelSession) {
          $("labelAll").disabled = labelSession.all;
          $("labelErrors").disabled = !labelSession.all;
        }
      }
    };
  }

  return { mount, openLabelReview };
}
