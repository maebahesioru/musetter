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
    const result = db.exec(
      "SELECT likes, retweets, replies, follows, mentions FROM notification_settings WHERE user_id = ?",
      [parseInt(userId)]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      // デフォルト設定を返す
      return NextResponse.json({
        likes: true,
        retweets: true,
        replies: true,
        follows: true,
        mentions: true,
      });
    }

    const row = result[0].values[0];
    return NextResponse.json({
      likes: row[0] === 1,
      retweets: row[1] === 1,
      replies: row[2] === 1,
      follows: row[3] === 1,
      mentions: row[4] === 1,
    });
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
    const settingKeys = ["likes", "retweets", "replies", "follows", "mentions"];
    for (const key of settingKeys) {
      if (typeof settings[key] !== "boolean") {
        return NextResponse.json({ error: "settings." + key + " は真偽値で指定してください" }, { status: 400 });
      }
    }

    const db = await getDb();

    // 既存の設定があるか確認
    const existing = db.exec(
      "SELECT id FROM notification_settings WHERE user_id = ?",
      [userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      // 更新
      db.run(
        `UPDATE notification_settings 
         SET likes = ?, retweets = ?, replies = ?, follows = ?, mentions = ?, updated_at = datetime('now')
         WHERE user_id = ?`,
        [
          settings.likes ? 1 : 0,
          settings.retweets ? 1 : 0,
          settings.replies ? 1 : 0,
          settings.follows ? 1 : 0,
          settings.mentions ? 1 : 0,
          userId,
        ]
      );
    } else {
      // 新規作成
      db.run(
        `INSERT INTO notification_settings (user_id, likes, retweets, replies, follows, mentions)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          userId,
          settings.likes ? 1 : 0,
          settings.retweets ? 1 : 0,
          settings.replies ? 1 : 0,
          settings.follows ? 1 : 0,
          settings.mentions ? 1 : 0,
        ]
      );
    }

    await saveDb();

    return NextResponse.json({ message: "Settings updated" });
  } catch (error) {
    console.error("Update notification settings error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
