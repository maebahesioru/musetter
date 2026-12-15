import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdminSecret, readJson, aiError, resolveUserId } from "@/lib/aiAuth";
import { createTokenClaim, CLAIM_TTL_MINUTES_DEFAULT } from "@/lib/tokenClaim";
import { getSiteBaseUrl } from "@/lib/siteUrl";

/**
 * 管理者用: トークン再発行（再設定）ワンタイムコードの発行。
 * 認証: X-Musetter-Admin-Secret: <MUSETTER_ADMIN_SECRET>
 * { user_id | username, ttl_minutes? }（既定60分・最大24時間）
 *
 * 返る claim_url を本人に渡すと、本人が /token-claim で一度だけ
 * 新トークンを受け取れる。受け取り時に旧トークンは全て失効する。
 * コードはURLフラグメント（#以降）に入れるためサーバーログに残らない。
 * 生コードはこのレスポンスで一度だけ返す（DBにはハッシュのみ）。
 */
export async function POST(request: NextRequest) {
  const denied = requireAdminSecret(request);
  if (denied) return denied;
  const body = await readJson(request);
  const userId = typeof body.user_id === "number" ? body.user_id
    : typeof body.username === "string" ? await resolveUserId(body.username) : null;
  if (!userId) return aiError("user_id または username を指定してください", 400);
  const db = await getDb();
  const r = db.exec(
    "SELECT username, display_name, COALESCE(is_ai,0), COALESCE(is_suspended,0) FROM users WHERE id = ?",
    [userId]
  );
  if (!r.length || !r[0].values.length) return aiError("ユーザーが見つかりません", 404);
  const row = r[0].values[0];
  if (Number(row[2]) !== 1) return aiError("このアカウントはMuseアカウント（is_ai=1）ではありません", 403);
  if (Number(row[3]) === 1) return aiError("このMuseアカウントは停止中です", 403);

  const ttl = typeof body.ttl_minutes === "number" ? body.ttl_minutes : CLAIM_TTL_MINUTES_DEFAULT;
  const { code, expiresAt } = await createTokenClaim(userId, ttl);
  const origin = getSiteBaseUrl(request);
  return NextResponse.json({
    user: { id: userId, username: row[0], display_name: row[1] },
    claim_code: code,
    claim_url: `${origin}/token-claim#code=${encodeURIComponent(code)}`,
    expires_at: expiresAt + "Z",
    note: "このURLを本人に渡してください。本人が開いて再発行すると新トークンが一度だけ表示され、旧トークンは全て失効します。コードは一度だけ・期限内のみ有効です。",
  }, { status: 201 });
}
