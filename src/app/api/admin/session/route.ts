import { NextRequest, NextResponse } from "next/server";
import { issueAdminSessionToken, isValidAdminToken } from "@/lib/middleware/adminAuth";
import { checkRateLimit, resetRateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/middleware/auth";
import { readJsonLimited } from "@/lib/middleware/readBodyLimited";

/**
 * 管理者ログイン。ID/パスワードを検証し、ブラウザに保存させるのは
 * パスワードではなく12時間有効の署名付きトークンにする。
 */
export async function POST(request: NextRequest) {
  try {
    const limited = checkRateLimit(`admin-login:${getClientIp(request)}`, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 10,
    });
    if (!limited.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await readJsonLimited(request, 8 * 1024);
    if (body === null) {
      return NextResponse.json({ error: "リクエストが不正です" }, { status: 400 });
    }
    const id = typeof body?.id === "string" ? body.id : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!id || !password) {
      return NextResponse.json({ error: "IDとパスワードを入力してください" }, { status: 400 });
    }

    const legacyToken = Buffer.from(`${id}:${password}`, "utf8").toString("base64");
    if (!isValidAdminToken(legacyToken)) {
      // 失敗のみを管理者ID単位で数える。cf-connecting-ip は詐称できるため、
      // IP単位の制限だけではパスワード総当たりを止められない。
      // 正しいパスワードはロック中でも通す（第三者が失敗を積んで管理者を締め出すDoSを防ぐ）。
      const idLimit = checkRateLimit(`admin-login-id:${id.toLowerCase()}`, {
        windowMs: 15 * 60 * 1000,
        maxRequests: 10,
      });
      if (!idLimit.allowed) {
        return NextResponse.json(
          { error: "試行回数が多すぎます。しばらく待ってから再試行してください。" },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: "IDまたはパスワードが正しくありません" }, { status: 401 });
    }
    // 成功したら失敗カウントを戻す
    resetRateLimit(`admin-login-id:${id.toLowerCase()}`);

    const session = issueAdminSessionToken();
    if (!session) {
      return NextResponse.json({ error: "管理セッションを発行できません" }, { status: 500 });
    }

    return NextResponse.json({ token: session.token, expiresAt: session.expiresAt });
  } catch {
    return NextResponse.json({ error: "ログインに失敗しました" }, { status: 500 });
  }
}
