import { state } from "../state/store.js";
import { cancelJob, normalizeFrame, orientations, runWorker } from "../services/omr-client.js";
import { $, setStatus } from "../utils/dom.js";

export function createScanPanel(app) {
  async function scanImage(src, { live = false, onProgress = () => {} } = {}) {
    let gen = ++state.scanGeneration;
    cancelJob();
    state.originalSource = src;
    app.results.resetCurrent();
    $("report").textContent = "Đang xử lý ảnh…";
    $("rescan").disabled = true;
    setStatus($("guide"), "Đang chuẩn bị ảnh.");
    let lastError = null,
      frame = null;
    try {
      for (let rot of orientations(src)) {
        if (gen !== state.scanGeneration) return;
        frame = normalizeFrame(src, rot);
        app.results.showPreview(frame);
        $("rescan").disabled = true;
        try {
          let d = await runWorker(frame, {
            onProgress: (m) => {
              if (gen === state.scanGeneration) {
                setStatus($("guide"), m);
                onProgress(m);
              }
            },
          });
          if (gen !== state.scanGeneration) return;
          app.results.applyResult(d, frame, { live });
          return { d, frame, rot };
        } catch (e) {
          lastError = e;
          if (gen !== state.scanGeneration) return;
          if (/vượt giới hạn|Web Worker|Bộ xử lý ảnh gặp lỗi/.test(e.message)) break;
        }
      }
      throw lastError || new Error("Không nhận dạng được ảnh.");
    } catch (e) {
      if (gen !== state.scanGeneration) return;
      state.recognized = null;
      state.reviewPending = false;
      state.last = null;
      $("report").textContent = "Chưa có điểm – chưa định vị được phiếu đáng tin cậy.";
      $("record").disabled = true;
      $("qualityText").textContent = "";
      setStatus($("guide"), e.message, "warn");
      $("previewDetails").open = !!frame;
    } finally {
      if (gen === state.scanGeneration) $("rescan").disabled = !state.originalSource;
    }
  }
  function loadPhoto(f) {
    if (!f) return;
    let request = ++state.scanGeneration;
    cancelJob();
    app.results.resetCurrent({ dropImage: true });
    setStatus($("guide"), "Đang đọc ảnh…");
    let url = URL.createObjectURL(f),
      im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      if (request !== state.scanGeneration) return;
      scanImage(im);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      if (request !== state.scanGeneration) return;
      setStatus($("guide"), "Không đọc được ảnh. Hãy dùng camera hoặc ảnh JPEG/PNG.", "warn");
    };
    im.src = url;
  }

  function mount() {
    $("galleryBtn").onclick = () => {
      $("gallery").value = "";
      $("gallery").click();
    };
    $("gallery").onchange = $("photo").onchange = (e) => {
      let f = e.target.files[0];
      if (f) loadPhoto(f);
    };
    $("rescan").onclick = () => {
      if (state.originalSource) scanImage(state.originalSource);
    };
    $("clear").onclick = () => {
      state.scanGeneration++;
      cancelJob();
      app.results.resetCurrent({ dropImage: true, dropStudent: true });
      setStatus($("guide"), "Sẵn sàng scan bài tiếp theo.");
      $("scanSection").scrollIntoView({ behavior: "smooth", block: "start" });
    };
  }

  return { mount, scanImage };
}
