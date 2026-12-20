import { $ } from "../utils/dom.js";
import { state } from "../state/store.js";

// Keep the scan buffer and the teacher's annotated canvas separate.
export function mountSheetViewer() {
  const dialog = $("sheetDialog"),
    zoom = $("zoomCanvas"),
    view = dialog.querySelector(".sheet-scroll");
  const canvas = $("canvas");
  function redraw() {
    if (!dialog.open) return;
    zoom.width = canvas.width;
    zoom.height = canvas.height;
    zoom.getContext("2d").drawImage(canvas, 0, 0);
  }
  function size(fit) {
    view.classList.toggle("fit", fit);
    $("zoomToggle").textContent = fit ? "Phóng to" : "Thu nhỏ";
    zoom.style.width = "";
    if (fit) return;
    const anchors = state.recognized?.scoreAnchors;
    if (!anchors?.length) return;
    // Include the printed section names to the left of the red totals.
    const bounds = anchors.flatMap(({ question, points: [p, h, v] }) => {
      const left = question === null ? -4.8 : -1.4;
      return [
        [left, -2],
        [left, 2],
        [2, -2],
        [2, 2],
      ].map(([dx, dy]) => p.map((value, k) => value + (h[k] - value) * dx + (v[k] - value) * dy));
    });
    const xs = bounds.map((p) => p[0]),
      ys = bounds.map((p) => p[1]);
    const left = Math.min(...xs),
      right = Math.max(...xs);
    const scale = Math.min(
      3,
      view.clientWidth / (right - left),
      view.clientHeight / (Math.max(...ys) - Math.min(...ys)),
    );
    zoom.style.width = Math.max(view.clientWidth, Math.round(canvas.width * scale)) + "px";
    const ratio = zoom.clientWidth / canvas.width;
    view.scrollLeft = Math.max(0, ((left + right) * ratio) / 2 - view.clientWidth / 2);
    view.scrollTop = Math.max(0, Math.min(...ys) * ratio);
  }
  function open() {
    if (canvas.hidden) return;
    dialog.showModal();
    redraw();
    size(false);
  }
  $("enlarge").onclick = $("liveEnlarge").onclick = open;
  $("zoomClose").onclick = () => dialog.close();
  $("zoomToggle").onclick = () => size(!view.classList.contains("fit"));
  dialog.addEventListener("close", () => {
    zoom.width = zoom.height = 1;
  });
  $("savePhoto").onclick = () => {
    if (canvas.hidden || $("savePhoto").disabled) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "phieu-cham-" + Date.now() + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }, "image/png");
  };
  return redraw;
}
