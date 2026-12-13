import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { isAllowedPushEndpoint, MAX_SUBSCRIPTIONS_PER_USER } from "@/lib/pushEndpoint";

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;

interface NormalizedSubscription { endpoint: string; p256dh: string; auth: string }

/** ブラウザが渡す PushSubscriptionJSON を検証して正規化する（不正値は null） */
function normalizeSubscription(value: unknown): NormalizedSubscription | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const sub = value as { endpoint?: unknown; keys?: unknown };
  if (typeof sub.endpoint !== "string") return null;
  const endpoint = sub.endpoint.trim();
  if (endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) return null;
  if (!isAllowedPushEndpoint(endpoint)) return null;
  if (!sub.keys || typeof sub.keys !== "object" || Array.isArray(sub.keys)) return null;
  const keys = sub.keys as { p256dh?: unknown; auth?: unknown };
  if (typeof keys.p256dh !== "string" || typeof keys.auth !== "string") return null;
  const p256dh = keys.p256dh.trim();
  const auth = keys.auth.trim();
  if (p256dh.length === 0 || p256dh.length > MAX_KEY_LENGTH) return null;
  if (auth.length === 0 || auth.length > MAX_KEY_LENGTH) return null;
  return { endpoint, p256dh, auth };
}


// プッシュ通知の購読を保存
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const body = await readJsonSafe(request);
    const subscription = normalizeSubscription(body.subscription);

    if (!subscription) {
      return NextResponse.json(
        { error: "購読情報の形式が不正です" },
        { status: 400 }
      );
    }
    
    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const db = await getDb();

    // 既存の購読を更新または新規作成
    const existingResult = db.exec(
      "SELECT id, user_id, p256dh, auth FROM push_subscriptions WHERE endpoint = ?",
      [subscription.endpoint]
    );

    if (existingResult.length > 0 && existingResult[0].values.length > 0) {
      const [existingId, existingUserId, existingP256dh, existingAuth] =
        existingResult[0].values[0] as [number, number, string, string];

      // 別アカウントの購読を、鍵を知らない第三者に奪われないよう、
      // 同じ購読鍵（同じブラウザ）からの再割当のみ許可する。
      const sameKeys =
        existingP256dh === subscription.p256dh && existingAuth === subscription.auth;
      if (Number(existingUserId) !== userId && !sameKeys) {
        return NextResponse.json(
          { error: "この購読は別のアカウントに登録されています" },
          { status: 409 }
        );
      }

      db.run(
        "UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ? WHERE id = ?",
        [userId, subscription.p256dh, subscription.auth, Number(existingId)]
      );
    } else {
      const countResult = db.exec(
        "SELECT COUNT(*) FROM push_subscriptions WHERE user_id = ?",
        [userId]
      );
      const currentCount = countResult.length > 0 ? Number(countResult[0].values[0][0]) : 0;
      if (currentCount >= MAX_SUBSCRIPTIONS_PER_USER) {
        return NextResponse.json(
          { error: "プッシュ購読数の上限に達しました" },
          { status: 429 }
        );
      }
      db.run(
        "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)",
        [
          userId,
          subscription.endpoint,
          subscription.p256dh,
          subscription.auth,
        ]
      );
    }

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Push subscribe error:", error);
    return NextResponse.json(
      { error: "Failed to save subscription" },
      { status: 500 }
    );
  }
}

// この端末の購読が現在のユーザーに紐づいているか（設定画面の表示用）
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const endpoint = (request.nextUrl.searchParams.get("endpoint") || "").trim();
    if (endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH || !isAllowedPushEndpoint(endpoint)) {
      return NextResponse.json({ error: "endpoint is required" }, { status: 400 });
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT 1 FROM push_subscriptions WHERE endpoint = ? AND user_id = ? LIMIT 1",
      [endpoint, authUser.userId]
    );
    const subscribed = result.length > 0 && result[0].values.length > 0;
    return NextResponse.json({ subscribed });
  } catch (error) {
    console.error("Push subscription status error:", error);
    return NextResponse.json({ error: "Failed to read subscription" }, { status: 500 });
  }
}

// 購読を解除
export async function DELETE(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const body = await readJsonSafe(request);
    const { endpoint } = body;

    if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) {
      return NextResponse.json(
        { error: "endpoint is required" },
        { status: 400 }
      );
    }

    const db = await getDb();
    // 自分の購読のみ削除可能
    db.run("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?", [endpoint, authUser.userId]);
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Push unsubscribe error:", error);
    return NextResponse.json(
      { error: "Failed to remove subscription" },
      { status: 500 }
    );
  }
}
