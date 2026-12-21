export const adminOrigin = "http://127.0.0.1:48723";
export const localAdmin = typeof location !== "undefined" && location.origin === adminOrigin;
let token = "",
  expires = 0;
export const authorized = () => localAdmin && !!token && Date.now() < expires;
export async function adminRequest(action, body = {}) {
  if (!localAdmin || (action !== "login" && !authorized()))
    throw Error("Mở quản trị trên máy chủ và đăng nhập lại.");
  const res = await fetch("/admin/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) {
    if (res.status === 401 && action !== "login") endSession();
    const msg = {
      401: "Sai mật khẩu hoặc hết phiên.",
      403: "Không có quyền quản trị.",
      412: "Đã có thay đổi đồng thời. Mở lại quản trị.",
      429: "Sai nhiều lần. Thử lại sau một phút.",
    };
    throw Object.assign(
      Error(msg[res.status] || "Thao tác chưa thành công. Kiểm tra dữ liệu và kết nối Firebase."),
      { status: res.status },
    );
  }
  const data = await res.json();
  if (action === "login") {
    if (!data.token) throw Error("Không nhận được phiên quản trị.");
    token = data.token;
    expires = Date.now() + 30 * 60000;
  }
  return data;
}
export function endSession() {
  token = "";
  expires = 0;
  window.dispatchEvent(new Event("admin-end"));
}
export async function logout() {
  try {
    if (authorized()) await adminRequest("logout");
  } finally {
    endSession();
  }
}
