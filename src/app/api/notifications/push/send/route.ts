import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import webpush from "web-push";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { isAllowedPushEndpoint } from "@/lib/pushEndpoint";

// VAPID キーの設定
const VAPID_PUBLIC_KEY =
  process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@sikotter.com";

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

interface PushPayload {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  actions?: Array<{ action: string; title: string }>;
}

/** 通知クリック先を同一オリジンのパスに限定する（外部URLへの誘導を防ぐ） */
function safeNotificationUrl(value: unknown): string {
  const candidate = typeof value === "string" ? value.trim() : "";
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return "/notifications";
  try {
    const base = "https://sikotter.invalid";
    const parsed = new URL(candidate, base);
    if (parsed.origin !== base) return "/notifications";
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return "/notifications";
  }
}

// プッシュ通知を送信（内部API）
export async function POST(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    // 内部APIキーの検証（INTERNAL_API_KEY が設定されている場合のみ必須。
    // 未設定時に無条件401となって内部APIが恒久停止するのを避ける。管理者トークンは別途 requireAdmin で検証済み）
    const internalApiKey = process.env.INTERNAL_API_KEY;
    const authHeader = request.headers.get("x-internal-api-key");
    if (internalApiKey && authHeader !== internalApiKey) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await readJsonSafe(request);
    const { userId, payload } = body as { userId: number; payload: PushPayload };

    if (!userId || !payload) {
      return NextResponse.json(
        { error: "userId and payload are required" },
        { status: 400 }
      );
    }

    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      return NextResponse.json(
        { error: "Push notifications are not configured" },
        { status: 501 }
      );
    }

    const db = await getDb();

    // ユーザーの購読情報を取得
    const subscriptionsResult = db.exec(
      "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
      [userId]
    );

    if (subscriptionsResult.length === 0 || subscriptionsResult[0].values.length === 0) {
      return NextResponse.json({ success: true, sent: 0, message: "No subscriptions found" });
    }

    const subscriptions = subscriptionsResult[0].values
      .map((row) => ({
        endpoint: row[0] as string,
        keys: {
          p256dh: row[1] as string,
          auth: row[2] as string,
        },
      }))
      .filter((subscription) => isAllowedPushEndpoint(subscription.endpoint));
    const skipped = subscriptionsResult[0].values.length - subscriptions.length;
    const notificationUrl = safeNotificationUrl(payload.url);

    let sentCount = 0;
    const failedEndpoints: string[] = [];

    for (const subscription of subscriptions) {
      try {
        await webpush.sendNotification(
          subscription,
          JSON.stringify({
            title: payload.title,
            body: payload.body,
            url: notificationUrl,
            icon: payload.icon || "/logo.png",
            actions: payload.actions || [],
          })
        );
        sentCount++;
      } catch (error: unknown) {
        console.error("Push notification error:", error);
        // 410 Gone または 404 の場合は購読を削除
        if (error && typeof error === "object" && "statusCode" in error) {
          const statusCode = (error as { statusCode: number }).statusCode;
          if (statusCode === 410 || statusCode === 404) {
            failedEndpoints.push(subscription.endpoint);
          }
        }
      }
    }

    // 無効な購読を削除
    if (failedEndpoints.length > 0) {
      for (const endpoint of failedEndpoints) {
        db.run("DELETE FROM push_subscriptions WHERE endpoint = ?", [endpoint]);
      }
      await saveDb();
    }

    return NextResponse.json({
      success: true,
      sent: sentCount,
      failed: failedEndpoints.length,
      skipped,
    });
  } catch (error) {
    console.error("Send push notification error:", error);
    return NextResponse.json(
      { error: "Failed to send push notification" },
      { status: 500 }
    );
  }
}
