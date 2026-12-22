// Only compare answers and physical cells. Pixel coordinates move with the camera.
export function answerSignature(d, examId) {
  const uncertain = d.selected
    .filter((c) => c.uncertain)
    .map((c) => [c.grid, c.row, c.col])
    .sort();
  return JSON.stringify([examId, d.a, d.flags.slice().sort(), d.columns22, uncertain]);
}

function samePosition(a, b) {
  if (a.outline?.length !== 4 || b.outline?.length !== 4) return false;
  return a.outline.every(([x, y], i) => Math.hypot(x - b.outline[i][0], y - b.outline[i][1]) < 60);
}

export function aligned(q) {
  return !!q && q.inliers >= (q.compact ? 156 : q.tn ? 213 : q.exercise ? 9 : 34);
}
function weakAlignment(q) {
  return (
    q.inliers < (q.compact ? 220 : q.tn ? 300 : q.exercise ? 10 : 38) ||
    q.rms > 3.5 ||
    q.mean < 0.65
  );
}

function dim(d) {
  return d.cells?.length > 0 && d.quality.dimCells > d.cells.length / 2;
}

export function captureAdvice(d) {
  if (!d.quality) return "";
  if (!aligned(d.quality)) return "Đưa đủ ba vùng đáp án vào khung hình.";
  if (dim(d)) return "Tăng ánh sáng và tránh bóng đổ lên phiếu.";
  if (weakAlignment(d.quality)) return "Giữ máy ổn định và đặt phẳng phiếu.";
  return "";
}

export function describeQuality(d) {
  const q = d.quality;
  if (!q) return "";
  const parts = [
    q.tn
      ? "TN THPT " + q.year + " · Khớp " + q.inliers + " ô tròn trống"
      : "Khớp " + q.inliers + "/" + q.anchors + " điểm định vị",
  ];
  if (q.suggestedMarks) parts.push(q.suggestedMarks + " gợi ý màu cam");
  const advice = captureAdvice(d);
  if (advice) parts.push(advice);
  return parts.join(" · ");
}

// Rank only frames with identical readings. No answer key or grade is involved.
function betterAlignment(a, b) {
  const x = a.quality,
    y = b.quality;
  if (weakAlignment(x) !== weakAlignment(y)) return !weakAlignment(x);
  if (dim(a) !== dim(b)) return !dim(a);
  if (x.inliers !== y.inliers) return x.inliers > y.inliers;
  if (x.rms !== y.rms) return x.rms < y.rms;
  return x.mean > y.mean;
}

export function advanceCandidate(previous, { examId, d, frame, rot, videoTime, now }) {
  const key = answerSignature(d, examId);
  const need =
    d.flags.length ||
    weakAlignment(d.quality) ||
    dim(d) ||
    d.quality.adaptiveMarks > 0 ||
    d.quality.dimCells > 120
      ? 3
      : 2;
  const current = {
    key,
    d,
    stamp: now,
    count: 1,
    rot,
    videoTime,
    need,
    best: { d, frame, stamp: now },
  };
  if (
    !previous ||
    previous.key !== key ||
    previous.rot !== rot ||
    !Number.isFinite(videoTime) ||
    !Number.isFinite(previous.videoTime) ||
    videoTime < previous.videoTime ||
    now < previous.stamp ||
    now - previous.stamp >= 15000 ||
    !samePosition(previous.d, d)
  )
    return current;
  if (previous.videoTime === videoTime) return previous;

  current.count = previous.count + 1;
  current.need = Math.max(need, previous.need);
  // Keep one matching image and result together. Prefer a fresh frame on ties.
  const best = previous.best;
  if (now - best.stamp < 2300 && samePosition(best.d, d) && betterAlignment(best.d, d))
    current.best = best;
  return current;
}
