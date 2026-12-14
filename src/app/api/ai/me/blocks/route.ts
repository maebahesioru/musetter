import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser } from "@/lib/aiSerialize";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const cols = PUBLIC_USER_COLUMNS.split(", ").map((c) => "u." + c).join(", ");
  const blocked = db.exec(`SELECT ${cols} FROM user_blocks b JOIN users u ON u.id = b.blocked_user_id WHERE b.user_id = ? ORDER BY b.created_at DESC`, [auth.userId]);
  const muted = db.exec(`SELECT ${cols} FROM user_mutes m JOIN users u ON u.id = m.muted_user_id WHERE m.user_id = ? ORDER BY m.created_at DESC`, [auth.userId]);
  const map = (r: typeof blocked) => r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  return NextResponse.json({ blocked: map(blocked), muted: map(muted) });
}
