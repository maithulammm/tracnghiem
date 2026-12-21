import {
  MAX_SHORT_LENGTH,
  MAX_SHORT_OPTIONS,
  normalizeShort,
  packShort,
  shortOptions,
} from "../utils/validation.js";
import { $ } from "../utils/dom.js";
import { emptyAnswers, profile } from "../data/exams.js";

function normalizeDecimalField(el) {
  const next = normalizeShort(el.value);
  if (next === el.value) return;
  const start = el.selectionStart,
    end = el.selectionEnd;
  el.value = next;
  if (start !== null) el.setSelectionRange(start, end);
}
function addShortRow(j, value = "", focus = false) {
  const group = $("shortRows" + j),
    add = $("addShort" + j);
  if (group.children.length >= MAX_SHORT_OPTIONS) return;
  const row = document.createElement("div");
  row.className = "short-option";
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.maxLength = MAX_SHORT_LENGTH;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.value = normalizeShort(value);
  input.oninput = () => normalizeDecimalField(input);
  input.placeholder = "Đáp án";
  row.append(input);
  if (group.children.length === 0) input.id = "kiii" + j;
  else {
    const del = document.createElement("button");
    del.type = "button";
    del.className = "remove-short";
    del.textContent = "−";
    del.setAttribute("aria-label", "Xóa phương án bổ sung câu " + (j + 1));
    del.onclick = () => {
      row.remove();
      updateShortRows(j);
    };
    row.append(del);
  }
  group.append(row);
  updateShortRows(j);
  if (focus) input.focus();
}
function updateShortRows(j) {
  const group = $("shortRows" + j);
  [...group.querySelectorAll("input")].forEach((el, i) =>
    el.setAttribute("aria-label", "Câu " + (j + 1) + " – đáp án " + (i + 1)),
  );
  $("addShort" + j).disabled = group.children.length >= MAX_SHORT_OPTIONS;
}
function renderShortBank(v, cfg) {
  for (let j = 0; j < cfg.nIII; j++) {
    let opts = shortOptions(v.iii[j]);
    if (!opts.length) opts = [""];
    for (const val of opts) addShortRow(j, val);
    $("addShort" + j).onclick = () => addShortRow(j, "", true);
  }
}
function form(root, p, v, cfg = profile($("grade").value)) {
  v = v || emptyAnswers(cfg);
  let h = cfg.nI ? '<h3>PHẦN I</h3><div class="grid">' : "";
  for (let k = 0; k < Math.ceil(cfg.nI / 6); k++) {
    h +=
      '<div class="card"><table><tr><th>Câu</th>' +
      [..."ABCD"].map((x) => `<th>${x}</th>`).join("") +
      "</tr>";
    for (let j = k * 6; j < Math.min(cfg.nI, k * 6 + 6); j++)
      h +=
        `<tr><th>${j + 1}</th>` +
        [..."ABCD"]
          .map(
            (x) =>
              `<td><input aria-label="Câu ${j + 1} ${x}" type="radio" name="${p}i${j}" value="${x}" ${v.i[j] === x ? "checked" : ""}></td>`,
          )
          .join("") +
        "</tr>";
    h += "</table></div>";
  }
  if (cfg.nI) h += "</div>";
  if (cfg.nII) h += '<h3>PHẦN II</h3><div class="grid">';
  for (let q = 0; q < cfg.nII; q++) {
    h += `<div class="card"><b>Câu ${q + 1}</b><table><tr><th>Ý</th><th>Đúng</th><th>Sai</th></tr>`;
    for (let a = 0; a < 4; a++) {
      let j = q * 4 + a;
      h +=
        `<tr><th>${"abcd"[a]})</th>` +
        ["Đ", "S"]
          .map(
            (x) =>
              `<td><input type="radio" aria-label="Câu ${q + 1} ý ${"abcd"[a]} ${x}" name="${p}ii${j}" value="${x}" ${v.ii[j] === x ? "checked" : ""}></td>`,
          )
          .join("") +
        "</tr>";
    }
    h += "</table></div>";
  }
  if (cfg.nII) h += "</div>";
  if (cfg.nIII) {
    h += "<h3>PHẦN III</h3>";
    if (p === "k") {
      h +=
        '<p class="small muted short-note">Dấu chấm được đổi thành dấu phẩy. Giữ nguyên cách ghi các chữ số. Bấm + để thêm cách ghi được chấp nhận.</p><div class="short-bank">';
      for (let j = 0; j < cfg.nIII; j++)
        h += `<div class="short-question"><div class="short-head"><b>Câu ${j + 1}</b><button type="button" class="add-short" id="addShort${j}" aria-label="Thêm đáp án câu ${j + 1}">+</button></div><div id="shortRows${j}"></div></div>`;
      h +=
        '</div><p class="small muted short-note">Phiếu quét có 4 ô ký tự; cách ghi dài hơn chỉ nhập hoặc sửa thủ công.</p>';
    } else {
      h += '<div class="row">';
      for (let j = 0; j < cfg.nIII; j++)
        h += `<label>Câu ${j + 1} <input class="short" id="${p}iii${j}" inputmode="decimal" maxlength="${MAX_SHORT_LENGTH}" autocomplete="off"></label>`;
      h += "</div>";
    }
  }
  $(root).innerHTML = h;
  if (p === "k") renderShortBank(v, cfg);
  else
    for (let j = 0; j < cfg.nIII; j++) {
      const el = $(p + "iii" + j);
      el.value = normalizeShort(v.iii[j] || "");
      el.oninput = () => normalizeDecimalField(el);
    }
  $(root)
    .querySelectorAll("input[type=radio]")
    .forEach((r) => {
      r.addEventListener("pointerdown", () => (r.dataset.was = r.checked ? "1" : "0"));
      r.addEventListener("click", () => {
        if (r.dataset.was === "1") {
          r.checked = false;
          r.dispatchEvent(new Event("change", { bubbles: true }));
        }
        r.dataset.was = "0";
      });
    });
}
function read(p, cfg = profile($("grade").value)) {
  return {
    i: Array.from(
      { length: cfg.nI },
      (_, j) => document.querySelector(`input[name=${p}i${j}]:checked`)?.value || "",
    ),
    ii: Array.from(
      { length: cfg.nII * 4 },
      (_, j) => document.querySelector(`input[name=${p}ii${j}]:checked`)?.value || "",
    ),
    iii: Array.from({ length: cfg.nIII }, (_, j) =>
      p === "k"
        ? packShort(
            [...$("shortRows" + j).querySelectorAll("input")].map((el) =>
              normalizeShort(el.value.trim()),
            ),
          )
        : normalizeShort($(p + "iii" + j).value.trim()),
    ),
  };
}

export { read, form, normalizeDecimalField };
