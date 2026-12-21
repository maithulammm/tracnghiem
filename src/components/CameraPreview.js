import { authorized } from "../services/admin.js";
import { pointInVideo, transformPoint } from "../services/motion.js";
import { dimensions } from "../services/omr-client.js";
import { state } from "../state/store.js";
import { id } from "../utils/dom.js";
import { validEntry } from "../utils/validation.js";
import { calculate, correctionCells, uncertainCell } from "../services/grading.js";
import { drawSheetScores } from "../services/sheet-scores.js";

export function paintSnapshot(snap, src, rotation, video) {
  const [vw, vh] = dimensions(video);
  const w0 = vw || (rotation ? 1024 : 768),
    h0 = vh || (rotation ? 768 : 1024);
  const k = Math.min(1, 1400 / Math.max(w0, h0)),
    w = Math.max(1, Math.round(w0 * k)),
    h = Math.max(1, Math.round(h0 * k));
  snap.width = w;
  snap.height = h;
  const ctx = snap.getContext("2d");
  if (rotation === 90) {
    ctx.translate(0, h);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(src, 0, 0, h, w);
  } else if (rotation === -90) {
    ctx.translate(w, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(src, 0, 0, h, w);
  } else ctx.drawImage(src, 0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
export function drawOverlay(video, overlay, tr, T) {
  let vw = video.videoWidth,
    vh = video.videoHeight;
  if (!vw || !vh) return;
  let k = Math.min(1, 1000 / Math.max(vw, vh)),
    w = Math.round(vw * k),
    h = Math.round(vh * k);
  if (overlay.width !== w || overlay.height !== h) {
    overlay.width = w;
    overlay.height = h;
  }
  let ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  let d = tr.d,
    entry = state.bank[id()];
  const project = (x, y) => {
    let [u, v] = transformPoint(T, x / 2, y / 2);
    return pointInVideo(u * 2, v * 2, tr.rotation, w, h);
  };
  let outline = d.outline?.map((p) => project(...p));
  if (outline?.length === 4) {
    ctx.beginPath();
    outline.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    ctx.closePath();
    ctx.strokeStyle = "#22e6a0";
    ctx.lineWidth = Math.max(2, w / 330);
    ctx.stroke();
  }
  const circle = (c, color, correct = false) => {
    let [x, y] = project(c.x, c.y),
      r = Math.max(7, c.r * (correct ? 1.85 : 1.7)),
      [xx, xy] = project(c.x + r, c.y),
      [yx, yy] = project(c.x, c.y + r);
    ctx.beginPath();
    ctx.ellipse(
      x,
      y,
      Math.max(3, Math.hypot(xx - x, xy - y)),
      Math.max(3, Math.hypot(yx - x, yy - y)),
      Math.atan2(xy - y, xx - x),
      0,
      Math.PI * 2,
    );
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(correct ? 2.5 : 1.8, w / (correct ? 250 : 340));
    ctx.stroke();
  };
  for (let c of d.selected || []) circle(c, c.uncertain ? "#ffad19" : "#16df72");
  if (state.cloudFresh && validEntry(entry, state.exam)) {
    if (authorized() || state.exercise)
      for (let c of correctionCells(d.a, entry.answers, d.cells || [], state.exam))
        if (!uncertainCell(c, d.flags)) circle(c, "#ff1938", true);
    drawSheetScores(ctx, d.scoreAnchors, calculate(d.a, entry.answers, state.exam), project);
  }
  return true;
}
