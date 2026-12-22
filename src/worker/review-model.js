// The fitter uses the same masked shape measurements as the live worker.
// Compare each candidate against the strongest remaining cell, including
// the shape of the second stroke. Never use the answer key or the exam ID.
export function reviewFeatures(shapes) {
  const absolute = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27,
  ];
  const relative = [0, 1, 2, 3, 5, 7, 8, 9, 14, 16, 22, 25];
  return shapes.map((x, i) => {
    const features = absolute.map((k) => x[k]);
    for (const k of relative) {
      let max = -Infinity;
      for (let j = 0; j < shapes.length; j++) if (j !== i) max = Math.max(max, shapes[j][k]);
      features.push(x[k] - max);
    }
    return features;
  });
}

export function reviewScores(shapes, model) {
  return reviewFeatures(shapes).map((x) => {
    const z = x.reduce((total, value, i) => total + value * model.weights[i], model.bias);
    return 1 / (1 + Math.exp(-z));
  });
}

// Hints are shown only inside manual review. A second visible trace stays
// flagged, even when one mark appears considerably stronger than the rest.
// -1 denotes a possible empty column. null means there is no useful hint.
function classifyLinear(shapes, probabilities, previous, risk, numeric) {
  const [best, next] = probabilities
    .map((_, i) => i)
    .sort((a, b) => probabilities[b] - probabilities[a]);
  if (next === undefined) return null;
  if (
    numeric &&
    !risk &&
    probabilities[best] < 0.1 &&
    shapes.every((x) => x[0] < 18 && x[3] < 0.12 && x[22] < 0.1)
  )
    return -1;
  if (
    risk !== "multiple" ||
    probabilities[best] < 0.9 ||
    probabilities[next] > 0.12 ||
    previous[best] < 0.96
  )
    return null;
  const x = shapes[best];
  // Strong contrast across the central disk and a small centroid offset.
  if (x[0] < 55 || x[1] < 40 || x[2] < 0.8 || x[16] < 0.87 || x[18] >= 3.5) return null;
  // Reject competing dark cores, even if one classifier favours a symbol.
  return shapes.every(
    (y, i) =>
      i === best ||
      (!(y[0] >= 55 && y[3] >= 0.6) &&
        y[0] < x[0] * 0.65 &&
        y[25] < x[25] * 0.55 &&
        y[22] < x[22] * 0.8),
  )
    ? best
    : null;
}

// Run the 24x24 Micro-CNN in parallel with the linear review model to refine
// orange review hints only. Never promotes an orange warning to green.
export function classifyReview(shapes, probabilities, previous, risk, numeric, cnn = null) {
  const base = classifyLinear(shapes, probabilities, previous, risk, numeric);
  if (!cnn || cnn.length !== shapes.length) return base;
  const [best, next] = cnn.map((_, i) => i).sort((a, b) => cnn[b] - cnn[a]);
  const [lBest, lNext] = probabilities
    .map((_, i) => i)
    .sort((a, b) => probabilities[b] - probabilities[a]);
  if (next === undefined || lNext === undefined) return null;

  // Cross-check existing linear hints with pixel-level Micro-CNN predictions.
  if (base !== null) {
    if (base === -1) return cnn[best] < 0.25 ? -1 : null;
    if (cnn[base] >= 0.5 && cnn.every((p, i) => i === base || p < 0.35)) return base;
    return null;
  }

  // Parallel consensus for an empty Part III column (informational orange hint only).
  if (
    numeric &&
    (!risk || risk === "faint" || risk === "multiple") &&
    cnn[best] < 0.06 &&
    probabilities[lBest] < 0.1 &&
    shapes.every((x) => x[0] < 32 && x[3] < 0.35 && x[22] < 0.22)
  )
    return -1;

  // Parallel consensus for a single clear mark under competing-mark review.
  if (
    risk === "multiple" &&
    best === lBest &&
    cnn[best] >= 0.9 &&
    cnn[next] <= 0.08 &&
    probabilities[lBest] >= 0.85 &&
    probabilities[lNext] <= 0.12 &&
    previous[best] >= 0.92
  ) {
    const x = shapes[best];
    if (
      x[0] >= 35 &&
      x[2] >= 0.65 &&
      x[16] >= 0.72 &&
      x[18] < 4.2 &&
      shapes.every(
        (y, i) =>
          i === best ||
          (!(y[0] >= 50 && y[3] >= 0.55) &&
            y[0] < x[0] * 0.65 &&
            y[25] < x[25] * 0.55 &&
            y[22] < x[22] * 0.8),
      )
    )
      return best;
  }
  return null;
}
