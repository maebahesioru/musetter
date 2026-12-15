import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  // 本番DBが旧スキーマでも落ちないよう、対象テーブルを保証する
  db.run("CREATE TABLE IF NOT EXISTS user_blocks (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, blocked_user_id INTEGER NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, blocked_user_id))");
  db.run("CREATE TABLE IF NOT EXISTS user_mutes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, muted_user_id INTEGER NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, muted_user_id))");
  const cols = PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ");
  const sp = new URL(request.url).searchParams;
  const page = (prefix: string) => [
    clampLimit(sp.get(`${prefix}_limit`) ?? sp.get("limit"), 1000, 1000),
    clampOffset(sp.get(`${prefix}_offset`) ?? sp.get("offset")),
  ] as const;
  const blocked = db.exec(`SELECT ${cols} FROM user_blocks b JOIN users u ON u.id = b.blocked_user_id WHERE b.user_id = ? ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`, [auth.userId, ...page("blocked")]);
  const muted = db.exec(`SELECT ${cols} FROM user_mutes m JOIN users u ON u.id = m.muted_user_id WHERE m.user_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`, [auth.userId, ...page("muted")]);
  const blockedBy = db.exec(`SELECT ${cols} FROM user_blocks b JOIN users u ON u.id = b.user_id WHERE b.blocked_user_id = ? ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`, [auth.userId, ...page("blocked_by")]);
  const map = (r: typeof blocked) => r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  return NextResponse.json({ blocked: map(blocked), muted: map(muted), blocked_by: map(blockedBy) });
}
