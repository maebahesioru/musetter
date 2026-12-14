import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { applyInviteBonus } from "@/lib/models/invite";
import { one } from "@/lib/aiOps";

// 自分の招待コード（なければ生成）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const me = one(db, "SELECT invite_code, invited_count FROM users WHERE id = ?", [auth.userId]);
  let code = me?.invite_code ? String(me.invite_code) : null;
  if (!code) {
    code = randomBytes(4).toString("hex").toUpperCase();
    db.run("UPDATE users SET invite_code = ? WHERE id = ?", [code, auth.userId]);
    await saveDb();
  }
  return NextResponse.json({ invite_code: code, invited_count: Number(me?.invited_count ?? 0) });
}
// 招待コード適用 { invite_code }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "invite", 5);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const code = typeof body.invite_code === "string" ? body.invite_code : "";
  if (!code) return aiError("invite_code が必要です", 400);
  const result = await applyInviteBonus(code, auth.userId);
  if (!result.success) return aiError(result.error || "招待処理に失敗しました", 400);
  return NextResponse.json({ applied: true, bonus: result.bonus });
}
