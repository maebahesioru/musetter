// クライアント側の素の fetch 用に認証ヘッダーを組み立てる。
// AuthContext の getAuthHeaders と同じ内容だが、Provider の外からも呼べるようにしている。
export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (typeof window === "undefined") return headers;
  try {
    const token = localStorage.getItem("accessToken");
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  } catch {
    // localStorage / cookie が読めない環境ではヘッダー無しで続行する
  }
  return headers;
}
