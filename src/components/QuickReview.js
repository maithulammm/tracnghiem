import { $ } from "../utils/dom.js";

// Only edit the dialog's draft. The parent applies all choices in one update.
export function showQuickReview(rows, draw, individual, apply) {
  const list = $("rqRows");
  list.replaceChildren();
  $("rqSingle").hidden = true;
  $("rqBatch").hidden = false;
  $("review21").classList.remove("numeric");
  $("rqStep").textContent = "Soát ô cam";
  $("rqTitle").textContent = "Soát nhanh " + rows.length + " mục";
  $("rqBatchNote").textContent = [
    rows.some((r) => r.value) ? "Kiểm tra các ô đã chọn theo nét đậm." : "",
    rows.some((r) => !r.value) ? "Chọn cách đọc cho số có nét cuối mờ." : "",
  ]
    .join(" ")
    .trim();
  function update() {
    $("rqConfirm").disabled = rows.some((r) => !r.choices.includes(r.value));
  }
  for (const row of rows) {
    const { item, choices } = row;
    const group = document.createElement("div");
    group.className = "rq-pair" + (item.sec === "III" ? " rq-digits" : "");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", item.title);
    const title = document.createElement("strong");
    title.textContent = item.title;
    const image = document.createElement("canvas");
    image.setAttribute("aria-label", "Ảnh gốc " + item.title);
    draw(item, image);
    const buttons = document.createElement("div");
    for (const value of choices) {
      const b = document.createElement("button");
      b.type = "button";
      b.value = value;
      b.textContent = value === "Đ" ? "Đúng" : value === "S" ? "Sai" : value;
      b.setAttribute("aria-pressed", String(row.value === value));
      b.onclick = () => {
        row.value = value;
        for (const other of buttons.children)
          other.setAttribute("aria-pressed", String(other === b));
        update();
      };
      buttons.append(b);
    }
    group.append(title, image, buttons);
    list.append(group);
  }
  $("rqIndividual").onclick = individual;
  $("rqConfirm").textContent = "Áp dụng " + rows.length + " mục";
  $("rqConfirm").onclick = () => {
    if (rows.every((r) => r.choices.includes(r.value))) apply(rows);
  };
  update();
}

export function clearQuickReview() {
  $("rqRows").replaceChildren();
  $("rqConfirm").onclick = null;
  $("rqIndividual").onclick = null;
  $("rqBatch").hidden = true;
  $("rqSingle").hidden = false;
}
