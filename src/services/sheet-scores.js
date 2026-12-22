// Coordinates are in the printed template's 768 × 1024 reference system.
// Each pair of headings shares a printed panel. Keep scores near the outer
// ends, just above the headings and clear of the True/False columns.
const sections = [
  [164, 314],
  [151, 515],
  [144, 662],
];
const questions = [
  [92, 535],
  [192, 535],
  [266, 535],
  [365, 535],
];

export function scoreAnchors(project, nII, nIII) {
  const anchors = [];
  function add([x, y], section, question = null) {
    // Project two local axes too, so text rotates and scales with the paper.
    anchors.push({
      section,
      question,
      points: [project(x, y, section), project(x + 24, y, section), project(x, y + 24, section)],
    });
  }
  sections.forEach((center, i) => {
    if (i === 0 || (i === 1 ? nII : nIII)) add(center, i);
  });
  questions.slice(0, nII).forEach((center, i) => add(center, 1, i));
  return anchors;
}

export function scoreText(value) {
  return value.toFixed(2).replace(/0$/, "").replace(".", ",");
}

export function drawSheetScores(ctx, anchors, grade, project = (x, y) => [x, y]) {
  if (!grade || !anchors) return;
  for (const { section, question, points, tight, labelTotal } of anchors) {
    const total = question === null;
    const value =
      section === "total" ? grade.total : total ? grade.p[section] : grade.partII[question];
    if (!Number.isFinite(value)) continue;
    const [[x, y], [xx, xy], [yx, yy]] = points.map((p) => project(...p));
    if (![x, y, xx, xy, yx, yy].every(Number.isFinite)) continue;
    const text = (labelTotal ? "Tổng " : "") + scoreText(value);
    // Keep the projection basis at 24 units even on narrow heading bands.
    const size = labelTotal ? 18 : tight ? (total ? 16 : 13) : total ? 27 : 18;
    const width = labelTotal ? 90 : tight ? (total ? 36 : 27) : total ? 66 : 34;
    ctx.save();
    ctx.transform((xx - x) / 24, (xy - y) / 24, (yx - x) / 24, (yy - y) / 24, x, y);
    ctx.font = "italic 500 " + size + "px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    // A narrow light edge keeps the red legible even on a dark photocopy.
    ctx.strokeStyle = "rgba(255,255,255,.92)";
    ctx.lineWidth = total ? 2.4 : 1.8;
    ctx.strokeText(text, 0, 0, width);
    ctx.fillStyle = "#dc1029";
    ctx.fillText(text, 0, 0, width);
    ctx.restore();
  }
}
