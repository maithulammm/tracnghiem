const $ = (id) => document.getElementById(id);
const id = () => $("grade").value + "-" + $("slot").value,
  kid = () => $("bankGrade").value + "-" + $("bankSlot").value;
function esc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}
const fmt = (n) => Number(n).toFixed(2).replace(".", ",");
function setStatus(el, message, kind = "") {
  el.className = "status" + (kind ? " " + kind : "");
  el.textContent = message;
}
function download(name, data, type) {
  let url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { $, id, kid, fmt, setStatus, download, esc };
