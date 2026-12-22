import { corners, guides, bitX, paperId, exerciseLayout } from "../data/exercise-layout.js";
import { esc, fmt } from "../utils/dom.js";
import { standardPaper } from "./StandardPaper.js";
import { maximum } from "../services/exercises.js";

export function blankPaper(item) {
  const { nI, nII, nIII } = item;
  const layout = exerciseLayout(item);
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 1024" width="768" height="1024" font-family="Arial, sans-serif" fill="#141925"><rect width="768" height="1024" fill="white"/>',
  ];
  const rect = (x, y, s) =>
    parts.push(
      '<rect x="' +
        (x - s / 2) +
        '" y="' +
        (y - s / 2) +
        '" width="' +
        s +
        '" height="' +
        s +
        '" fill="#000"/>',
    );
  const line = (x, y, w) =>
    parts.push('<path d="M' + x + " " + y + "h" + w + '" stroke="#abb1bb" stroke-width="0.8"/>');
  const text = (x, y, t, size = 13, align = "start", bold = false, limit = 690) => {
    const length = Array.from(String(t)).length;
    const fit =
      length * size * 0.65 > limit
        ? ' textLength="' + limit + '" lengthAdjust="spacingAndGlyphs"'
        : "";
    parts.push(
      '<text x="' +
        x +
        '" y="' +
        y +
        '" text-anchor="' +
        align +
        '" font-size="' +
        size +
        '" font-weight="' +
        (bold ? 700 : 400) +
        '"' +
        fit +
        ">" +
        esc(t) +
        "</text>",
    );
  };
  const dot = ([x, y]) =>
    parts.push(
      '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="7.2" fill="none" stroke="#8a9099" stroke-width="0.85"/>',
    );
  const header = (y, t) => {
    text(54, y + 5, t, 15, "start", true);
    if (y !== layout.third || !nIII) line(383, y, 331);
  };
  if (item.type === "tn" || item.type === "school")
    return standardPaper(item, { parts, text, line, rect });
  corners.forEach(([x, y]) => rect(x, y, 24));
  guides.forEach(([x, y]) => rect(x, y, 12));
  const tag = paperId(item);
  for (let i = 0; i < 32; i++) if ((tag >>> i) & 1) rect(bitX(i), 32, 10);
  text(54, 69, item.name, 22, "start", true, 535);
  text(714, 69, "Mã " + item.code, 16, "end", true, 112);
  text(54, 96, item.subject + "   /   Lớp " + item.grade, 15, "start", false, 470);
  text(568, 96, "Điểm", 14, "end");
  line(580, 102, 70);
  text(659, 96, "/ " + fmt(maximum(item)), 14, "start", false, 60);
  text(54, 125, "Họ và tên", 14);
  line(125, 126, 353);
  text(497, 125, "Ngày", 14);
  line(541, 126, 173);
  text(
    54,
    153,
    "Tô kín một ô cho mỗi lựa chọn. Tẩy sạch nếu sửa. Giữ nguyên các dấu đen quanh phiếu.",
    13,
  );
  if (nI) {
    header(layout.first, "I    Trắc nghiệm");
    for (let q = 0; q < nI; q++) {
      const [x, y] = layout.choice(q, 0);
      text(x - 24, y + 5, q + 1, 14, "end", true);
      for (let c = 0; c < 4; c++) {
        const pos = layout.choice(q, c);
        if (q % layout.rows === 0) text(pos[0], y - 18, "ABCD"[c], 13, "middle", true);
        dot(pos);
      }
    }
  }
  if (nII) {
    header(layout.second, "II   Đúng / Sai");
    for (let q = 0; q < nII; q++) {
      const [x, y] = layout.binary(q, 0, 0);
      text(x - 52, y - 42, "Câu " + (q + 1), 14, "start", true);
      text(x, y - 19, "Đúng", 13, "middle");
      text(x + 51, y - 19, "Sai", 13, "middle");
      for (let r = 0; r < 4; r++) {
        text(x - 34, y + 5 + 23 * r, "abcd"[r] + ")", 14, "end");
        for (let c = 0; c < 2; c++) dot(layout.binary(q, r, c));
      }
    }
  }
  if (nIII) {
    header(layout.third, "III  Trả lời ngắn");
    text(714, layout.third + 5, "Tô từ trái sang phải, mỗi cột một ký tự.", 12, "end");
    for (let q = 0; q < nIII; q++) {
      const [x, y] = layout.number(q, 0, 0);
      text(x - 34, y - 104, "Câu " + (q + 1), 14, "start", true);
      for (let c = 0; c < 4; c++) {
        parts.push(
          '<rect x="' +
            (x + 28 * c - 14) +
            '" y="' +
            (y - 94) +
            '" width="28" height="23" fill="none" stroke="#a4aab0"/>',
        );
        for (let r = c === 0 ? -2 : c === 3 ? 0 : -1; r < 10; r++)
          if (c !== 0 || r !== -1) dot(layout.number(q, r, c));
      }
      for (let r = -2; r < 10; r++)
        text(x - 24, y + 5 + 20 * r, r === -2 ? "−" : r === -1 ? "," : r, 14, "end");
    }
  }
  if (layout.end < 895) {
    text(54, layout.end + 17, "Ghi chú / Bài làm", 14, "start", true);
    for (let y = layout.end + 51; y < 968; y += 36) line(54, y, 660);
  }
  text(
    384,
    999,
    "OMR   /   PHIẾU BÀI TẬP     •     " + tag.toString(16).toUpperCase(),
    11,
    "middle",
    true,
  );
  parts.push("</svg>");
  return parts.join("");
}

export function printPaper(item) {
  const area = document.getElementById("exercisePaper");
  area.innerHTML = blankPaper(item);
  document.body.classList.add("printing-exercise");
  window.addEventListener(
    "afterprint",
    () => {
      document.body.classList.remove("printing-exercise");
      area.replaceChildren();
    },
    { once: true },
  );
  window.print();
}
