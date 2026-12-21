import { paperId } from "../data/exercise-layout.js";
import { state } from "../state/store.js";
import { profile } from "../data/exams.js";

let reusableWorker = null;
function cancelJob(reason = "Đã hủy lần quét.") {
  if (state.workerJob) {
    let j = state.workerJob;
    state.workerJob = null;
    clearTimeout(j.timer);
    j.worker.terminate();
    if (reusableWorker === j.worker) reusableWorker = null;
    j.reject(new Error(reason));
  }
}
function runWorker(
  frame,
  { kind = "photo", fast = false, modeHint = 0, onProgress = () => {} } = {},
) {
  cancelJob();
  return new Promise((resolve, reject) => {
    if (!window.Worker) {
      reject(
        new Error(
          "Trình duyệt không hỗ trợ xử lý ảnh nền (Web Worker). Hãy dùng Safari hoặc Chrome mới.",
        ),
      );
      return;
    }
    let worker;
    try {
      worker =
        reusableWorker ||
        (reusableWorker = new Worker(new URL("../worker/omr.worker.js", import.meta.url), {
          type: "module",
        }));
    } catch (e) {
      reject(new Error("Không mở được bộ xử lý ảnh tại thiết bị. Kiểm tra quyền chạy Web Worker."));
      return;
    }
    const job = { worker, reject, kind, timer: null };
    state.workerJob = job;
    function finish(ok, value) {
      if (state.workerJob !== job) return;
      state.workerJob = null;
      clearTimeout(job.timer);
      if (!ok && value instanceof Error) {
        worker.terminate();
        if (reusableWorker === worker) reusableWorker = null;
      }
      ok ? resolve(value) : reject(value instanceof Error ? value : new Error(value));
    }
    job.timer = setTimeout(
      () =>
        finish(
          false,
          new Error("Đã dừng lần quét vì vượt giới hạn xử lý. Chụp gần hơn, đủ sáng và thử lại."),
        ),
      fast ? 9500 : 18000,
    );
    worker.onmessage = (e) => {
      let d = e.data;
      if (d.type === "progress") {
        if (state.workerJob === job) onProgress(d.message);
        return;
      }
      if (d.type === "done") finish(true, d.result);
      else if (d.type === "error") finish(false, d.message);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      finish(
        false,
        new Error("Bộ xử lý ảnh gặp lỗi: " + (e.message || "không thể chạy Web Worker")),
      );
    };
    worker.onmessageerror = () =>
      finish(false, new Error("Không đọc được dữ liệu ảnh từ bộ xử lý."));
    try {
      let pixels = frame
        .getContext("2d", { willReadFrequently: true })
        .getImageData(0, 0, 768, 1024).data;
      worker.postMessage(
        {
          rgba: pixels.buffer,
          fast,
          modeHint,
          paper: (
            state.exercise ? state.exercise.type === "tn" : profile(state.exam).grade === "12"
          )
            ? "tn"
            : state.exercise?.type === "print"
              ? paperId(state.exercise)
              : null,
          nI: profile(state.exam).nI,
          nII: profile(state.exam).nII,
          nIII: profile(state.exam).nIII,
        },
        [pixels.buffer],
      );
    } catch (e) {
      finish(false, e);
    }
  });
}
function dimensions(src) {
  return [
    src.videoWidth || src.naturalWidth || src.width,
    src.videoHeight || src.naturalHeight || src.height,
  ];
}
// An uploaded image can retain much finer pencil strokes than the OMR frame.
// Associate it only with the frame made from that exact photo, never a live video.
const photos = new WeakMap();
export function drawReviewCrop(ctx, frame, left, top, width, height) {
  const photo = photos.get(frame);
  const sx = photo ? photo.naturalWidth / frame.width : 1;
  const sy = photo ? photo.naturalHeight / frame.height : 1;
  ctx.drawImage(
    photo || frame,
    left * sx,
    top * sy,
    width * sx,
    height * sy,
    0,
    0,
    ctx.canvas.width,
    ctx.canvas.height,
  );
}
function normalizeFrame(src, rotation = 0) {
  let c = document.createElement("canvas");
  c.width = 768;
  c.height = 1024;
  let g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  if (rotation === 90) {
    g.translate(768, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(src, 0, 0, 1024, 768);
  } else if (rotation === -90) {
    g.translate(0, 1024);
    g.rotate(-Math.PI / 2);
    g.drawImage(src, 0, 0, 1024, 768);
  } else g.drawImage(src, 0, 0, 768, 1024);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!rotation && src.naturalWidth > c.width && src.naturalHeight > c.height) photos.set(c, src);
  return c;
}
function orientations(src) {
  let [w, h] = dimensions(src);
  return w > h * 1.12 ? [90, -90, 0] : [0];
}

function disposeWorker() {
  cancelJob();
  reusableWorker?.terminate();
  reusableWorker = null;
}
export { cancelJob, orientations, normalizeFrame, runWorker, dimensions, disposeWorker };
