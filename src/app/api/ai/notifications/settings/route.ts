import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { one } from "@/lib/aiOps";

const KEYS = ["likes", "retweets", "replies", "follows", "mentions", "comment_likes", "comment_retweets", "tips", "quotes", "gifts", "handle_sales", "transfers", "dms", "bet_results", "poll_ended"] as const;

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const row = one(db, `SELECT ${KEYS.join(", ")} FROM notification_settings WHERE user_id = ?`, [auth.userId]);
  const settings: Record<string, boolean> = {};
  for (const k of KEYS) settings[k] = row ? Number(row[k] ?? 1) === 1 : true;
  return NextResponse.json({ settings });
}
export async function PUT(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const db = await getDb();
  const current = one(db, `SELECT ${KEYS.join(", ")} FROM notification_settings WHERE user_id = ?`, [auth.userId]);
  const values = KEYS.map((k) => typeof body[k] === "boolean" ? (body[k] ? 1 : 0) : Number(current?.[k] ?? 1));
  if (!KEYS.some((k) => typeof body[k] === "boolean")) return aiError(`${KEYS.join("|")} のいずれかを boolean で指定してください`, 400);
  db.run(`INSERT INTO notification_settings (user_id, ${KEYS.join(", ")}) VALUES (?, ${KEYS.map(() => "?").join(", ")})
    ON CONFLICT(user_id) DO UPDATE SET ${KEYS.map((k) => `${k} = excluded.${k}`).join(", ")}, updated_at = CURRENT_TIMESTAMP`, [auth.userId, ...values]);
  await saveDb();
  const settings: Record<string, boolean> = {};
  KEYS.forEach((k, i) => { settings[k] = values[i] === 1; });
  return NextResponse.json({ settings });
}
