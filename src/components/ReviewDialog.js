import { $, id, setStatus } from "../utils/dom.js";
import { state } from "../state/store.js";
import { drawReviewCrop } from "../services/omr-client.js";
import {
  cellsFor21,
  options22,
  pending21,
  quickReviewRows,
  reviewGroups21,
  reviewHint,
} from "../services/review.js";
import { form, normalizeDecimalField, read } from "./AnswerForm.js";
import { clearQuickReview, showQuickReview } from "./QuickReview.js";
import { MAX_SHORT_LENGTH, normalizeShort, validEntry, validShort } from "../utils/validation.js";

export function createReviewDialog(app) {
  let quick21 = null;
  function fullReview21() {
    if ($("review21").open) $("review21").close();
    if (app.camera.cameraPanelOpen()) app.camera.closeCameraPanel();
    if (state.recognized) {
      $("editDetails").open = true;
      $("editDetails").scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }
  function openReview21() {
    if (!state.recognized || !state.latestFrame) return fullReview21();
    app.camera.freezeForReview();

    const items = reviewGroups21(pending21()).filter(
      (item) => cellsFor21(state.recognized, item).length,
    );
    if (!items.length) return fullReview21();
    const answers = read("a");
    if (answers.iii.some((x) => x && !validShort(x))) {
      fullReview21();
      setStatus($("guide"), "Hãy sửa số chưa hợp lệ trước khi soát ô cam.", "warn");
      return;
    }
    quick21 = {
      items,
      idx: 0,
      source: state.recognized,
      frame: state.latestFrame,
      scan: state.scanGeneration,
      selection: id(),
    };
    $("rqOutline").checked = true;
    clearQuickReview();
    const rows = quickReviewRows(quick21.source, items, answers);
    if (rows) {
      const session = quick21;
      showQuickReview(
        rows,
        (item, canvas) =>
          drawRegion22(item, session.source, session.frame, canvas, item.sec === "III", true),
        () => {
          clearQuickReview();
          drawReview21();
        },
        (changes) => {
          if (session === quick21) commitReview(changes);
        },
      );
    } else drawReview21();
    $("review21").showModal();
    $("review21").scrollTop = 0;
  }
  function drawArea21() {
    if (!quick21) return;
    drawRegion22(
      quick21.items[quick21.idx],
      quick21.source,
      quick21.frame,
      $("rqZoom"),
      $("rqOutline").checked,
    );
  }
  function drawRegion22(item, source, frame, canvas, outlined, compact = false) {
    const cells = cellsFor21(source, item);
    if (!cells.length) return;
    const srcW = frame.width,
      srcH = frame.height,
      numeric = item.sec === "III";
    const x = cells.map((c) => c.x),
      y = cells.map((c) => c.y),
      radius = Math.max(...cells.map((c) => c.r || 4));
    const zero = cells.find((c) => c.row === 0 && c.col === 0),
      nine = cells.find((c) => c.row === 9 && c.col === 0);
    const rowGap =
      numeric && zero && nine ? Math.max(10, Math.abs(nine.y - zero.y) / 9) : radius * 3.6;
    const pad = radius * 2.35;
    let shift = 0;
    if (compact && !numeric) {
      const marks = cellsFor21({ cells: source.selected }, item);
      const offsets = marks
        .map((c) => c.y - cells.find((x) => x.col === c.col)?.y)
        .filter(Number.isFinite);
      const dy = offsets.reduce((sum, y) => sum + y, 0) / Math.max(1, offsets.length);
      if (Number.isFinite(dy)) shift = Math.max(-radius, Math.min(radius, dy));
    }
    const padY = compact && !numeric ? radius * 1.7 : pad;
    const left = Math.max(0, Math.floor(Math.min(...x) - (numeric ? rowGap * 1.35 : pad * 1.3))),
      right = Math.min(srcW, Math.ceil(Math.max(...x) + pad));
    const top = Math.max(0, Math.floor(Math.min(...y) + shift - (numeric ? rowGap * 2.35 : padY))),
      bottom = Math.min(srcH, Math.ceil(Math.max(...y) + shift + padY));
    if (right <= left || bottom <= top) {
      canvas.width = canvas.height = 1;
      return;
    }
    const W = right - left,
      H = bottom - top,
      scale = Math.min(7, 900 / Math.max(W, H));
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext("2d");
    drawReviewCrop(ctx, frame, left, top, W, H);
    if (!outlined) return;
    const pos = (c) => [((c.x - left) * canvas.width) / W, ((c.y - top) * canvas.height) / H];
    ctx.lineWidth = Math.max(2, scale * 0.53);
    ctx.strokeStyle = "#b45600";
    if (numeric) {
      for (const col of item.cols) {
        const line = cells.filter((c) => c.col === col).sort((a, b) => a.row - b.row);
        if (!line.length) continue;
        const a = pos(line[0]),
          b = pos(line[line.length - 1]),
          padX = rowGap * scale * 0.45;
        ctx.beginPath();
        ctx.moveTo(a[0] - padX, a[1] - padX);
        ctx.lineTo(a[0] + padX, a[1] - padX);
        ctx.lineTo(b[0] + padX, b[1] + padX);
        ctx.lineTo(b[0] - padX, b[1] + padX);
        ctx.closePath();
        ctx.stroke();
      }
    } else
      for (const c of cells) {
        const [cx, cy] = pos(c);
        ctx.beginPath();
        ctx.arc(cx, cy, c.r * scale * 1.6, 0, 2 * Math.PI);
        ctx.stroke();
      }
  }
  function setQuickOption21(value) {
    quick21.value = value;
    for (const el of $("rqOptions").children)
      el.setAttribute("aria-pressed", String(el.value === value));
  }
  function showReadings22(item, value) {
    const group = $("rqReadings22"),
      list = $("rqCandidates22");
    list.replaceChildren();
    group.hidden = true;
    if (item.sec !== "III") return;
    const choices = options22(quick21.source.columns22?.[item.q]);
    if (!choices.length || (choices.length === 1 && choices[0] === value)) return;
    group.hidden = false;
    for (const candidate of choices) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = candidate;
      btn.setAttribute("aria-label", "Điền " + candidate.replace(",", " phẩy "));
      btn.onclick = () => {
        if (!quick21 || quick21.items[quick21.idx] !== item) return;
        $("rqShort").value = candidate;
        highlightReading22();
        setStatus($("rqStatus"), "");
      };
      list.append(btn);
    }
    highlightReading22();
  }
  function highlightReading22() {
    if ($("rqReadings22").hidden) return;
    for (const btn of $("rqCandidates22").children)
      btn.setAttribute("aria-pressed", String(btn.textContent === $("rqShort").value));
  }
  function showReviewHint(item, value) {
    const hint = value ? null : reviewHint(quick21.source, item);
    const box = $("rqHint"),
      use = $("rqUseHint");
    box.hidden = !hint;
    use.onclick = null;
    if (!hint) return;
    $("rqHintText").textContent = hint.message;
    use.hidden = !hint.value;
    if (!hint.value) return;
    use.textContent = "Chọn " + hint.choice;
    use.onclick = () => {
      if (quick21?.items[quick21.idx] !== item) return;
      if (item.sec === "III") {
        $("rqShort").value = hint.value;
        highlightReading22();
      } else setQuickOption21(hint.value);
      setStatus($("rqStatus"), "Kiểm tra lại rồi bấm Áp dụng để cập nhật điểm.");
    };
  }
  function drawReview21() {
    const { items, idx } = quick21,
      item = items[idx],
      numeric = item.sec === "III";
    const a = read("a"),
      value = a[item.field][item.index] || "";
    $("review21").classList.toggle("numeric", numeric);
    $("rqTitle").textContent = item.title;
    $("rqStep").textContent = "Soát ô cam · " + (idx + 1) + " / " + items.length;
    const multiple = !numeric && !value && item.reasons.some((t) => t.startsWith("nhiều ô"));
    $("rqRead").textContent = multiple
      ? "Chưa chọn đáp án để tính điểm."
      : "Đang chấm theo " + (value === "" ? "ô trống" : value);
    $("rqReason").textContent = item.reasons
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(" · ");
    $("rqOptions").hidden = numeric;
    $("rqNumber").hidden = !numeric;
    $("rqOptions").replaceChildren();
    if (numeric) {
      $("rqShort").value = value;
    } else {
      const opts = item.sec === "I" ? ["A", "B", "C", "D", ""] : ["Đ", "S", ""];
      $("rqOptions").style.setProperty("--rq-count", opts.length);
      for (const v of opts) {
        const b = document.createElement("button");
        b.type = "button";
        b.value = v;
        b.textContent =
          v === "Đ" ? "Đúng" : v === "S" ? "Sai" : v || (multiple ? "Để trống" : "Trống");
        b.onclick = () => setQuickOption21(v);
        $("rqOptions").append(b);
      }
      setQuickOption21(value);
    }
    showReadings22(item, value);
    showReviewHint(item, value);
    setStatus($("rqStatus"), "");
    $("rqApply").textContent = idx < items.length - 1 ? "Áp dụng và tiếp" : "Áp dụng";
    drawArea21();
    $("review21").scrollTop = 0;
  }
  function stepReview21() {
    if (!quick21) return;
    if (++quick21.idx < quick21.items.length) {
      drawReview21();
      return;
    }
    $("review21").close();
  }
  function applyReview21() {
    if (!quick21 || !$("rqBatch").hidden) return;
    const item = quick21.items[quick21.idx],
      value = item.sec === "III" ? normalizeShort($("rqShort").value.trim()) : quick21.value;
    if (item.sec === "III" && value !== "" && !validShort(value)) {
      setStatus($("rqStatus"), "Nhập số hợp lệ hoặc chọn Trống.", "bad");
      return;
    }
    commitReview([{ item, value }]);
  }
  function commitReview(changes) {
    if (!quick21 || !$("review21").open) return;
    if (
      quick21.source !== state.recognized ||
      quick21.scan !== state.scanGeneration ||
      quick21.selection !== id() ||
      quick21.frame !== state.latestFrame
    ) {
      $("review21").close();
      return;
    }
    const answers = read("a");
    if (changes.length > 1 && changes.some(({ item }) => answers[item.field][item.index])) {
      $("review21").close();
      return;
    }
    if (!state.recognized.reviewed21) state.recognized.reviewed21 = {};
    for (const { item, value } of changes) {
      answers[item.field][item.index] = value;
      state.recognized.reviewed21[item.key] = value;
    }
    form("answers", "a", answers);
    state.teacherReviewed = pending21().length === 0;
    const pending = pending21();
    app.results.showFlags(pending);
    $("qualityText").textContent = "";
    state.reviewPending = false;
    app.results.renderGrade(answers, false);
    const ready = state.cloudFresh && validEntry(state.bank[id()], $("grade").value);
    const msg = !ready
      ? "Đã sửa bài · Chọn hoặc đồng bộ đáp án."
      : pending.length
        ? "Đã cập nhật điểm · Còn " + pending.length + " cảnh báo."
        : "Đã kiểm tra và cập nhật điểm.";
    const kind = !ready || pending.length ? "warn" : "ok";
    setStatus($("guide"), msg, kind);
    app.camera.refreshStill(msg, kind);

    const promptLabels =
      state.teacherReviewed && state.learnEnabled && !app.camera.cameraPanelOpen();
    if (changes.length > 1) $("review21").close();
    else stepReview21();
    if (promptLabels && !$("review21").open) app.labels.openLabelReview(false);
  }

  function mount() {
    $("rqShort").oninput = () => {
      normalizeDecimalField($("rqShort"));
      highlightReading22();
    };
    $("rqClose").onclick = () => $("review21").close();
    $("review21").addEventListener("close", () => {
      if ($("review21").open) return;
      quick21 = null;
      clearQuickReview();
      $("rqZoom").width = 1;
      $("rqZoom").height = 1;
      $("rqShort").value = "";
      $("rqRead").textContent = "";
    });
    $("rqSkip").onclick = stepReview21;
    $("rqApply").onclick = applyReview21;
    $("rqFull").onclick = fullReview21;
    $("rqOutline").onchange = drawArea21;
    $("rqSign").onclick = () => {
      let el = $("rqShort");
      if (el.value.startsWith("-")) el.value = el.value.slice(1);
      else if (el.value.length < MAX_SHORT_LENGTH) el.value = "-" + el.value;
      highlightReading22();
      el.focus();
    };
    $("rqComma").onclick = () => {
      let el = $("rqShort");
      if (!/[.,]/.test(el.value) && el.value.length < MAX_SHORT_LENGTH) {
        let pos = el.selectionStart ?? el.value.length;
        el.setRangeText(",", pos, el.selectionEnd ?? pos, "end");
      }
      highlightReading22();
      el.focus();
    };
    $("rqClear").onclick = () => {
      $("rqShort").value = "";
      highlightReading22();
      setStatus($("rqStatus"), "");
    };
    $("rqShort").onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyReview21();
      }
    };
  }

  return { mount, openReview21, fullReview21, drawRegion22 };
}
