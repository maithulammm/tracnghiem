import { corners, guides, bitX } from "../data/exercise-layout.js";
import { tnLayout, tnCorners, canCompact } from "../data/tn-layout.js";
import { schoolTag, schoolLayout } from "../data/school-layout.js";
import { iiGrid, iiiGrid } from "../data/exams.js";

// Draw the full reference grids. Only the counts printed in the heading are graded.
// The same coordinates drive both the student sheet and the OMR reader.
export function standardPaper(item, { parts, text, line, rect }) {
  const tn = item.type === "tn";
  const compact = item.compact && canCompact(item);
  const { point } = tn ? tnLayout(item, false) : schoolLayout(item);
  const box = (x, y, w, h, fill = "none", stroke = "#474747", weight = 0.9) =>
    parts.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`,
    );
  const dot = ([x, y], r = tn ? 5.75 : 5.5) =>
    parts.push(
      `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#737373" stroke-width=".85"/>`,
    );
  const label = (x, y, t, size = 10, bold = false) => text(x, y, t, size, "middle", bold);
  const field = (x, y, t, offset, width) => {
    text(x, y, t, 12);
    line(x + offset, y + 1, width - offset);
  };
  if (tn) {
    for (const [x, y] of [...tnCorners, [544, 44], [47.8, 332.8], [545.6, 321.3], [719.6, 321.3]])
      rect(x, y, 18);
    for (const y of [366.6, 544.2, 569.6, 674.3])
      for (const x of compact ? [225.7, 383.8] : [225.7, 383.8, 542]) rect(x, y, 9);
    for (const y of [687, 956]) for (const x of [181, 282, 383, 485, 586]) rect(x, y, 9);
    label(305, 52, "PHIẾU TRẢ LỜI TRẮC NGHIỆM", 18, true);
    text(80, 82, item.name, 15, "start", true, 440);
    text(
      80,
      106,
      item.subject + "   /   Lớp " + item.grade + "   /   Mã đề " + item.code,
      13,
      "start",
      false,
      440,
    );
    box(80, 121, 444, 162);
    box(80, 121, 130, 81);
    box(80, 202, 130, 81);
    for (const i of [0, 1]) label(145, 141 + i * 81, "Giám thị " + (i + 1), 11, true);
    field(225, 150, "Họ và tên", 60, 282);
    field(225, 186, "Ngày sinh", 64, 282);
    field(225, 222, "Phòng thi", 60, 282);
    field(225, 258, "Chữ ký", 46, 282);
    function idGrid(x, n, name) {
      label(x + (n - 1) * 8, 77, name, 11, true);
      for (let c = 0; c < n; c++) {
        box(x + c * 16 - 8, 87, 16, 22);
        for (let d = 0; d < 10; d++) {
          dot([x + c * 16, 123 + d * 18], 5.5);
        }
      }
      for (let d = 0; d < 10; d++) label(x - 15, 126 + d * 18, d, 10);
    }
    idGrid(560, 6, "Số báo danh");
    idGrid(679, 3, "Mã đề");
  } else {
    for (const [x, y] of corners) rect(x, y, 24);
    for (const [x, y] of guides) rect(x, y, 12);
    for (let i = 0; i < 32; i++) if ((schoolTag >>> i) & 1) rect(bitX(i), 32, 10);
    label(384, 76, "PHIẾU TRẮC NGHIỆM CỦA TRƯỜNG", 19, true);
    text(70, 106, item.name, 16, "start", true, 475);
    text(693, 106, "Mã đề " + item.code, 14, "end", true, 137);
    text(70, 129, item.subject + "   /   Lớp " + item.grade, 13, "start", false, 460);
    box(70, 145, 628, 95);
    field(85, 173, "Họ và tên", 64, 411);
    field(85, 216, "Số báo danh", 79, 193);
    field(298, 216, "Ngày thi", 55, 198);
    box(523, 145, 175, 95);
    label(610, 166, "ĐIỂM BÀI THI", 12, true);
    line(550, 215, 122);
  }
  const yInfo = tn ? 305 : 264;
  text(
    tn ? 80 : 70,
    yInfo,
    "Phần I · " +
      item.nI +
      " câu     /     Phần II · " +
      item.nII +
      " câu     /     Phần III · " +
      item.nIII +
      " câu",
    12,
    "start",
    true,
  );
  text(
    tn ? 80 : 70,
    yInfo + 18,
    "Tô kín ô đã chọn. Tẩy sạch khi sửa. Chỉ làm số câu quy định, từ câu 1 của mỗi phần.",
    11,
  );
  if (!tn) box(58, 292, 652, 668, "#e1e3e5", "none");
  for (const [title, y] of [
    ["PHẦN I", tn ? 357 : 312],
    ["PHẦN II", tn ? 561 : 531],
    ["PHẦN III", tn ? 693 : 672],
  ])
    text(tn ? 80 : 71, y, title, 12, "start", true);
  if (compact) {
    for (const [i, title] of ["ĐIỂM PHẦN I", "ĐIỂM PHẦN II", "ĐIỂM PHẦN III"].entries()) {
      const y = 450 + 55 * i;
      text(448, y, title, 13, "start", true);
      line(558, y + 1, 105);
    }
  }
  for (let b = 0; b < (compact ? 2 : 4); b++) {
    const x = tn ? 79.5 + 158 * b : 70 + 163 * b;
    const w = tn ? 134 : 139;
    const rows = compact && b === 1 ? item.nI - 10 : 10;
    box(
      x,
      tn ? 366 : 319,
      w,
      rows < 10 ? 36 + 15.55 * (rows - 1) : tn ? 178 : 195,
      "white",
      tn ? "#555" : "none",
    );
    for (let r = 0; r < rows; r++) {
      const q = b * 10 + r;
      label(x + 12, point(0, q, 0)[1] + 3.3, q + 1, 10, true);
      for (let c = 0; c < 4; c++) {
        const pos = point(0, q, c);
        if (!r) label(pos[0], pos[1] - 13, "ABCD"[c], 10, true);
        dot(pos);
      }
    }
    const top = tn ? 569 : 538;
    box(x, top, w, tn ? 105 : 111, "white", tn ? "#555" : "none");
    box(x + (tn ? 74 : 77), top, 0.6, tn ? 105 : 111, "#6d6d6d", "none");
    for (let k = 0; k < 2; k++) {
      const q = b * 2 + k,
        j = iiGrid(q),
        [u, v] = point(j, 0, 0);
      label(u + 15, top + 14, "Câu " + (q + 1), 10, true);
      for (let c = 0; c < 2; c++) {
        label(point(j, 0, c)[0], v - 12, c ? "Sai" : "Đúng", 9, true);
        for (let r = 0; r < 4; r++) {
          const pos = point(j, r, c);
          if (!k && !c) label(x + 11, pos[1] + 3, "abcd"[r] + ")", 10, true);
          dot(pos);
        }
      }
    }
  }
  for (let q = 0; q < 6; q++) {
    const left = tn ? 79.5 + 101.2 * q : 66 + 106 * q,
      top = tn ? 702 : 680;
    box(left, top, tn ? 101.2 : 106, tn ? 238 : 268, "white");
    text(left + 9, top + 14, "Câu " + (q + 1), 10, "start", true);
    const j = iiiGrid(q);
    for (let c = 0; c < 4; c++) {
      const center = point(j, 0, c)[0];
      const width = point(j, 0, 1)[0] - point(j, 0, 0)[0];
      box(center - width / 2, top + 21, width, 17, "none", "#808080", 0.65);
      for (let r = -2; r < 10; r++) {
        if ((r === -2 && c !== 0) || (r === -1 && (c === 0 || c === 3))) continue;
        const pos = point(j, r, c);
        if (c === 0 || (r === -1 && c === 1))
          label(left + 9, pos[1] + 3, r === -2 ? "−" : r === -1 ? "," : r, 10, true);
        dot(pos);
      }
    }
  }
  label(
    384,
    989,
    tn ? "GradEz     /     TN THPT   •   2025" : "GradEz     /     OMR TRƯỜNG",
    10,
    true,
  );
  parts.push("</svg>");
  return parts.join("");
}
