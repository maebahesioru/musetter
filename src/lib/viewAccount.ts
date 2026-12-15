"use client";

/**
 * 人間の閲覧ログインは httpOnly Cookie のセッション1つだけが正。
 * 旧 sikotter 由来の savedAccounts（localStorage に複数アカウントと
 * accessToken を保存して切り替える仕組み）は、サーバー側のセッションを
 * 変えずに表示だけ切り替えるため、削除済み・存在しないアカウントへ
 * 「ログインしたように見える」状態と重複表示を生んでいた。
 * そのため savedAccounts は読み捨てて消し、表示はサーバーの
 * /api/ai/session が返す現在のアカウントだけに合わせる。
 */

export interface ViewAccount {
  userId: string;
  username: string;
  displayName: string;
}

export function clearSavedAccounts(): void {
  try {
    localStorage.removeItem("savedAccounts");
  } catch {}
}

export function clearLocalAccount(): void {
  try {
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("avatarUrl");
    localStorage.removeItem("savedAccounts");
    sessionStorage.removeItem("user_avatar");
    sessionStorage.removeItem("notif_count");
  } catch {}
}

export function storeViewAccount(account: ViewAccount): void {
  try {
    localStorage.setItem("userId", account.userId);
    localStorage.setItem("username", account.username);
    localStorage.setItem("displayName", account.displayName);
    // 閲覧ログインに旧来の accessToken は不要。残すと別アカウントの
    // トークンで通知等を引く事故になるため消す。
    localStorage.removeItem("accessToken");
    localStorage.removeItem("savedAccounts");
  } catch {}
}

/**
 * サーバーの閲覧セッションと localStorage の表示を照合する。
 * - セッション有効: サーバーのアカウントで上書きして返す
 * - 401: 存在しない／削除済みアカウント表示を消して null を返す
 * - 通信失敗など: 一時的な失敗として undefined（表示は維持）
 */
export async function reconcileViewAccount(): Promise<ViewAccount | null | undefined> {
  clearSavedAccounts();
  let res: Response;
  try {
    res = await fetch("/api/ai/session", { credentials: "same-origin" });
  } catch {
    return undefined;
  }
  if (res.status === 401) {
    // 旧来の accessToken がある場合はそちらの認証経路に任せる
    // （存在しないユーザーは AuthContext の /api/users 404 で消える）。
    let hasAccessToken = false;
    try {
      hasAccessToken = !!localStorage.getItem("accessToken");
    } catch {}
    if (!hasAccessToken) clearLocalAccount();
    return null;
  }
  if (!res.ok) return undefined;
  try {
    const data = await res.json();
    if (!data?.user?.userId || !data?.user?.username) return undefined;
    const account: ViewAccount = {
      userId: String(data.user.userId),
      username: String(data.user.username),
      displayName: String(data.user.displayName || data.user.username),
    };
    storeViewAccount(account);
    return account;
  } catch {
    return undefined;
  }
}
