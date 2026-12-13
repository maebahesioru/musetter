// クライアント全体の fetch に「401 を受けたら一度だけトークンを更新して再試行する」処理を差し込む。
//
// 背景: accessToken の寿命は15分で、期限切れのトークンを Authorization に載せたまま
// 各画面がデータ取得すると 401 になる。refreshToken Cookie（7日）は生きているのに、
// 画面ごとの取得と AuthContext の更新が競合して、放置タブでは /shop や
// /settings/privacy/blocked-by の中身が空のまま表示されていた。
// 各呼び出し側を書き換えると漏れが出るので、fetch 自体を1回ラップして塞ぐ。

import { authHeaders } from "./apiAuth";

export const AUTH_TOKEN_REFRESHED_EVENT = "auth:token-refreshed";

let installed = false;
let refreshInFlight: Promise<RefreshResult> | null = null;
let originalFetch: typeof window.fetch | null = null;

export interface RefreshResult {
  ok: boolean;
  accessToken?: string;
  status?: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestRefresh(): Promise<RefreshResult> {
  const doFetch = originalFetch ?? (typeof window !== "undefined" ? window.fetch.bind(window) : null);
  if (!doFetch) return { ok: false };
  try {
    const res = await doFetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { accessToken?: string };
    if (!data?.accessToken) return { ok: false, status: res.status };
    try {
      localStorage.setItem("accessToken", data.accessToken);
    } catch {
      // localStorage が使えない環境では state 側の更新のみに任せる
    }
    window.dispatchEvent(new CustomEvent(AUTH_TOKEN_REFRESHED_EVENT, { detail: data.accessToken }));
    return { ok: true, accessToken: data.accessToken, status: res.status };
  } catch {
    return { ok: false };
  }
}

/**
 * セッションのリフレッシュを1本化する。
 * 401 のときは別タブが先にローテーションして Cookie が更新された可能性があるため、
 * 少し待ってから一度だけ再試行する（旧トークンのままなら再試行も401で終わる）。
 */
export function refreshSessionTokens(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight;
  const run = async (): Promise<RefreshResult> => {
    const first = await requestRefresh();
    if (first.ok || first.status !== 401) return first;
    await delay(300);
    return await requestRefresh();
  };
  refreshInFlight = run().finally(() => {
    // 次の 401 のためにロックを解放する（連続 401 を1回のリフレッシュに束ねる）
    setTimeout(() => {
      refreshInFlight = null;
    }, 0);
  });
  return refreshInFlight;
}

export function installAuthFetchInterceptor(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const response = await originalFetch!(input, init);

    // 認証系エンドポイント自身の 401 は再試行しない（無限ループ防止）
    // verify-password は 401 自体が「パスワード不一致」の正しい応答なので再試行しない
    // （再試行すると本物のエラーが CSRF エラーに化ける）。
    const isAuthEndpoint = /\/api\/auth\/(refresh|login|login-key|signin|logout|signup|verify-password)/.test(url);
    if (response.status !== 401 || !url.includes("/api/") || isAuthEndpoint) {
      return response;
    }

    const refreshed = await refreshSessionTokens();
    if (!refreshed.ok) return response;

    // 呼び出し側が持っていたヘッダーを引き継ぎつつ、認証ヘッダーだけ新しくする。
    // 注意: Headers の小文字キー（x-csrf-token）を素のオブジェクトへコピーしたあとに
    // "X-CSRF-Token" を代入すると、大文字小文字違いで2値になり送信時に
    // "token, token" とカンマ結合されて CSRF 検証が必ず失敗する（403）。
    // Headers.set は大文字小文字を区別せず上書きするのでこちらを使う。
    const headers = new Headers(init?.headers || undefined);
    const fresh = authHeaders();
    if (fresh["Authorization"]) headers.set("Authorization", fresh["Authorization"]);
    if (fresh["X-CSRF-Token"]) headers.set("X-CSRF-Token", fresh["X-CSRF-Token"]);

    try {
      return await originalFetch!(input, { ...init, headers });
    } catch {
      return response;
    }
  };
}
