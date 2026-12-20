import { $, download, setStatus } from "../utils/dom.js";
import {
  LEARN_SCHEMA,
  LEARN_URL,
  alreadyInSnapshot,
  explainLearnQueue,
  learnAll,
  learnClear,
  learnMarkSent,
  sendLearnQueue,
} from "../services/learning-db.js";
import { state } from "../state/store.js";
import { request } from "../services/firebase.js";

export function createLearnDialog() {
  let learnBusy = false;
  function learnStatus(msg, kind = "") {
    setStatus($("learnStatus"), msg, kind);
  }
  async function refreshLearn() {
    try {
      let rows = await learnAll();
      $("learnGroups").textContent = rows.length;
      $("learnCells").textContent = rows.reduce((n, r) => n + r.payload.cells.length, 0);
      $("learnPending").textContent = rows.filter((r) => !r.sent).length;
      let groups = rows.map((r) => r.payload),
        cells = groups.flatMap((g) => g.cells),
        marked = cells.filter((c) => c.marked === 1).length;
      $("learnStats").textContent =
        `${new Set(groups.map((g) => g.sheet)).size} lượt phiếu · ${marked} ô tô · ${cells.length - marked} ô không tô · ${groups.filter((g) => g.reason === "warning").length} nhóm cảnh báo · ${groups.filter((g) => g.reason === "correction").length} nhóm đã sửa.`;
      $("learnSections").textContent =
        "" +
        ["I", "II", "III"]
          .map(
            (s) =>
              s +
              ": " +
              groups.filter((g) => g.section === s).reduce((n, g) => n + g.cells.length, 0) +
              " ô",
          )
          .join(" · ");
      return rows;
    } catch (e) {
      learnStatus("Kho mẫu không khả dụng: " + e.message, "warn");
      return null;
    }
  }
  function setLearnBusy(b) {
    learnBusy = b;
    for (let id of ["learnUpload", "learnExport", "learnDelete", "learnClose"]) $(id).disabled = b;
  }

  function mount() {
    $("learnEnabled").onchange = (e) => {
      state.learnEnabled = e.target.checked;
    };
    $("learnOpen").onclick = () => {
      $("learnEnabled").checked = state.learnEnabled;
      $("learnDialog").showModal();
      refreshLearn();
    };
    $("learnClose").onclick = () => {
      if (!learnBusy) $("learnDialog").close();
    };
    $("learnDialog").addEventListener("cancel", (e) => {
      if (learnBusy) e.preventDefault();
    });
    $("learnExport").onclick = async () => {
      if (learnBusy) return;
      setLearnBusy(true);
      try {
        let rows = await learnAll();
        download(
          "omr_v14_mau_da_xac_minh.json",
          JSON.stringify(
            {
              schema: LEARN_SCHEMA,
              groups: rows.map((r) => ({ id: r.id, ...r.payload })),
            },
            null,
            2,
          ),
          "application/json",
        );
        learnStatus("Đã xuất " + rows.length + " nhóm.", "ok");
      } catch (e) {
        learnStatus("Không xuất được: " + e.message, "warn");
      } finally {
        setLearnBusy(false);
      }
    };
    $("learnDelete").onclick = async () => {
      if (
        learnBusy ||
        !confirm(
          "Xóa tất cả mẫu trên thiết bị này? Mẫu đã gửi Firebase không bị xóa. Nên xuất JSON trước.",
        )
      )
        return;
      setLearnBusy(true);
      try {
        await learnClear();
        await refreshLearn();
        learnStatus("Đã xóa mẫu cục bộ.", "ok");
      } catch (e) {
        learnStatus(e.message, "warn");
      } finally {
        setLearnBusy(false);
      }
    };
    $("learnUpload").onclick = async () => {
      if (
        learnBusy ||
        !confirm(
          "Gửi các mẫu ô tô đã xác minh lên nhánh Firebase dùng chung? Không gửi tên, điểm, số phách hoặc ảnh toàn phiếu. Chỉ gửi nếu nhà trường cho phép.",
        )
      )
        return;
      setLearnBusy(true);
      try {
        const rows = (await learnAll()).filter((r) => !r.sent);
        if (!rows.length) {
          learnStatus("Không có mẫu chờ gửi.", "ok");
          return;
        }
        const result = await sendLearnQueue(
          rows,
          async (id, payload) => {
            if (await alreadyInSnapshot(id, payload)) return "snapshot";
            await request(LEARN_URL + "/" + id + ".json", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            return "uploaded";
          },
          learnMarkSent,
          (i, total, sent, failed) =>
            learnStatus(
              "Đang xử lý " +
                i +
                "/" +
                total +
                " nhóm · " +
                sent +
                " hoàn tất · " +
                failed +
                " lỗi…",
            ),
        );
        const notice = explainLearnQueue(result);
        learnStatus(notice.message, notice.kind);
      } catch (e) {
        learnStatus("Không gửi được: " + e.message + ". Mẫu vẫn giữ trên máy.", "warn");
      } finally {
        await refreshLearn();
        setLearnBusy(false);
      }
    };
  }

  return { mount, refreshLearn };
}
