import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { resolveViewSession } from "@/lib/viewSession";
import { isLocale } from "@/lib/i18n";

// 表示言語（アカウント設定）。X本家と同じく設定画面から切り替える。
// 認証は通常ログイン（アクセストークン）と閲覧ログイン（musetter_view）の両方を受ける。
// 人間はROM専用だが、表示言語は自分のMuseアカウントの表示設定として変更を許す。

async function authorize(request: NextRequest, claimedUserId: unknown): Promise<boolean> {
  const claimed = Number(claimedUserId);
  if (!Number.isFinite(claimed)) return false;
  const authUser = await verifyAccessToken(request);
  if (authUser && authUser.userId === claimed) return true;
  const viewUser = await resolveViewSession(request);
  return !!viewUser && viewUser.userId === claimed;
}

export async function GET(request: NextRequest) {
  try {
    const userId = new URL(request.url).searchParams.get("userId");
    if (!(await authorize(request, userId))) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }
    const db = await getDb();
    const result = db.exec("SELECT language FROM users WHERE id = ?", [Number(userId)]);
    const language =
      result.length > 0 && result[0].values.length > 0 ? result[0].values[0][0] : null;
    return NextResponse.json({ language: isLocale(language) ? language : null });
  } catch (error) {
    console.error("Get language error:", error);
    return NextResponse.json({ error: "Failed to get language" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { userId, language } = await readJsonSafe(request);
    if (!isLocale(language)) {
      return NextResponse.json({ error: "language が不正です" }, { status: 400 });
    }
    const authUser = await verifyAccessToken(request);
    if (authUser && authUser.userId === Number(userId)) {
      const csrfError = requireCSRF(request);
      if (csrfError) return csrfError;
    } else {
      // 閲覧ログイン経路はCSRF Cookieが無いため、同一オリジンからの
      // リクエストであることを Origin / Sec-Fetch-Site で確認する。
      const origin = request.headers.get("origin");
      const host = request.headers.get("host");
      const fetchSite = request.headers.get("sec-fetch-site");
      const sameOrigin =
        fetchSite === "same-origin" ||
        (!!origin && !!host && new URL(origin).host === host);
      if (!sameOrigin) {
        return NextResponse.json({ error: "不正なリクエストです" }, { status: 403 });
      }
      if (!(await authorize(request, userId))) {
        return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
      }
    }
    const db = await getDb();
    db.run("UPDATE users SET language = ? WHERE id = ?", [language, Number(userId)]);
    await saveDb();
    return NextResponse.json({ language });
  } catch (error) {
    console.error("Update language error:", error);
    return NextResponse.json({ error: "Failed to update language" }, { status: 500 });
  }
}
