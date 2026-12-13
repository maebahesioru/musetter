import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { clampPostLength } from "@/lib/settings";
import { logAdminActivity } from "@/lib/adminActivityLog";

// システム設定取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const db = await getDb();
    
    // settings テーブルがなければ作成
    db.run(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    const result = db.exec("SELECT key, value FROM system_settings");
    const settings: Record<string, string> = {};
    
    if (result.length > 0) {
      result[0].values.forEach((row) => {
        settings[row[0] as string] = row[1] as string;
      });
    }

    // デフォルト値を設定
    const defaults = {
      maintenance_mode: "false",
      registration_enabled: "true",
      max_post_length: "500",
      announcement: "",
      announcement_type: "info",
    };

    return NextResponse.json({ ...defaults, ...settings });
  } catch (error) {
    console.error("Get settings error:", error);
    return NextResponse.json({ error: "Failed to get settings" }, { status: 500 });
  }
}

// システム設定更新
export async function POST(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const settings = await readJsonSafe(request);
    // 配列や null が来ると Object.entries で TypeError → 500 になるため弾く
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      return NextResponse.json({ error: "設定はオブジェクトで指定してください" }, { status: 400 });
    }
    const db = await getDb();

    // settings テーブルがなければ作成
    db.run(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 既知の設定キーのみ受け付ける（未知キーを保存すると設定テーブルが汚染される）
    const ALLOWED_KEYS = ["maintenance_mode", "registration_enabled", "max_post_length", "announcement", "announcement_type"];
    const ANNOUNCEMENT_TYPES = ["info", "success", "warning", "error"];
    const unknownKeys = Object.keys(settings).filter((k) => !ALLOWED_KEYS.includes(k));
    if (unknownKeys.length > 0) {
      return NextResponse.json({ error: "不明な設定キーです: " + unknownKeys.join(", ") }, { status: 400 });
    }

    const normalized: Record<string, string> = {};
    for (const [key, value] of Object.entries(settings)) {
      if (key === "maintenance_mode" || key === "registration_enabled") {
        const flag = String(value);
        if (flag !== "true" && flag !== "false") {
          return NextResponse.json({ error: key + " は true または false で指定してください" }, { status: 400 });
        }
        normalized[key] = flag;
      } else if (key === "max_post_length") {
        // 投稿文字数の上限は 1〜5000 にクランプして保存する
        normalized[key] = String(clampPostLength(value));
      } else if (key === "announcement") {
        const text = String(value);
        if (text.length > 1000) {
          return NextResponse.json({ error: "お知らせは1000文字以内で指定してください" }, { status: 400 });
        }
        normalized[key] = text;
      } else if (key === "announcement_type") {
        const type = String(value);
        if (!ANNOUNCEMENT_TYPES.includes(type)) {
          return NextResponse.json({ error: "announcement_type は info/success/warning/error のいずれかで指定してください" }, { status: 400 });
        }
        normalized[key] = type;
      }
    }

    for (const [key, value] of Object.entries(normalized)) {
      db.run(
        `INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))`,
        [key, value]
      );
    }

    await saveDb();
    await logAdminActivity("SETTINGS_UPDATE", "settings", undefined, Object.keys(normalized).join(", "));
    return NextResponse.json({ success: true, message: "設定を保存しました" });
  } catch (error) {
    console.error("Update settings error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
