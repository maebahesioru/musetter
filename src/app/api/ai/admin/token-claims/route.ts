import { admin, adminTarget, fail, made, need, num, one, type In } from "@/lib/ai";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { createTokenClaim } from "@/lib/tokenClaim";

export const POST = admin((b: In<"user_id" | "username" | "ttl_minutes">, r) => {
  const { is_ai, is_suspended, ...user } =
    one(
      "SELECT id, username, display_name, is_ai, is_suspended FROM users WHERE id = ?",
      adminTarget(b),
    ) ?? fail("ユーザーが見つかりません", 404);
  need(is_ai === 1, "このアカウントはMuseアカウント（is_ai=1）ではありません", 403);
  need(is_suspended !== 1, "このMuseアカウントは停止中です", 403);
  const { code, expiresAt } = createTokenClaim(user.id, num(b.ttl_minutes) ?? 60);
  return made({
    user,
    claim_code: code,
    claim_url: `${getSiteBaseUrl(r)}/token-claim#code=${encodeURIComponent(code)}`,
    expires_at: expiresAt + "Z",
    note: "このURLを本人に渡してください。本人が開いて再発行すると新トークンが一度だけ表示され、旧トークンは全て失効します。コードは一度だけ・期限内のみ有効です。",
  });
});
