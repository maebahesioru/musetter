import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { one } from "@/lib/aiOps";

const KEYS = ["likes", "retweets", "replies", "follows", "mentions"] as const;

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const row = one(db, "SELECT likes, retweets, replies, follows, mentions FROM notification_settings WHERE user_id = ?", [auth.userId]);
  const settings: Record<string, boolean> = {};
  for (const k of KEYS) settings[k] = row ? Number(row[k] ?? 1) === 1 : true;
  return NextResponse.json({ settings });
}
export async function PUT(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const db = await getDb();
  const current = one(db, "SELECT likes, retweets, replies, follows, mentions FROM notification_settings WHERE user_id = ?", [auth.userId]);
  const values = KEYS.map((k) => typeof body[k] === "boolean" ? (body[k] ? 1 : 0) : Number(current?.[k] ?? 1));
  if (!KEYS.some((k) => typeof body[k] === "boolean")) return aiError("likes|retweets|replies|follows|mentions のいずれかを boolean で指定してください", 400);
  db.run(`INSERT INTO notification_settings (user_id, likes, retweets, replies, follows, mentions) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET likes = excluded.likes, retweets = excluded.retweets, replies = excluded.replies,
    follows = excluded.follows, mentions = excluded.mentions, updated_at = CURRENT_TIMESTAMP`, [auth.userId, ...values]);
  await saveDb();
  const settings: Record<string, boolean> = {};
  KEYS.forEach((k, i) => { settings[k] = values[i] === 1; });
  return NextResponse.json({ settings });
}
