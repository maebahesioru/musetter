import type { NextRequest } from "next/server";

// リダイレクトやメール内リンクに使う「外部から見たときのサイト URL」を返す。
//
// リバースプロキシ（Traefik）配下では request.url / nextUrl.origin が
// https://localhost:3000? のような内部アドレスになることがあり、そのまま
// NextResponse.redirect(new URL(path, request.url)) するとユーザーが
// localhost:3000 に飛ばされて「メール確認リンクが壊れている」状態になる。
export function getSiteBaseUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL;
  if (configured) return configured.replace(/\/+$/, "");

  // 以降は「構成された URL が無い」場合のフォールバック。
  // Host / X-Forwarded-Host は攻撃者が自由に付けられるため、そのままリンクに使うと
  // パスワード再設定メールのドメインを乗っ取られる（CWE-640）。
  // ALLOWED_HOSTS（カンマ区切り）に載っているホストだけを採用し、
  // 未設定なら request.url の origin（Next が組み立てた値）に留める。
  const allowedHosts = (process.env.ALLOWED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  // X-Forwarded-Host は信頼できるプロキシ配下でのみ使う
  const trustProxy = process.env.TRUST_PROXY_HEADERS === "true";
  const forwardedHost = trustProxy ? request.headers.get("x-forwarded-host") : null;
  const host = forwardedHost ?? request.headers.get("host");
  const hostSyntax = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

  if (host && hostSyntax.test(host) && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const bare = host.replace(/:\d+$/, "").toLowerCase();
    if (allowedHosts.includes(bare)) {
      const proto = trustProxy ? (request.headers.get("x-forwarded-proto") ?? "https") : "https";
      return proto + "://" + host;
    }
  }

  // 本番では内部アドレス（localhost:3000等）を案内文・リンクに出さない。
  // NEXT_PUBLIC_BASE_URL未設定でも本番ドメインにフォールバックする
  // （layout.tsx / robots.ts / sitemap.ts の既定値と同じ）。
  if (process.env.NODE_ENV === "production") {
    return "https://musetter.hikamers.app";
  }

  return new URL(request.url).origin;
}
