import { iiiGrid, gridII } from "../data/exams.js";
// A stray stroke in its own column has no rival in the usual digit classifier.
// Compare it with the writer's clear digits on this sheet, after registration.
// Never discard a digit or grade the shorter reading without a teacher's choice.
export function checkFaintTails(d) {
  const digits = d.selected.filter((c) => c.grid >= 5 && !gridII(c.grid) && c.row >= 0);
  const strength = (c) => c.v / Math.max(1, c.f[4]);
  const reference = digits
    .filter((c) => !c.uncertain)
    .map(strength)
    .sort((a, b) => a - b);
  if (reference.length < 3) return;
  const typical = reference[Math.floor((reference.length - 1) / 2)];
  if (typical < 0.35) return;

  for (const [q, cols] of d.columns22.entries()) {
    const last = cols.reduce((prev, c, i) => (c.value || c.options.length ? i : prev), -1);
    if (last < 1 || cols.some((c, i) => (i !== last && c.disputed) || c.options.length > 1))
      continue;
    const end = cols[last];
    if (end.options.length !== 1 || !/^\d$/.test(end.options[0])) continue;
    const before = cols.slice(0, last);
    if (before.some((c) => !c.value)) continue;
    const prefix = before.map((c) => c.value).join("");
    if (!/^-?\d+(,\d+)?$/.test(prefix)) continue;
    if (d.selected.some((c) => c.grid === iiiGrid(q) && c.col < last && c.uncertain)) continue;
    const marks = digits.filter((c) => c.grid === iiiGrid(q));
    const tail = marks.find((c) => c.col === last);
    if (!tail || tail.f[4] < 100 || tail.f[3] >= 0.75 || strength(tail) >= typical * 0.55) continue;
    // Keep lightly written numbers intact. Earlier digits must be strong both
    // relative to the last stroke and to the rest of the numeric section.
    const leading = marks.filter((c) => c.col < last);
    if (
      !leading.length ||
      leading.some((c) => strength(c) < Math.max(0.7 * typical, 1.8 * strength(tail)))
    )
      continue;
    const decision = d.decisions.find((a) => a.label === tail.label);
    if (!decision || ![null, "registration", "dark", "faint"].includes(decision.risk)) continue;
    decision.state = "uncertain";
    decision.risk = "faintTail";
    decision.hint = undefined;
    decision.index = -1;
    tail.uncertain = true;
    end.value = "";
    end.faintTail = true;
    d.a.iii[q] = "";
    d.flags = d.flags.filter(
      (f) =>
        !f.startsWith(tail.label + " – ") &&
        !f.startsWith("III – câu " + (q + 1) + " có ký tự chưa rõ"),
    );
    d.flags.push(tail.label + " – nét cuối mờ hơn các chữ số khác, kiểm tra trên ảnh");
  }
}
