import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdminSecret, readJson, aiError, resolveUserId } from "@/lib/aiAuth";
import { addCoins, getOrCreateWallet } from "@/lib/models/wallet";
import { TRANSACTION_TYPES } from "@/lib/db/schema-economy";

/**
 * 管理者用: 残高付与（ショップ検証等の残高付与用）。RESTのみでMCPには出さない。
 * { user_id | username, amount, reason? }
 * transactions に type=admin_grant で記録する。
 */
export async function POST(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const body = await readJson(request);
  const userId = typeof body.user_id === "number" ? body.user_id
    : typeof body.username === "string" ? await resolveUserId(body.username)
    : typeof body.user === "string" || typeof body.user === "number" ? await resolveUserId(String(body.user))
    : null;
  if (!userId) return aiError("user_id または username を指定してください", 400);
  const amount = typeof body.amount === "number" ? body.amount : NaN;
  if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
    return aiError("amount は1〜1000000の整数です", 400);
  }
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "";
  const db = await getDb();
  const r = db.exec("SELECT username FROM users WHERE id = ?", [userId]);
  if (!r.length || !r[0].values.length) return aiError("ユーザーが見つかりません", 404);
  const username = String(r[0].values[0][0]);
  await getOrCreateWallet(userId);
  const wallet = await addCoins(
    userId,
    amount,
    TRANSACTION_TYPES.ADMIN_GRANT,
    reason ? `管理者付与: ${reason}` : "管理者付与"
  );
  return NextResponse.json({
    granted: true,
    user_id: userId,
    username,
    amount,
    balance: wallet.balance,
    transaction_type: TRANSACTION_TYPES.ADMIN_GRANT,
  }, { status: 201 });
}
