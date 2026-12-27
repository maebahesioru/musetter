import { NextRequest, NextResponse } from "next/server";

import { logAudit } from "@/lib/audit";
import { readFormDataLimited } from "@/lib/body";
import { getDb, saveDb, val } from "@/lib/db";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { hashOpaqueToken } from "@/lib/tokenHash";

const to = (r: NextRequest, query: string, status = 307) =>
  NextResponse.redirect(new URL("/?modal=login&" + query, getSiteBaseUrl(r)), status);
const problem = (token: unknown) =>
  typeof token !== "string" || !token ? "missing" : /^[a-f0-9]{64}$/i.test(token) ? "" : "invalid";

export const GET = (r: NextRequest) => {
  const token = r.nextUrl.searchParams.get("token"),
    bad = problem(token);
  return bad
    ? to(r, `verify_error=${bad}_token`)
    : new NextResponse(
        `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>メールアドレスの確認 - Musetter</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f172a; color: #e2e8f0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: min(92vw, 420px); padding: 32px; border-radius: 16px; background: #1e293b; box-shadow: 0 12px 40px rgba(0,0,0,.35); text-align: center; }
  h1 { margin: 0 0 12px; font-size: 1.35rem; }
  p { margin: 0 0 24px; line-height: 1.7; color: #cbd5e1; }
  button { width: 100%; padding: 14px 18px; border: 0; border-radius: 10px; background: #3b82f6; color: #fff; font-size: 1rem; font-weight: 700; cursor: pointer; }
  button:hover { background: #2563eb; }
</style>
</head>
<body>
<main>
  <h1>メールアドレスの確認</h1>
  <p>下のボタンを押すと、このメールアドレスの確認が完了します。</p>
  <form method="post" action="/api/auth/verify">
    <input type="hidden" name="token" value="${token}">
    <button type="submit">メールアドレスを確認する</button>
  </form>
</main>
</body>
</html>`,
        {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "x-frame-options": "DENY",
            "referrer-policy": "no-referrer",
          },
        },
      );
};

export const POST = async (r: NextRequest) => {
  try {
    const form = await readFormDataLimited(r, 16 * 1024),
      given = form?.get("token"),
      token = typeof given === "string" ? given : "",
      bad = form ? problem(given) : "invalid";
    await getDb();
    if (bad) return to(r, `verify_error=${bad}_token`, 303);
    const userId = val(
      "UPDATE users SET email_verified = 1, verification_token = NULL, verification_token_expiry = NULL WHERE verification_token = ? AND verification_token_expiry > datetime('now') RETURNING id",
      hashOpaqueToken(token),
    );
    if (!userId) return to(r, "verify_error=expired_token", 303);
    saveDb();
    logAudit("USER_EMAIL_VERIFIED", { userId, details: `Email verified for user ${userId}` });
    return to(r, "verified=true", 303);
  } catch (error) {
    console.error("Verification error:", error);
    return to(r, "verify_error=server_error", 303);
  }
};
