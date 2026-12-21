import { iiiQuestion } from "../data/exams.js";
import { gridII, iiQuestion } from "../data/exams.js";
import { normalizeShort } from "../utils/validation.js";
import { sampleChar } from "./grading.js";

// Extract only a tiny masked grayscale disk in the answer region. The original
// grayscale features come from the same sample center used by the V13 classifier.
function bubblePatch(image, c) {
  const N = 24,
    bytes = new Uint8Array(N * N),
    { data, width: w, height: h } = image,
    s = c.sample;
  const bilinear = (x, y) => {
    if (x < 0 || x >= w - 1 || y < 0 || y >= h - 1) return 255;
    let ix = Math.floor(x),
      iy = Math.floor(y),
      a = x - ix,
      b = y - iy;
    const g = (u, v) => {
      let i = (v * w + u) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };
    return (
      (1 - b) * ((1 - a) * g(ix, iy) + a * g(ix + 1, iy)) +
      b * ((1 - a) * g(ix, iy + 1) + a * g(ix + 1, iy + 1))
    );
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let u = (x + 0.5 - N / 2) / (N / 2),
        v = (y + 0.5 - N / 2) / (N / 2);
      bytes[y * N + x] =
        Math.hypot(u, v) > 1
          ? 255
          : Math.round(bilinear(s.x + u * s.rx * 2.1, s.y + v * s.ry * 2.1));
    }
  return btoa(String.fromCharCode(...bytes));
}
function getGroups(d, a, frame) {
  let out = new Map(),
    image = frame.getContext("2d").getImageData(0, 0, 768, 1024);
  for (let c of d.cells || []) {
    if (
      !c.sample ||
      ![c.sample.x, c.sample.y, c.sample.rx, c.sample.ry, ...c.sample.f, ...c.sample.nf].every(
        Number.isFinite,
      )
    )
      continue;
    let sec = c.grid < 2 ? "I" : gridII(c.grid) ? "II" : "III",
      q =
        sec === "I"
          ? c.grid === 0
            ? c.row
            : c.row + 10
          : sec === "II"
            ? iiQuestion(c.grid)
            : iiiQuestion(c.grid),
      sub = sec === "II" ? c.row : sec === "III" ? c.col : -1;
    let key = [sec, q, sub].join(":"),
      label =
        sec +
        " – câu " +
        (q + 1) +
        (sec === "II" ? ", ý " + "abcd"[sub] : sec === "III" ? ", ô " + (sub + 1) : "");
    if (!out.has(key)) {
      let before = sec === "I" ? d.a.i[q] : sec === "II" ? d.a.ii[q * 4 + sub] : d.a.iii[q],
        after = sec === "I" ? a.i[q] : sec === "II" ? a.ii[q * 4 + sub] : a.iii[q];
      let flagged = d.flags.some(
        (f) =>
          f === label ||
          f.startsWith(label + " ") ||
          (sec === "III" && f.startsWith("III – câu " + (q + 1) + " ")) ||
          f.startsWith("Không thấy đáp án"),
      );
      // For short-answer columns, do not prelabel compressed strings containing gaps.
      let proposed =
        sec === "III" ? (flagged ? "" : normalizeShort(after || "")[sub] || "") : after;
      out.set(key, {
        key,
        section: sec,
        label,
        flagged,
        changed: before !== after,
        proposed,
        cells: [],
      });
    }
    let group = out.get(key),
      ch = sampleChar(c);
    if (!ch) continue;
    group.cells.push({
      symbol: ch,
      patch: bubblePatch(image, c),
      features: c.sample.f.map((x) => +x.toFixed(5)),
      normalized: c.sample.nf.map((x) => +x.toFixed(5)),
      marked: ch === group.proposed ? 1 : 0,
      aux: c.sample.aux ?? null,
    });
  }
  return [...out.values()].map((g) => ({
    ...g,
    cells: g.cells.sort((a, b) =>
      g.section === "III" ? "-,0123456789".indexOf(a.symbol) - "-,0123456789".indexOf(b.symbol) : 0,
    ),
  }));
}

export { getGroups };
