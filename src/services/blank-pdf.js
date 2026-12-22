// A single, high-resolution print image. The PDF contains no exercise JSON,
// hidden fields, answer layer, external fonts or remote resources.
export async function blankPdf(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  const canvas = document.createElement("canvas");
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = 2304;
    canvas.height = 3072;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw Error("Không đủ bộ nhớ để tạo PDF.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.98));
    if (!jpeg || jpeg.type !== "image/jpeg") throw Error("Không thể tạo ảnh in PDF.");
    return singlePage(jpeg, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}
function singlePage(jpeg, w, h) {
  const chunks = [],
    offsets = [0];
  let size = 0;
  const append = (part) => {
    chunks.push(part);
    // All text in the PDF wrapper is ASCII.
    size += typeof part === "string" ? part.length : part.size;
  };
  const object = (body) => {
    const id = offsets.length;
    offsets.push(size);
    append(id + " 0 obj\n");
    for (const chunk of body) append(chunk);
    append("\nendobj\n");
  };
  append("%PDF-1.4\n");
  object(["<< /Type /Catalog /Pages 2 0 R >>"]);
  object(["<< /Type /Pages /Count 1 /Kids [3 0 R] >>"]);
  object([
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Sheet 4 0 R >> >> /Contents 5 0 R >>",
  ]);
  object([
    `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
    jpeg,
    "\nendstream",
  ]);
  // A4 portrait, 8 mm side margins, centred without stretching the grid.
  const paint = "q\n549.92 0 0 733.227 22.68 54.332 cm\n/Sheet Do\nQ\n";
  object([`<< /Length ${paint.length} >>\nstream\n`, paint, "endstream"]);
  const xref = size;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}
