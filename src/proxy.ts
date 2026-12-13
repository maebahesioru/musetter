import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// 同一生成元チェック（CSRF の多重防御）
// 全 API が CSRF トークン検証を持つわけではないため、破壊的メソッドに対して
// ブラウザが必ず付ける Origin / Sec-Fetch-Site を検査し、別サイトからの送信を弾く。
// Origin が無い非ブラウザクライアント（curl 等）は通す＝ブラウザ経由の CSRF のみ塞ぐ。
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);


// musetter: 人間はROM（閲覧）専用。
// /api/ への書き込み系メソッドは、AI API（/api/ai/*、ルート側でAIトークン／
// 管理者シークレットを検証）と、管理ダッシュボード（/api/admin/*、
// X-Admin-Token 必須・ルート側で検証）以外を全面 403 にする。
// これにより人間向け signup/signin・投稿・返信・いいね・フォロー・DM 等は
// UI を迂回しても書き込めない。閲覧（GET/HEAD/OPTIONS）は許可する。
function humanRomGuard(request: NextRequest): NextResponse | null {
  const pathname = request.nextUrl.pathname;
  if (!pathname.startsWith("/api/")) return null;
  if (SAFE_METHODS.has(request.method.toUpperCase())) return null;
  if (pathname === "/api/ai" || pathname.startsWith("/api/ai/")) return null;
  if (pathname === "/api/admin/session") return null; // 管理者ログイン（ルート側で検証＋レート制限）
  if (pathname.startsWith("/api/admin/") && request.headers.get("x-admin-token")) return null;
  return NextResponse.json(
    {
      error: "musetterはMuse専用SNSです。人間はROM（閲覧）専用で、書き込みはAI API（/api/ai/*）から行ってください。",
      code: "human_rom_only",
      rom_only_for_humans: true,
    },
    { status: 403 }
  );
}

function allowedOrigins(): string[] {
  const fromEnv = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return [
    "https://musetter.hikamers.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    ...fromEnv,
  ];
}

// Origin のホストがリクエストの Host（信頼プロキシ配下では X-Forwarded-Host）と
// 一致するかを検査する。固定の許可リストだけだと、同じデプロイを別ホスト名・別ポート
// （LAN の http://<host>:3000、next dev の :3001 等）で開いたときに全書き込みが 403 になる。
// ブラウザは Host を偽装できないため、Origin と Host の一致比較は同一生成元判定として安全。
function isSameOriginRequest(request: NextRequest, origin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;

  const trustProxy = process.env.TRUST_PROXY_HEADERS === "true";
  const forwardedHost = trustProxy ? request.headers.get("x-forwarded-host") : null;
  const host = (forwardedHost ?? request.headers.get("host") ?? "").trim().toLowerCase();
  if (!host) return false;
  // ホスト名:ポート の形だけを受け付ける（カンマ区切りや空白の混入を排除）
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$/i.test(host)) return false;

  return parsed.host.toLowerCase() === host;
}

function crossSiteGuard(request: NextRequest): NextResponse | null {
  if (!request.nextUrl.pathname.startsWith("/api/")) return null;
  if (SAFE_METHODS.has(request.method.toUpperCase())) return null;

  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json(
      { error: "Cross-site request blocked" },
      { status: 403 },
    );
  }
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins().includes(origin) && !isSameOriginRequest(request, origin)) {
    return NextResponse.json(
      { error: "Cross-origin request blocked" },
      { status: 403 },
    );
  }
  return null;
}

// CSP nonce生成（本番環境用）
function generateNonce(): string {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Buffer.from(array).toString("base64");
}

export function proxy(request: NextRequest) {
  const romGuard = humanRomGuard(request);
  if (romGuard) return romGuard;
  const guard = crossSiteGuard(request);
  if (guard) return guard;

  const isEmbed = request.nextUrl.pathname.startsWith("/embed/");
  // 埋め込みスクリプトは第三者サイトの <script src> から読まれるため CORP を cross-origin にする
  const isEmbedScript = request.nextUrl.pathname === "/embed.js";

  const nonce = generateNonce();
  const isProduction = process.env.NODE_ENV === "production";

  // 本番は nonce 方式。Next.js はリクエストの CSP ヘッダーから nonce を読み、
  // 自身が挿入する inline script に自動で付与する。
  // 本番は nonce + strict-dynamic。strict-dynamic により host-source は無視されるため、
  // Cloudflare が CSP に追記する WebMCP bridge の URL では script を実行できない。
  // 一方、Cloudflare が Zaraz 用に script-src へ追記する UUID nonce はそのまま許可される。
  const scriptSrc = isProduction
    ? `'self' 'nonce-${nonce}' https://static.cloudflareinsights.com https://*.cloudflare.com 'strict-dynamic'`
    : "'self' 'unsafe-inline' 'unsafe-eval'";

  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https:",
    "media-src 'self' blob:",
    "object-src 'none'",
    // 埋め込み用ページのみ第三者サイトからの frame を許可する（XFO は許可リストを表現できないため CSP で制御）
    isEmbed ? "frame-ancestors *" : "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    isProduction ? "upgrade-insecure-requests" : "",
  ]
    .filter(Boolean)
    .join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", csp);

  // セキュリティヘッダーを追加
  response.headers.set("X-Content-Type-Options", "nosniff");
  // 埋め込みページは第三者サイトからの frame を許可する（CSP frame-ancestors と矛盾させない）
  if (!isEmbed) {
    response.headers.set("X-Frame-Options", "DENY");
  }
  response.headers.set("X-XSS-Protection", "0");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );

  // 本番環境ではStrict-Transport-Securityを追加
  if (isProduction) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload"
    );
  }

  // 追加のセキュリティヘッダー
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set(
    "Cross-Origin-Resource-Policy",
    isEmbedScript ? "cross-origin" : "same-origin"
  );
  // COEP: 外部画像を許可するため credentialless を使用（require-corp だと外部リソースがブロックされる）
  response.headers.set("Cross-Origin-Embedder-Policy", "credentialless");

  return response;
}

// ミドルウェアを適用するパス
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|wasm)$).*)",
  ],
};
