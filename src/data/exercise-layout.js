// Coordinates are shared by the blank printout, mark reader and score overlay.
export const corners = [
  [32, 32],
  [736, 32],
  [736, 992],
  [32, 992],
];
export const guides = [272, 512, 752].flatMap((y) => [
  [32, y],
  [736, y],
]);
export const bitX = (i) => 136 + 16 * i;
// Non-secret paper identifier. Changing the answer key does not invalidate printed copies.
export function paperId({ id, nI, nII, nIII, code }) {
  let value = 0;
  for (const c of [id, nI, nII, nIII, code].join("/"))
    value = (Math.imul(31, value) + c.charCodeAt(0)) >>> 0;
  return (0xa0000005 | ((value & 0xffffff) << 4)) >>> 0;
}
export function exerciseLayout({ nI, nII, nIII }) {
  const rows = Math.ceil(nI / 4),
    first = 184;
  const second = first + (nI ? 64 + rows * 22 : 0);
  const third = second + (nII ? 179 : 0);
  const end = third + (nIII ? 334 : 0);
  function choice(q, col) {
    return [98 + Math.floor(q / rows) * 170 + col * 30, first + 53 + (q % rows) * 22];
  }
  function binary(q, row, col) {
    return [120 + 170 * q + col * 51, second + 78 + row * 23];
  }
  function number(q, row, col) {
    return [101 + q * 170 + col * 28, third + 139 + row * 20];
  }
  function point(j, row, col) {
    if (j < 2) return choice(10 * j + row, col);
    if (j <= 4 || j === 9) return binary(j === 9 ? 3 : j - 2, row, col);
    return number(j - 5, row, col);
  }
  function scores(project) {
    const anchors = [];
    function add(section, x, y, question = null) {
      anchors.push({
        section,
        question,
        points: [
          [x, y],
          [x + 24, y],
          [x, y + 24],
        ].map((p) => project(...p)),
      });
    }
    add("total", 615, 91);
    if (nI) add(0, 325, first);
    if (nII) add(1, 325, second);
    if (nIII) add(2, 325, third);
    for (let q = 0; q < nII; q++) add(1, 178 + 170 * q, second + 32, q);
    return anchors;
  }
  return { first, second, third, end, rows, choice, binary, number, point, scores };
}
