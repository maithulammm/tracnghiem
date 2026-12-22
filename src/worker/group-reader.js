import { gridII } from "../data/exams.js";
import { reviewWeights } from "../data/review-weights.js";
import { classifyReview, reviewScores } from "./review-model.js";
import { microCnnScores } from "./micro-cnn.js";
import {
  inkShape211,
  markProbability,
  ownsInk211,
  propose21,
  scores21,
  v20GroupScores,
} from "./classifier.js";

// Shared decision logic for registered scans and local validation of exported groups.
export function readGroup(cells, label, context) {
  const { grid: j, stats, decisions, flags, selected, readPatch, hasCore, printedRims } = context;
  const isII = gridII(j),
    sec = j < 2 ? 0 : isII ? 1 : 2;
  let o = cells
    .map((v, i) => ({ ...v, i, prob: markProbability(v.f), norm: markProbability(v.nf) }))
    .sort((a, b) => b.prob - a.prob);
  let first = o[0],
    alt = o.slice().sort((a, b) => b.norm - a.norm),
    lead = alt[0];
  let empty = (c) => c.prob < 0.02 && c.v < 10 && c.f[3] < 0.15;
  let rivals = o
    .slice(1)
    .filter((c) => !empty(c) && !(c.prob < 0.12 && c.v < 35 && c.v < first.v * 0.45));
  let adjustedRivals = alt
    .slice(1)
    .filter((c) => c.norm >= 0.2 && c.v >= 12 && c.v >= lead.v * 0.32);
  let risk = null;
  function hintForReview(chosen, others) {
    if (risk !== "multiple" && !(sec === 2 && (!risk || risk === "faint"))) return undefined;
    const shapes = cells.map(detail);
    const cnn = microCnnScores(cells.map(patchOf));
    const candidate = classifyReview(
      shapes,
      reviewScores(shapes, reviewWeights),
      scores21(shapes),
      risk,
      sec === 2,
      cnn,
    );
    if (candidate === null) return undefined;
    if (candidate === -1) return "";
    if (!ownsInk211(cells[candidate], shapes[candidate])) return undefined;
    const mark = [chosen, ...others].find((c) => c?.i === candidate);
    return mark ? symbolOf(mark) : undefined;
  }
  let emit = (state, chosen, reason, others = [], rescued = false) => {
    // Apply to every path that can accept a mark, including model rescues.
    // This check can request review but never promote an answer to green.
    if (state === "mark" || state === "suggest") {
      const traces = o.filter((c) => c.i !== chosen.i && hasCore(c));
      if (traces.length) {
        risk = "multiple";
        state = "uncertain";
        others = [...new Set([...others, ...traces])];
        rescued = false;
        reason =
          "nhiều ô có nét tô (" +
          [chosen, ...traces].map(symbolName).join(" + ") +
          "), cần đối chiếu";
      }
    }
    // Faint numeric marks can be erasures. On bright paper with little ink
    // outside the centre, or if the core is shifted and patchy, ask for review.
    if (
      sec === 2 &&
      (state === "mark" || state === "suggest") &&
      chosen.v < 48 &&
      chosen.f[3] < 0.6
    ) {
      const shape = detail(chosen);
      const shallow = chosen.f[4] >= 175 && shape[23] < 0.1 && shape[15] < 15;
      const displaced =
        chosen.v >= 30 && chosen.f[1] < 0 && shape[18] > 4 && shape[15] < 25 && shape[23] >= 0.25;
      if (shallow || displaced) {
        state = "uncertain";
        risk = "faint";
        rescued = false;
        reason = "nét nhạt hoặc lệch tâm ở ô " + symbolName(chosen) + ", cần đối chiếu";
      }
    }
    const suggested = state === "suggest";
    if (suggested) state = "uncertain";
    decisions.push({
      grid: j,
      row: first.row,
      col: first.col,
      risk,
      hint: state === "uncertain" && !suggested ? hintForReview(chosen, others) : undefined,
      label,
      state,
      index: chosen?.i ?? -1,
      top: first.i,
      prob: first.prob,
      norm: first.norm,
      rescued,
    });
    if (state === "mark") {
      selected.push({ ...chosen, uncertain: false, adaptive: rescued, grid: j, label });
      if (rescued) stats.rescued++;
      return chosen.i;
    }
    if (state === "uncertain") {
      flags.push(label + " – " + reason);
      for (let c of [chosen, ...others])
        if (c) selected.push({ ...c, uncertain: true, grid: j, label });
    }
    return suggested ? chosen.i : -1;
  };
  // Auxiliary predictions are orange until manually reviewed.
  function symbolName(c) {
    const ch = symbolOf(c);
    return ch === "," ? "dấu phẩy" : ch === "-" ? "dấu trừ" : ch;
  }
  function suggest(c, kind, others, model) {
    const extra = [...new Set(others)].filter((v) => v && v.i !== c.i);
    const result = emit("suggest", c, "gợi ý " + symbolName(c) + " (" + kind + ")", extra);
    if (result >= 0) {
      stats.suggested++;
      if (model) stats[model]++;
    }
    return result;
  }
  function unresolved(chosen, reason, others = []) {
    const alt = propose21(cells, detail);
    if (alt?.risk) risk = alt.risk;
    if (!alt) return emit("uncertain", chosen, reason, others);
    const c = o.find((v) => v.i === alt.index);
    return suggest(c, alt.kind, [chosen, ...others], "suggested21");
  }
  // Only revisit unresolved competing marks. Never resolve fully blank, faint-only,
  // or similarly dark marks by forced choice; keep all such warnings visible.
  function reviewCompeting(others) {
    risk = "multiple";
    if (cells.length < 2) return emit("uncertain", first, "nhiều ô tô / chưa rõ", others);
    const scores = v20GroupScores(cells, sec);
    // Release a warning only on consensus. A strong, centered fill must
    // outweigh a weak second trace under both relative classifiers.
    if (
      first.v >= 80 &&
      first.f[1] >= 60 &&
      first.f[3] >= 0.8 &&
      first.prob > 0.98 &&
      first.norm > 0.98 &&
      first.aux >= 0.95 &&
      scores[first.i] > 0.97 &&
      o.slice(1).every((c) => c.v < first.v * 0.3 && c.f[3] < 0.2 && scores[c.i] < 0.1)
    ) {
      const shapes = cells.map(detail),
        x = shapes[first.i],
        prob = scores21(shapes);
      if (
        x[18] <= 2.8 &&
        x[16] > 0.92 &&
        x[14] > 40 &&
        prob[first.i] > 0.99 &&
        o.slice(1).every((c) => prob[c.i] < 0.1 && shapes[c.i][22] < 0.1 && shapes[c.i][25] < 10)
      )
        return emit("mark", first, null, [], true);
    }
    const ranked = o.slice().sort((a, b) => scores[b.i] - scores[a.i]);
    const c = ranked[0],
      runner = ranked[1];
    const rival = ranked.slice(1);
    if (
      scores[c.i] >= 0.9 &&
      scores[c.i] - scores[runner.i] >= 0.6 &&
      c.v >= 60 &&
      c.prob >= 0.9 &&
      rival.every((x) => x.v < c.v * 0.5)
    ) {
      return suggest(c, "có nét tô ở nhiều ô", [first, ...others], "suggested20");
    }
    const seen = [...new Set([first, ...others].map((c) => c.i))].map((i) =>
      o.find((c) => c.i === i),
    );
    seen.sort((a, b) => (sec === 2 ? a.row - b.row : a.col - b.col));
    const names = seen.map(symbolName);
    return unresolved(first, "nhiều ô có nét tô (" + names.join(" · ") + ")", others);
  }
  // Check strong secondary strokes displaced from the assumed center.
  // Never choose the darker option if substantial ink is present in both.
  let shapes, patches;
  function patchOf(c) {
    patches ??= new Map();
    if (!patches.has(c.f)) patches.set(c.f, readPatch(c));
    return patches.get(c.f);
  }
  function detail(c) {
    shapes ??= new Map();
    if (!shapes.has(c.f)) shapes.set(c.f, inkShape211(patchOf(c), c.f, c.nf));
    return shapes.get(c.f);
  }
  const symbolOf = (c) =>
    j < 2
      ? "ABCD"[c.col]
      : isII
        ? "ĐS"[c.col]
        : c.row === -2
          ? "-"
          : c.row === -1
            ? ","
            : String(c.row);
  if (sec !== 2 && first.v >= 30 && first.f[2] >= 0.5) {
    const second = o.slice(1).filter((c) => {
      if (rivals.includes(c) || c.f[3] < 0.25 || c.f[2] < 0.3) return false;
      const x = detail(c);
      return (
        ownsInk211(c, x) && x[18] >= 4 && x[22] >= 0.16 && x[23] < 0.58 && x[25] > 9 && x[26] >= 65
      );
    });
    if (second.length) {
      risk = "displaced";
      const all = [first, ...second, ...rivals.filter((c) => !second.includes(c))].sort(
        (a, b) => a.i - b.i,
      );
      return emit(
        "uncertain",
        all[0],
        "nhiều ô có nét tô (" + all.map(symbolOf).join(" + ") + ")",
        all.slice(1),
      );
    }
  }
  // A low-contrast asymmetric patch on dark paper can be an erasure.
  // Defer instead of silently injecting a digit into the answer.
  if (
    sec === 2 &&
    first.v >= 20 &&
    first.v < 48 &&
    first.f[4] < 165 &&
    first.f[3] < 0.55 &&
    !rivals.length
  ) {
    const x = detail(first);
    if (x[22] < 0.2 && x[15] > x[0] * 0.85 && x[23] < 0.12) {
      risk = "dark";
      return emit("uncertain", first, "nền tối, nét không đều ở ô " + symbolName(first));
    }
  }
  if (o.every(empty)) {
    const weak = o.filter((c) => hasCore(c));
    if (weak.length) {
      risk = "faint";
      return emit("uncertain", weak[0], "nét rất nhạt trong ô, cần đối chiếu", weak.slice(1));
    }
    // A partial stroke right on the edge of a dark number grid can have
    // almost no centre contrast. It may also be spill from an adjacent
    // column, so never insert a digit or silently shorten the number.
    if (sec === 2) {
      const edge = o.filter((c) => {
        if (c.f[4] >= 165 || c.f[2] < 0.2 || c.v < 4) return false;
        const x = detail(c);
        return x[18] >= 6 && x[21] >= 0.18 && x[26] >= 45 && x[23] >= 0.5;
      });
      if (edge.length) {
        risk = "edge";
        return emit(
          "uncertain",
          edge[0],
          "nét sát mép trên nền tối, cần kiểm tra cột",
          edge.slice(1),
        );
      }
    }
    if (lead.gain > 1.18 && lead.norm >= 0.6 && lead.v >= 8)
      return emit("uncertain", lead, "nét tô dưới vùng tối");
    let suspect = o.find((c) => c.aux >= 0.8);
    if (suspect) {
      risk = "disagreement";
      stats.disagree++;
      return emit("uncertain", suspect, "hai bộ nhận dạng chưa thống nhất");
    }
    return emit("empty", null);
  }
  if (printedRims(o)) return emit("empty", null);
  if (first.prob >= 0.9 && first.v >= 20) {
    if (rivals.length) return reviewCompeting(rivals);
    // In darker areas, a competitive second mark may have been hidden by the old threshold.
    let hidden = o.slice(1).filter((c) => c.gain > 1.18 && c.norm >= 0.9 && c.v >= first.v * 0.4);
    if (lead.i !== first.i && lead.norm >= 0.9 && !hidden.includes(lead)) hidden.push(lead);
    if (hidden.length) return reviewCompeting(hidden);
    let suspect = o.slice(1).find((c) => c.aux >= 0.8);
    if (first.aux <= 0.1 || suspect) {
      risk = "disagreement";
      stats.disagree++;
      return unresolved(first, "hai bộ nhận dạng chưa thống nhất", suspect ? [suspect] : []);
    }
    return emit("mark", first);
  }
  // A faint mark is rescued only when BOTH original and normalized features
  // agree on its position, raw contrast is material, and no rival is competitive.
  if (
    first.i === lead.i &&
    first.gain > 1.12 &&
    first.v >= 25 &&
    first.prob >= 0.48 &&
    lead.norm >= 0.97 &&
    !rivals.length &&
    !adjustedRivals.length
  )
    return emit("mark", first, null, [], true);
  // V16: a separately fitted classifier can suggest a faint mark, but never turns it green.
  // Require agreement on the leading cell and strong separation from every rival.
  if (
    first.aux >= 0.95 &&
    first.prob >= 0.15 &&
    first.v >= 15 &&
    o.slice(1).every((c) => c.aux < 0.1 && c.v < Math.max(12, first.v * 0.32))
  ) {
    return suggest(first, "nét tô nhạt", rivals);
  }
  // V19: only re-examine uncertain short-answer cells. Keep V16 and
  // previously confident choices unchanged; require separation from alternatives.
  if (
    sec === 2 &&
    first.aux19 >= 0.9 &&
    first.prob >= 0.15 &&
    first.v >= 15 &&
    o.slice(1).every((c) => c.aux < 0.1 && c.aux19 < 0.15 && c.v < Math.max(12, first.v * 0.32))
  ) {
    return suggest(first, "nét tô nhạt", rivals, "suggested19");
  }
  if (rivals.length) risk = "multiple";
  return unresolved(first, "nét tô nhạt hoặc vết tẩy", rivals);
}
