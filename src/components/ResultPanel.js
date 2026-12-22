import { authorized } from "../services/admin.js";
import { describeQuality } from "../services/capture-quality.js";
import { $, download, esc, fmt, id, setStatus } from "../utils/dom.js";
import { state } from "../state/store.js";
import { validShort, validEntry } from "../utils/validation.js";
import { calculate, correctionCells, uncertainCell } from "../services/grading.js";
import { mountSheetViewer } from "./SheetViewer.js";
import { drawSheetScores } from "../services/sheet-scores.js";
import { profile, scale } from "../data/exams.js";
import {
  hasUnreviewedFlags,
  pending21,
  reviewCells21,
  reviewGroups21,
} from "../services/review.js";
import { form, read } from "./AnswerForm.js";
import { appendRecord, hist, saveLocal } from "../utils/storage.js";

export function createResultPanel(app) {
  let redrawZoom;
  function partIIHtml({ partII }) {
    if (!partII.length) return "";
    return `<div class="ii-summary" aria-label="Điểm từng câu Phần II"><span class="ii-title">Phần II</span>${partII.map((v, i) => `<span><span>Câu ${i + 1}</span> <b>${fmt(v)}</b></span>`).join("")}</div>`;
  }
  function renderGrade(a, provisional = false) {
    const cfg = profile(state.exam),
      b = state.bank[id()];
    provisional = provisional || !state.cloudFresh;
    state.last = null;
    $("record").disabled = true;
    if (!validEntry(b, state.exam)) {
      paintCorrections(a, null);
      $("report").innerHTML = '<p class="warn">Chọn mã đề có đáp án chuẩn để tính điểm.</p>';
      $("editDetails").open = true;
      return;
    }
    const grade = calculate(a, b.answers, state.exam);
    const { p, total, rows } = grade,
      student = $("student").value.trim(),
      source = state.recognized ? "OMR V23.4.1" : "Nhập thủ công";
    paintCorrections(a, b.answers, grade, provisional);
    const status = provisional
      ? state.cloudFresh
        ? "Điểm tạm tính"
        : "Chưa đồng bộ"
      : !state.recognized
        ? "Chấm thủ công"
        : state.teacherReviewed
          ? "Đã kiểm tra"
          : hasUnreviewedFlags()
            ? "Cần soát ô cam"
            : "Đã chấm";
    $("report").innerHTML = `
      <div class="score-wrap">
        <div class="score-meta"><span>${student ? esc(student) + " · " : ""}${esc(cfg.label)} · Mã ${esc(b.code)}</span>
          <b class="${provisional || hasUnreviewedFlags() ? "warn" : "ok"}">${status}</b>
        </div>
        <div class="score-line">
          <div class="score ${provisional ? "provisional" : ""}">${fmt(total)}<small> / ${scale(state.exam)}</small></div>
          ${p
            .slice(0, cfg.nIII ? 3 : 2)
            .map((v, i) =>
              (i === 0 && !cfg.nI) || (i === 1 && !cfg.nII)
                ? ""
                : `<div class="part">Phần ${["I", "II", "III"][i]}<b>${fmt(v)}</b></div>`,
            )
            .join("")}
        </div>
        ${partIIHtml(grade)}
      </div>
      ${
        authorized() || state.exercise
          ? `<details id="scoreDetail"><summary>Điểm chi tiết từng câu</summary><div class="scroll">
        <table><thead><tr><th>Câu</th><th>Bài làm</th><th>Đáp án</th><th>Điểm</th><th>Chi tiết</th></tr></thead>
        <tbody>${rows.map((row) => "<tr>" + row.map((x, i) => `<td>${i === 3 ? fmt(x) : esc(x || "—")}</td>`).join("") + "</tr>").join("")}</tbody></table>
      </div></details>`
          : ""
      }`;
    if (!provisional && state.cloudFresh) {
      state.last = {
        time: new Date().toISOString(),
        student,
        grade: cfg.grade,
        exam: $("grade").value,
        subject: cfg.subject,
        code: b.code,
        p,
        counts: [cfg.nI, cfg.nII, cfg.nIII],
        scale: scale(state.exam),
        total,
        answers: a,
        source,
        quality: state.recognized?.quality || null,
        review: state.recognized
          ? state.teacherReviewed
            ? "manual"
            : state.recognized.reviewed21
              ? "partial"
              : "auto"
          : "manual",
        warnings: pending21(),
        checkedGroups: Object.keys(state.recognized?.reviewed21 || {}),
      };
      $("record").disabled = false;
    }
  }
  // Review is optional. Keep original warnings and labels for the training dialog.
  function showFlags(list) {
    const groups = reviewGroups21(list);
    $("flags").innerHTML = list.length
      ? `<div class="rq-open"><b>${list.length} cảnh báo OMR</b><button type="button" class="review-shortcut" id="reviewShortcut">${groups.length ? "Soát ô cam" : "Kiểm tra lại"}</button></div><details><summary>Chi tiết cảnh báo</summary><ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>`
      : "";
    if (list.length) $("reviewShortcut").onclick = () => app.review.openReview21();
  }
  function history() {
    $("history").textContent = `Đã lưu ${state.records.length} bài`;
  }
  function showPreview(frame, d = null, answers = null) {
    state.latestFrame = frame;
    $("savePhoto").disabled = true;
    let c = $("canvas"),
      x = c.getContext("2d");
    c.width = 768;
    c.height = 1024;
    x.drawImage(frame, 0, 0);
    if (d?.selected)
      for (let v of reviewCells21(d, answers, state.teacherReviewed)) {
        x.beginPath();
        x.strokeStyle = v.uncertain ? "#ff9200" : "#1aab59";
        x.lineWidth = 2.1;
        x.arc(v.x, v.y, Math.max(7, v.r * 1.8), 0, Math.PI * 2);
        x.stroke();
      }
    c.hidden = false;
    redrawZoom?.();
    $("previewDetails").hidden = false;
    $("rescan").disabled = false;
  }
  function paintCorrections(a, k, grade, provisional = false) {
    if (!state.latestFrame || !state.recognized) return;
    showPreview(state.latestFrame, state.recognized, a);
    if (!k || !state.cloudFresh) return;
    let x = $("canvas").getContext("2d");
    let flags = pending21();
    if (authorized() || state.exercise)
      for (let c of correctionCells(a, k, state.recognized.cells || [], $("grade").value)) {
        if (uncertainCell(c, flags)) continue;

        x.beginPath();
        x.strokeStyle = "#e00020";
        x.lineWidth = 2.5;
        x.arc(c.x, c.y, Math.max(7, c.r * 1.85), 0, Math.PI * 2);
        x.stroke();
      }
    drawSheetScores(x, state.recognized.scoreAnchors, grade);
    $("savePhoto").disabled = provisional;
    redrawZoom?.();
  }
  function resetCurrent({ dropImage = false, dropStudent = false } = {}) {
    if ($("review21").open) $("review21").close();
    $("learnReview").disabled = true;
    state.recognized = null;
    document.body.classList.remove("scanned");
    state.reviewPending = false;
    state.teacherReviewed = false;
    state.last = null;
    form("answers", "a");
    showFlags([]);
    $("record").disabled = true;
    $("qualityText").textContent = "";
    $("report").textContent = "";
    $("editDetails").open = false;
    $("previewDetails").open = false;
    if (dropImage) {
      state.originalSource = null;
      state.latestFrame = null;
      $("canvas").hidden = true;
      $("previewDetails").hidden = true;
      $("rescan").disabled = true;
    }
    if (dropStudent) $("student").value = "";
  }
  function finishAutoResult() {
    state.reviewPending = false;
    renderGrade(read("a"), false);
    const ready = state.cloudFresh && validEntry(state.bank[id()], $("grade").value);
    setStatus(
      $("guide"),
      !ready
        ? "Đã đọc phiếu · Chọn hoặc đồng bộ đáp án chuẩn."
        : hasUnreviewedFlags()
          ? "Đã chấm tự động · Có ô cam, kiểm tra nếu cần."
          : "Đã chấm tự động.",
      !ready || hasUnreviewedFlags() ? "warn" : "ok",
    );
    $("editDetails").open = !ready;
  }
  function applyResult(d, frame, { live = false, committed = true } = {}) {
    state.recognized = d;
    document.body.classList.add("scanned");
    state.teacherReviewed = false;
    $("learnReview").disabled = !d.cells?.some((c) => c.sample);
    state.reviewPending = !committed;
    form("answers", "a", d.a);
    showPreview(frame, d);
    $("previewDetails").open = true;
    showFlags(d.flags);
    $("qualityText").textContent = describeQuality(d);
    if (committed) finishAutoResult();
    else {
      renderGrade(d.a, true);
      setStatus($("guide"), "Đang đối chiếu khung hình trước khi giữ ảnh.", "warn");
      $("editDetails").open = false;
    }
    if (!live) $("result").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function mount() {
    redrawZoom = mountSheetViewer();
    history();
    $("record").onclick = () => {
      if (!authorized()) return;
      if (!state.last || !state.cloudFresh)
        return alert("Cần đồng bộ đáp án và cập nhật điểm trước khi lưu.");
      if (state.records.some((x) => x.time === state.last.time))
        return alert("Kết quả đã được lưu.");
      state.last.student = $("student").value.trim();
      let next = appendRecord(state.records, state.last);
      if (saveLocal(hist, next)) {
        state.records = next;
        history();
        $("record").disabled = true;
        setStatus($("guide"), "Đã lưu kết quả bài vừa chấm.", "ok");
      }
    };
    $("csv").onclick = () => {
      if (!authorized()) return;
      let cell = (x) =>
        '"' +
        String(x ?? "")
          .replace(/^[=+@-]/, "'$&")
          .replaceAll('"', '""') +
        '"';
      let rows = [
        [
          "Thời gian",
          "Họ tên / số phách",
          "Môn",
          "Khối",
          "Mã đề",
          "Phần I",
          "Phần II",
          "Phần III",
          "Tổng điểm",
          "Thang điểm",
          "Trạng thái",
          "Cảnh báo còn lại",
        ],
        ...state.records.map((r) => [
          r.time,
          r.student,
          r.subject || profile(r.exam || r.grade).subject,
          r.grade,
          r.code,
          ...["i", "ii", "iii"].map((part, i) => {
            const count =
              r.counts?.[i] ??
              r.answers?.[part]?.length ??
              profile(r.exam || r.grade)["n" + part.toUpperCase()];
            return count === 0 ? "" : fmt(r.p?.[i] ?? 0);
          }),
          fmt(r.total),
          r.scale || "7",
          r.review === "partial"
            ? "Đã soát một phần"
            : r.review === "manual"
              ? r.source === "Nhập thủ công"
                ? "Nhập thủ công"
                : "Đã kiểm tra"
              : r.review === "auto"
                ? "Chấm tự động"
                : "",
          (r.warnings || []).join(" | "),
        ]),
      ];
      download(
        "ket_qua_cham_bai.csv",
        "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n"),
        "text/csv;charset=utf-8",
      );
    };
    $("printBtn").onclick = () => {
      let d = $("scoreDetail");
      if (d) d.open = true;
      window.print();
    };
    $("mark").onclick = () => {
      if (!authorized() && !state.exercise && !state.recognized) return;
      if (!state.bank[id()]) return alert("Hãy chọn mã đề đã lưu đáp án.");
      let a = read("a");
      if (a.iii.some((x) => x && !validShort(x)))
        return alert("Có câu trả lời ngắn chưa phải số hợp lệ.");
      state.reviewPending = false;
      state.teacherReviewed = true;
      showFlags([]);
      $("qualityText").textContent = "";
      renderGrade(a, false);
      setStatus($("guide"), "Đã xác nhận và chấm điểm.", "ok");
      $("result").scrollIntoView({ behavior: "smooth", block: "start" });
      if (state.learnEnabled && state.recognized && state.latestFrame)
        app.labels.openLabelReview(false);
    };
    $("answers").addEventListener("change", (event) => {
      let a = read("a");
      if (a.iii.some((x) => x && !validShort(x))) {
        state.reviewPending = !!state.recognized;
        state.last = null;
        $("record").disabled = true;
        paintCorrections(a, null);
        $("report").textContent = "Đáp án số chưa hợp lệ.";
        return;
      }
      if (state.recognized) {
        state.reviewPending = true;
        // An edit invalidates only the touched question, never other reviews.
        const field = event.target.name || event.target.id || "";
        const match = /^a(iii|ii|i)([0-9]+)$/.exec(field);
        const done = (state.recognized.reviewed21 ||= {});
        if (state.teacherReviewed)
          for (const item of reviewGroups21(state.recognized.flags))
            done[item.key] = a[item.field][item.index];
        if (match) delete done[match[1] + "-" + match[2]];
        state.teacherReviewed = false;
        showFlags(pending21());

        setStatus($("guide"), "Đã sửa đáp án · Bấm Cập nhật điểm.", "warn");
      }
      renderGrade(a, state.reviewPending);
    });
    $("student").oninput = () => {
      if (state.last && !state.records.some((r) => r.time === state.last.time))
        state.last.student = $("student").value.trim();
    };
  }

  return {
    mount,
    renderGrade,
    resetCurrent,
    showFlags,
    showPreview,
    applyResult,
    finishAutoResult,
    partIIHtml,
  };
}
