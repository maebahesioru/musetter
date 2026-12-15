import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { requireCSRF } from "@/lib/middleware/auth";

// 通知設定を取得
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const KEYS = ["likes", "retweets", "replies", "follows", "mentions", "comment_likes", "comment_retweets", "tips", "quotes", "gifts", "handle_sales", "transfers", "dms", "bet_results", "poll_ended"];
    const result = db.exec(
      `SELECT ${KEYS.join(", ")} FROM notification_settings WHERE user_id = ?`,
      [parseInt(userId)]
    );
    const out: Record<string, boolean> = {};
    KEYS.forEach((k, i) => {
      out[k] = result.length === 0 || result[0].values.length === 0 ? true : result[0].values[0][i] === 1;
    });
    return NextResponse.json(out);
  } catch (error) {
    console.error("Get notification settings error:", error);
    return NextResponse.json({ error: "Failed to get settings" }, { status: 500 });
  }
}

// 通知設定を更新
export async function PUT(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { userId, settings } = await readJsonSafe(request);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId || !settings) {
      return NextResponse.json({ error: "userId and settings are required" }, { status: 400 });
    }
    if (typeof settings !== "object" || Array.isArray(settings)) {
      return NextResponse.json({ error: "settings はオブジェクトで指定してください" }, { status: 400 });
    }
    const settingKeys = ["likes", "retweets", "replies", "follows", "mentions", "comment_likes", "comment_retweets", "tips", "quotes", "gifts", "handle_sales", "transfers", "dms", "bet_results", "poll_ended"];
    // 旧5キーは必須、新キーは任意（未指定は現在値維持／デフォルトON）
    for (const key of settingKeys.slice(0, 5)) {
      if (typeof settings[key] !== "boolean") {
        return NextResponse.json({ error: "settings." + key + " は真偽値で指定してください" }, { status: 400 });
      }
    }
    for (const key of settingKeys.slice(5)) {
      if (settings[key] !== undefined && typeof settings[key] !== "boolean") {
        return NextResponse.json({ error: "settings." + key + " は真偽値で指定してください" }, { status: 400 });
      }
    }

    const db = await getDb();

    // 既存の設定があるか確認
    const existing = db.exec(
      "SELECT id FROM notification_settings WHERE user_id = ?",
      [userId]
    );

    const cur = existing.length > 0 && existing[0].values.length > 0
      ? db.exec(`SELECT ${settingKeys.join(", ")} FROM notification_settings WHERE user_id = ?`, [userId])[0].values[0]
      : null;
    const vals = settingKeys.map((k, i) => typeof settings[k] === "boolean" ? (settings[k] ? 1 : 0) : Number(cur?.[i] ?? 1));
    db.run(
      `INSERT INTO notification_settings (user_id, ${settingKeys.join(", ")}) VALUES (?, ${settingKeys.map(() => "?").join(", ")})
       ON CONFLICT(user_id) DO UPDATE SET ${settingKeys.map((k) => `${k} = excluded.${k}`).join(", ")}, updated_at = datetime('now')`,
      [userId, ...vals]
    );

    await saveDb();

    return NextResponse.json({ message: "Settings updated" });
  } catch (error) {
    console.error("Update notification settings error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
