import { selectors } from "./ExamPicker.js";
import { drawOverlay, paintSnapshot } from "./CameraPreview.js";
import { $, fmt, id, setStatus } from "../utils/dom.js";
import { state } from "../state/store.js";
import { cancelJob, normalizeFrame, orientations, runWorker } from "../services/omr-client.js";
import { validEntry } from "../utils/validation.js";
import { hasUnreviewedFlags, pending21, reviewGroups21 } from "../services/review.js";
import { aligned, advanceCandidate, captureAdvice } from "../services/capture-quality.js";
import { frameChanged, makeTrack, matchMotion, signature, toSmall } from "../services/motion.js";
import { calculate } from "../services/grading.js";
import { form, read } from "./AnswerForm.js";
import { profile, scale } from "../data/exams.js";

export function createCameraScanner(app) {
  // Live tracking: the real video remains visible. The worker verifies marks on new frames;
  // a lightweight patch tracker estimates movement between verified frames. No stale marks on lost tracking.
  const video = $("liveVideo"),
    overlay = $("liveAnnotated"),
    overlayCtx = overlay.getContext("2d");
  let stream = null,
    cameraRun = 0,
    liveTimer = null,
    liveAttempt = 0,
    liveBusy = false,
    liveHeld = false,
    heldDraft = null,
    liveFailures = 0;
  let previousRotation = 0,
    opening = false;
  let previousSignature = null,
    waitForChange = false,
    liveCandidate = null,
    track = null,
    trackingTimer = null,
    trackingOK = false,
    liveActive = false,
    liveRevision = 0,
    liveFrozen = false,
    committedRotation = 0,
    lastVideoTime = -1;

  function setShutter(visible, busy = false) {
    $("captureBtn").hidden = !visible;
    $("captureBtn").disabled = !visible || busy;
  }
  function streamLive() {
    return !!stream?.getVideoTracks().some((t) => t.readyState === "live");
  }
  function freezeForReview() {
    if (!cameraPanelOpen() || !liveHeld || liveFrozen) return;
    liveRevision++;
    if (state.workerJob?.kind === "live") cancelJob();
    liveBusy = false;
    freezeLive(committedRotation, { manual: true });
  }
  function refreshStill(msg, kind) {
    if (!cameraPanelOpen() || !liveFrozen || !state.recognized) return;
    displayStill($("canvas"), committedRotation, stillSource);
    refreshLiveResult();
    if (msg) camStatus(msg, kind);
  }
  function finishHeld() {
    if (heldDraft && !liveFrozen && heldDraft === state.recognized && state.reviewPending)
      app.results.finishAutoResult();
    heldDraft = null;
  }
  function cameraPanelOpen() {
    return liveActive;
  }
  function camStatus(text, kind = "") {
    if (
      $("cameraStatus").textContent !== text ||
      $("cameraStatus").className !== "status" + (kind ? " " + kind : "")
    )
      setStatus($("cameraStatus"), text, kind);
  }
  function syncLiveSelectors() {
    selectors("liveSubject", "liveGrade", $("grade").value);
    $("liveSlot").replaceChildren(...Array.from($("slot").options, (o) => o.cloneNode(true)));
    $("liveSlot").value = $("slot").value;
    app.exam.renderCodeTiles("liveSlot", "liveSlotTiles");
  }
  function hideOverlay() {
    const wasTracking = trackingOK;
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
    $("liveWrap").classList.remove("tracked");
    trackingOK = false;
    $("liveSave").disabled = true;
    if (wasTracking && liveHeld && liveActive)
      camStatus("Đã giữ kết quả; đang tìm lại phiếu.", "warn");
  }
  let stillBusy = false,
    stillSource = null;
  function resetSnapshot() {
    liveFrozen = false;
    stillBusy = false;
    stillSource = null;
    $("liveWrap").classList.remove("live-frozen");
    $("liveSnapshot").hidden = true;
    $("liveEnlarge").hidden = true;
    $("cameraSelect").disabled = false;
    $("captureBtn").textContent = "Chụp ảnh";
  }
  function clearLive() {
    lastVideoTime = -1;
    resetSnapshot();
    heldDraft = null;
    liveHeld = false;
    liveCandidate = null;

    track = null;
    hideOverlay();
    $("liveScore").hidden = true;
    $("liveLegend").hidden = true;
    $("liveNext").disabled = true;
    $("liveReview").hidden = true;
    $("liveReview").textContent = "Kiểm tra";
    $("liveReview").classList.remove("has-flags");
    setShutter(!!stream);
    clearTimeout(trackingTimer);
    if (stream && cameraPanelOpen() && !document.hidden) trackTick(cameraRun);
  }
  function canAutoCapture(d) {
    return !!(
      d &&
      aligned(d.quality) &&
      d.flags.length === 0 &&
      !(d.selected || []).some((c) => c.uncertain)
    );
  }
  function canSaveLive() {
    return !!(liveHeld && state.last && !state.reviewPending && state.cloudFresh && liveFrozen);
  }
  function displayStill(src, rotation = 0, original = null) {
    const snap = $("liveSnapshot");
    paintSnapshot(snap, src, rotation, original || video);
    liveFrozen = true;
    liveCandidate = null;
    clearTimeout(liveTimer);
    clearTimeout(trackingTimer);
    liveTimer = trackingTimer = null;
    $("liveWrap").classList.add("live-frozen");
    snap.hidden = false;
    $("liveEnlarge").hidden = !state.recognized || stillBusy;
    $("cameraSelect").disabled = true;
  }
  function freezeLive(rotation, { manual = false } = {}) {
    if (
      liveFrozen ||
      !state.recognized ||
      !state.latestFrame ||
      !liveHeld ||
      (!manual && !canAutoCapture(state.recognized))
    )
      return false;
    // Use the exact analyzed frame with its own annotations, never a newer frame.
    heldDraft = null;
    app.results.finishAutoResult();
    displayStill($("canvas"), rotation);
    $("liveLegend").hidden = false;
    $("captureBtn").textContent = "Chụp lại";
    refreshLiveResult();
    let ready = state.cloudFresh && validEntry(state.bank[id()], $("grade").value);
    camStatus(
      !ready
        ? "Đã giữ ảnh · Chọn đáp án chuẩn để chấm."
        : hasUnreviewedFlags()
          ? "Đã chấm tự động · Có ô cam, kiểm tra nếu cần."
          : manual
            ? "Đã chụp · Đã chấm tự động."
            : "Đã tự chụp · Đã chấm tự động.",
      hasUnreviewedFlags() || !ready ? "warn" : "ok",
    );
    return true;
  }
  function stopCamera({ preserveStill = false } = {}) {
    opening = false;
    if (preserveStill) finishHeld();
    if (!preserveStill || !liveFrozen) {
      liveHeld = false;
      heldDraft = null;
    }
    if (!preserveStill || !liveFrozen || stillBusy) resetSnapshot();
    liveCandidate = null;
    cameraRun++;
    liveRevision++;
    clearTimeout(liveTimer);
    clearTimeout(trackingTimer);
    liveTimer = trackingTimer = null;
    liveBusy = false;
    track = null;
    hideOverlay();
    if (state.workerJob?.kind === "live") cancelJob();
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    if (!liveFrozen) setShutter(false);
  }
  function closeCameraPanel() {
    if (!liveActive) return;
    finishHeld();
    liveActive = false;
    stopCamera();
    $("cameraDialog").hidden = true;
    document.body.classList.remove("camera-active");
    if (state.recognized || state.originalSource)
      $("result").scrollIntoView({ block: "start", behavior: "smooth" });
    else
      $("scanSection").scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
  }
  function scheduleLive(run, delay = 110) {
    clearTimeout(liveTimer);
    if (
      run === cameraRun &&
      stream &&
      !liveFrozen &&
      $("autoToggle").checked &&
      cameraPanelOpen() &&
      !document.hidden
    )
      liveTimer = setTimeout(() => tryLive(run), delay);
  }
  function drawLiveOverlay(tr, T) {
    if (!drawOverlay(video, overlay, tr, T)) return;
    trackingOK = true;
    $("liveWrap").classList.add("tracked");
    $("liveLegend").hidden = false;
    $("liveSave").disabled = !canSaveLive();
  }
  function trackTick(run) {
    if (run !== cameraRun || !stream || liveFrozen || !cameraPanelOpen() || document.hidden) return;
    try {
      if (track && video.readyState >= 2) {
        if (
          video.videoWidth !== track.vw ||
          video.videoHeight !== track.vh ||
          performance.now() - track.stamp > 2300
        ) {
          track = null;
          hideOverlay();
        } else {
          let T = matchMotion(track, toSmall(video, track.rotation));
          if (T) {
            track.transform = T;
            drawLiveOverlay(track, T);
          } else {
            hideOverlay();
          }
        }
      } else hideOverlay();
    } catch (e) {
      hideOverlay();
    }
    trackingTimer = setTimeout(() => trackTick(run), liveBusy ? 160 : 95);
  }
  function refreshLiveResult() {
    if (!state.recognized || !liveHeld) return;
    let b = state.bank[id()],
      pending = state.reviewPending || !state.cloudFresh,
      a = read("a");
    if (b && validEntry(b, $("grade").value)) {
      let r = calculate(a, b.answers, $("grade").value);
      $("liveScore").innerHTML =
        `<div class="live-score-line"><strong>${fmt(r.total)}<small> / ${scale(state.exam)}</small></strong><span>${r.p
          .map((p, i) =>
            profile(state.exam)[["nI", "nII", "nIII"][i]]
              ? ["I", "II", "III"][i] + " " + fmt(p)
              : "",
          )
          .filter(Boolean)
          .join(
            " · ",
          )}${pending ? " · Tạm tính" : hasUnreviewedFlags() ? " · Có ô cam" : ""}</span></div>${app.results.partIIHtml(r)}`;
    } else $("liveScore").textContent = "Chưa có đáp án chuẩn";
    $("liveScore").hidden = false;
    $("liveScore").classList.toggle("pending", pending || hasUnreviewedFlags() || !b);
    $("liveNext").disabled = false;
    $("liveSave").disabled = !canSaveLive();
    $("liveReview").hidden = false;
    const has = hasUnreviewedFlags();
    $("liveReview").textContent =
      has && reviewGroups21(pending21()).length ? "Soát ô cam" : "Kiểm tra";
    $("liveReview").classList.toggle("has-flags", has);
  }
  function showCandidate(d, count, need) {
    if (liveHeld) return;
    let b = state.bank[id()];
    $("liveScore").hidden = false;
    $("liveScore").classList.add("pending");
    if (b && validEntry(b, $("grade").value)) {
      let r = calculate(d.a, b.answers, $("grade").value);
      $("liveScore").innerHTML =
        `<div class="live-score-line"><strong>${fmt(r.total)}<small> / ${scale(state.exam)}</small></strong><span>Đang đối chiếu ${count}/${need}</span></div>${app.results.partIIHtml(r)}`;
    } else $("liveScore").textContent = "Chưa có đáp án chuẩn";
  }
  function commitLive(d, frame, rotation = 0) {
    committedRotation = rotation;
    state.scanGeneration++;
    app.results.resetCurrent();
    state.originalSource = frame;
    app.results.applyResult(d, frame, { live: true, committed: false });
    heldDraft = d;
    liveHeld = true;

    liveFailures = 0;
    refreshLiveResult();
  }
  function nextLive(skipPrompt = false) {
    if (
      !skipPrompt &&
      state.last &&
      !state.records.some((r) => r.time === state.last.time) &&
      !confirm("Chuyển bài tiếp mà không lưu kết quả này?")
    )
      return;
    previousRotation = committedRotation;
    previousSignature = state.latestFrame ? signature(state.latestFrame) : null;
    waitForChange = !!previousSignature;
    liveRevision++;
    if (state.workerJob?.kind === "live") cancelJob();
    liveBusy = false;
    state.scanGeneration++;
    app.results.resetCurrent({ dropImage: true, dropStudent: true });
    clearLive();
    liveAttempt = 0;
    liveFailures = 0;
    if (!streamLive() || !video.videoWidth)
      return openCamera($("cameraSelect").value, { preserveWait: true });
    camStatus("Hướng vào phiếu tiếp theo.");
    scheduleLive(cameraRun, 80);
  }
  async function tryLive(run) {
    if (
      run !== cameraRun ||
      !stream ||
      liveFrozen ||
      !$("autoToggle").checked ||
      !cameraPanelOpen() ||
      document.hidden ||
      liveBusy
    )
      return;
    if (video.readyState < 2 || !video.videoWidth) {
      scheduleLive(run, 150);

      return;
    }
    liveBusy = true;
    let rev = liveRevision,
      frame = null;
    try {
      let videoTime = video.currentTime;
      if (Number.isFinite(videoTime) && videoTime === lastVideoTime) return;
      lastVideoTime = videoTime;
      let rots = orientations(video),
        attempt = liveAttempt++,
        rot = liveCandidate?.rot ?? track?.rotation ?? rots[Math.floor(attempt / 2) % rots.length];
      // Compare the same physical orientation even while the decoder cycles through angles.
      if (waitForChange) {
        const comparison = normalizeFrame(video, previousRotation);
        if (!frameChanged(previousSignature, signature(comparison))) {
          camStatus("Đưa phiếu tiếp theo vào camera.");
          return;
        }
        waitForChange = false;
      }
      const capturedAt = performance.now();
      frame = normalizeFrame(video, rot);
      // Fast registration is tried first; a full photo-quality search is periodically
      // used if fast attempts miss the sheet or keep producing warnings.
      let full =
        liveFailures >= 1 ||
        (!liveCandidate && attempt % 3 === 2) ||
        (liveCandidate?.d.flags.length > 0 && attempt % 2 === 1);
      camStatus(full ? "Đang nhận dạng kỹ…" : "Đang đọc ô tô…");
      let d = await runWorker(frame, {
        kind: "live",
        fast: !full,
        modeHint: [0, 2, -0.12, 0.12][Math.floor(attempt / Math.max(1, rots.length)) % 4],
      });
      if (run !== cameraRun || rev !== liveRevision || !$("autoToggle").checked) return;
      if (!aligned(d.quality)) {
        liveFailures++;
        liveCandidate = null;
        track = null;
        hideOverlay();
        camStatus(captureAdvice(d), "warn");
        return;
      }
      liveFailures = 0;
      // Tracking is optional for live overlays. Never reject a verified captured frame
      // because the phone moved during processing or patch tracking is weak.
      try {
        let freshTrack = makeTrack(d, frame, rot, video);
        track = freshTrack;
        let T = freshTrack && matchMotion(freshTrack, toSmall(video, rot));
        if (T) {
          track.transform = T;
          drawLiveOverlay(track, T);
        } else hideOverlay();
      } catch (e) {
        track = null;
        hideOverlay();
      }

      liveCandidate = advanceCandidate(liveCandidate, {
        examId: id(),
        d,
        frame,
        rot,
        videoTime,
        now: capturedAt,
      });
      const { best, need } = liveCandidate;
      if (liveCandidate.count >= need) {
        if (state.recognized !== best.d) commitLive(best.d, best.frame, rot);
        if (canAutoCapture(best.d) && freezeLive(rot)) return;
        camStatus(
          captureAdvice(d) || "Còn ô cam · Tiếp tục quét hoặc bấm Chụp ảnh để kiểm tra.",
          "warn",
        );
      } else if (liveHeld) {
        refreshLiveResult();
        camStatus(captureAdvice(d) || "Đang làm rõ ô cam…", "warn");
      } else {
        showCandidate(d, liveCandidate.count, need);
        camStatus(
          captureAdvice(d) || "Đối chiếu " + liveCandidate.count + "/" + need + " khung hình…",
          "warn",
        );
      }
    } catch (e) {
      if (run !== cameraRun || rev !== liveRevision) return;
      liveFailures++;
      liveCandidate = null;
      if (!track || performance.now() - track.stamp > 1600) {
        track = null;
        hideOverlay();
      }
      camStatus(
        state.exercise?.type === "print" ? e.message : "Đang tìm phiếu · Giữ đủ ba phần.",
        "warn",
      );
    } finally {
      if (run === cameraRun && rev === liveRevision) {
        liveBusy = false;
        scheduleLive(run, liveFailures ? 130 : 70);
      }
    }
  }
  async function openCamera(device, { preserveWait = false } = {}) {
    finishHeld();
    stopCamera();
    clearLive();
    opening = true;
    if (!preserveWait) waitForChange = false;
    let run = cameraRun;
    liveAttempt = 0;
    liveFailures = 0;
    camStatus("Đang mở camera…");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("HTTPS");
      let constraint = device
        ? {
            deviceId: { exact: device },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          }
        : {
            facingMode: { ideal: "environment" },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          };
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.controls = false;
      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "");
      let st = await navigator.mediaDevices.getUserMedia({
        video: constraint,
        audio: false,
      });
      if (run !== cameraRun) {
        st.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = st;
      video.srcObject = st;
      await video.play();
      if (run !== cameraRun) return;
      opening = false;
      setShutter(true);
      camStatus("Hướng camera vào phiếu.", "ok");
      scheduleLive(run, 80);
      trackTick(run);
      try {
        let t = st.getVideoTracks()[0],
          caps = t.getCapabilities?.();
        if (caps?.focusMode?.includes("continuous"))
          t.applyConstraints({
            advanced: [{ focusMode: "continuous" }],
          }).catch(() => {});
      } catch {}
      try {
        let devices = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === "videoinput",
        );
        if (run !== cameraRun) return;
        let selected = st.getVideoTracks()[0]?.getSettings().deviceId;
        $("cameraSelect").replaceChildren(
          ...devices.map((d, i) => new Option(d.label || "Camera " + (i + 1), d.deviceId)),
        );
        if (selected) $("cameraSelect").value = selected;
      } catch {}
    } catch (e) {
      if (run !== cameraRun) return;
      stopCamera();
      camStatus(
        "Không mở được camera trực tiếp. Kiểm tra quyền camera hoặc dùng Chụp ảnh máy.",
        "warn",
      );
    }
  }
  function selectionChanged() {
    if (liveFrozen) {
      if (stillBusy) return;
      if (state.recognized) {
        app.results.renderGrade(read("a"), state.reviewPending);
        displayStill($("canvas"), committedRotation, stillSource);
        refreshLiveResult();
        let ready = state.cloudFresh && validEntry(state.bank[id()], $("grade").value);
        camStatus(
          !ready
            ? "Đã giữ ảnh · Chưa có đáp án chuẩn."
            : state.reviewPending
              ? "Đã sửa đáp án · Cập nhật điểm."
              : hasUnreviewedFlags()
                ? "Đã chấm theo mã đề mới · Có ô cam."
                : "Đã giữ ảnh · Đã chấm theo mã đề mới.",
          state.reviewPending || hasUnreviewedFlags() || !ready ? "warn" : "ok",
        );
      }
      return;
    }
    liveRevision++;
    if (state.workerJob?.kind === "live") cancelJob();
    liveBusy = false;
    track = null;
    hideOverlay();
    liveCandidate = null;
    liveHeld = false;

    app.results.resetCurrent({ dropImage: true });
    clearLive();
    scheduleLive(cameraRun, 80);
  }
  async function takeLivePhoto() {
    if (stillBusy || !stream || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      camStatus("Camera chưa sẵn sàng.", "warn");
      return;
    }
    // Copy the sensor frame synchronously at the shutter press, not an older
    // recognition result. This canvas is the same source passed to scanImage.
    let raw = document.createElement("canvas");
    raw.width = video.videoWidth;
    raw.height = video.videoHeight;
    try {
      raw.getContext("2d").drawImage(video, 0, 0, raw.width, raw.height);
    } catch (e) {
      camStatus("Chưa lấy được ảnh camera. Hãy thử lại.", "warn");
      return;
    }
    liveRevision++;
    let rev = liveRevision,
      run = cameraRun;
    clearTimeout(liveTimer);
    clearTimeout(trackingTimer);
    cancelJob();
    liveBusy = false;
    clearLive();
    waitForChange = false;
    stillSource = raw;
    stillBusy = true;
    displayStill(raw, 0, raw);
    setShutter(true, true);
    $("captureBtn").textContent = "Đang chấm…";
    $("liveScore").hidden = true;
    $("liveNext").disabled = true;
    $("liveReview").hidden = true;
    $("liveSave").disabled = true;
    camStatus("Đã giữ ảnh · Đang xử lý ảnh tĩnh…");
    let result = await app.scan.scanImage(raw, {
      live: true,
      onProgress: (m) => {
        if (run === cameraRun && rev === liveRevision && liveFrozen) camStatus("Đã giữ ảnh · " + m);
      },
    });
    if (run !== cameraRun || rev !== liveRevision || !cameraPanelOpen() || !liveFrozen) return;
    stillBusy = false;
    setShutter(true);
    $("captureBtn").textContent = "Chụp lại";
    $("liveNext").disabled = false;
    $("liveReview").hidden = false;
    if (!result) {
      // The captured image remains visible and originalSource is available for
      // retry from the main screen. No stale score or auto-restart.
      $("liveSave").disabled = true;
      $("liveLegend").hidden = true;
      camStatus(
        state.exercise?.type === "print"
          ? $("guide").textContent
          : "Đã giữ ảnh · Chưa đọc được phiếu. Xem chi tiết hoặc chụp lại.",
        "warn",
      );
      return;
    }
    committedRotation = result.rot;
    liveHeld = true;

    displayStill($("canvas"), result.rot, raw);
    $("liveLegend").hidden = false;
    refreshLiveResult();
    const ready = state.cloudFresh && validEntry(state.bank[id()], $("grade").value);
    camStatus(
      !ready
        ? "Đã giữ ảnh · Chưa có đáp án chuẩn."
        : hasUnreviewedFlags()
          ? "Đã chấm tự động · Có ô cam, kiểm tra nếu cần."
          : "Đã giữ ảnh · Đã chấm tự động.",
      hasUnreviewedFlags() || !ready ? "warn" : "ok",
    );
  }

  function mount() {
    video.addEventListener("webkitbeginfullscreen", () => {
      try {
        video.webkitExitFullscreen?.();
      } catch {}
    });
    $("cameraBtn").onclick = () => {
      state.scanGeneration++;
      cancelJob();
      syncLiveSelectors();
      liveActive = true;
      document.body.classList.add("camera-active");
      $("cameraDialog").hidden = false;
      window.scrollTo(0, 0);
      openCamera();
    };
    $("cameraSelect").onchange = () => {
      if (liveFrozen) {
        camStatus("Bấm Chụp lại trước khi đổi camera.", "warn");
        return;
      }
      openCamera($("cameraSelect").value);
    };
    $("closeCamera").onclick = closeCameraPanel;
    $("liveSubject").onchange = () => {
      selectors("liveSubject", "liveGrade", null, false, $("liveSubject").value);
      $("liveGrade").onchange();
    };
    $("liveGrade").onchange = () => {
      liveRevision++;
      state.scanGeneration++;
      cancelJob();
      liveBusy = false;
      app.results.resetCurrent({ dropImage: true });
      clearLive();
      selectors("subject", "grade", $("liveGrade").value);
      form("answers", "a");
      app.exam.populateSlots("0");
      app.exam.updateSelection(true);
      syncLiveSelectors();
      app.keys.refreshCloud();
      scheduleLive(cameraRun, 80);
    };
    $("liveSlot").onchange = () => {
      $("slot").value = $("liveSlot").value;
      app.exam.updateSelection(true);
      app.exam.renderCodeTiles("liveSlot", "liveSlotTiles");
      app.keys.refreshCloud();
      selectionChanged();
    };
    $("autoToggle").onchange = () => {
      clearTimeout(liveTimer);
      if (liveFrozen) return;
      if ($("autoToggle").checked) {
        scheduleLive(cameraRun, 80);
      } else {
        liveRevision++;
        if (state.workerJob?.kind === "live") cancelJob();
        liveBusy = false;
        track = null;
        hideOverlay();
        liveCandidate = null;
        camStatus("Tự quét đã tắt.", "ok");
      }
    };
    $("nativeBtn").onclick = () => {
      closeCameraPanel();
      $("photo").value = "";
      $("photo").click();
    };
    $("captureBtn").onclick = () => {
      if (stillBusy || opening) return;
      if (liveFrozen) {
        if (
          state.last &&
          !state.records.some((r) => r.time === state.last.time) &&
          !confirm("Chụp lại bài hiện tại?")
        )
          return;
        liveRevision++;
        state.scanGeneration++;
        cancelJob();
        app.results.resetCurrent({ dropImage: true });
        clearLive();
        waitForChange = false;
        liveAttempt = 0;
        liveFailures = 0;
        if (!streamLive() || !video.videoWidth) return openCamera($("cameraSelect").value);
        camStatus("Hướng camera vào phiếu rồi bấm Chụp ảnh.");
        scheduleLive(cameraRun, 80);
        return;
      }
      if (!streamLive()) return openCamera($("cameraSelect").value);
      takeLivePhoto();
    };
    $("liveNext").onclick = () => nextLive();
    $("liveSave").onclick = () => {
      if (!canSaveLive()) return;
      let time = state.last.time;
      $("record").click();
      if (state.records.some((r) => r.time === time)) nextLive(true);
    };
    $("liveReview").onclick = () => {
      if (state.recognized && hasUnreviewedFlags()) app.review.openReview21();
      else app.review.fullReview21();
    };
    document.addEventListener("visibilitychange", () => {
      if (liveFrozen) return;
      if (document.hidden && cameraPanelOpen()) {
        liveRevision++;
        clearTimeout(liveTimer);
        clearTimeout(trackingTimer);
        liveCandidate = null;
        if (state.workerJob?.kind === "live") cancelJob();
        liveBusy = false;
        track = null;
        hideOverlay();
      } else if (cameraPanelOpen() && !opening) {
        if (!streamLive()) {
          openCamera($("cameraSelect").value, { preserveWait: true });
          return;
        }
        if (video.paused) video.play().catch(() => camStatus("Hãy mở lại camera.", "warn"));
        scheduleLive(cameraRun, 80);
        clearTimeout(trackingTimer);
        trackTick(cameraRun);
      }
    });
    window.addEventListener("pageshow", (e) => {
      if (
        e.persisted &&
        cameraPanelOpen() &&
        !liveFrozen &&
        !opening &&
        !document.hidden &&
        !streamLive()
      )
        openCamera($("cameraSelect").value, { preserveWait: true });
    });
  }

  return {
    mount,
    cameraPanelOpen,
    syncLiveSelectors,
    refreshStill,
    closeCameraPanel,
    freezeForReview,
    stopCamera,
  };
}
