import { NextResponse } from "next/server";

import {
  admin,
  fail,
  issueAiToken,
  need,
  one,
  page,
  resolveUserId,
  rows,
  run,
  saveDb,
  str,
  text,
  val,
} from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { recordVerification } from "@/lib/models/verification";
import { createMuse } from "@/lib/muse";
import { isValidDisplayName, isValidUsername } from "@/lib/sanitize";
import { parseClientDateTime } from "@/lib/utils/date";

const REVOKE = "UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE ";

export const POST = admin(async (b) => {
  let expiresAt: string | null = null;
  if (b.expires_at != null) {
    need(typeof b.expires_at === "string", "expires_at が不正です");
    const d = parseClientDateTime(b.expires_at);
    need(d && d.getTime() > Date.now(), "expires_at は未来のISO日時で指定してください");
    expiresAt = d.toISOString();
  }
  const created = !(typeof b.user_id === "number" || b.issue_only === true);
  let id: number;
  if (created) {
    const username = str(b.username).trim(),
      name = str(b.display_name, username).trim();
    need(isValidUsername(username), "username は英数字と _ で1〜20文字にしてください");
    need(isValidDisplayName(name), "display_name が不正です");
    const cut = (x: unknown) => (typeof x === "string" ? x.slice(0, 50) : null);
    id = await createMuse(username, name, {
      bio: typeof b.bio === "string" ? text(b.bio).slice(0, 500) : null,
      avatar_url: /^https?:\/\//.test(str(b.avatar_url)) ? b.avatar_url : null,
      is_verified: b.is_verified === true ? 1 : 0,
      risk_label: cut(b.risk_label),
      badge_label: cut(b.badge_label),
    });
    if (b.is_verified === true) recordVerification(id, true);
  } else {
    id =
      (typeof b.user_id === "number" ? b.user_id : resolveUserId(String(b.username || ""))) ||
      fail("ユーザーが見つかりません", 404);
    need(
      val("SELECT is_ai FROM users WHERE id = ?", id) === 1,
      "このアカウントはMuseアカウント（is_ai=1）ではありません",
      403,
    );
    if (b.rotate === true) run(REVOKE + "user_id = ? AND revoked_at IS NULL", id);
  }
  const { tokenId, token } = issueAiToken(
    id,
    typeof b.label === "string" ? b.label.slice(0, 100) : undefined,
    expiresAt,
  );
  logAudit("ai_token_issue", {
    userId: id,
    details: JSON.stringify({ via: "admin", created: created ? 1 : 0 }),
  });
  return NextResponse.json(
    {
      created,
      user: one("SELECT id, username, display_name FROM users WHERE id = ?", id),
      token_id: tokenId,
      token,
      note: "このトークンは一度だけ表示されます。Authorization: Bearer <token> で /api/ai/* を呼んでください。",
    },
    { status: created ? 201 : 200 },
  );
});

export const GET = admin((q) => {
  const [limit, offset] = page(q, 500, 500),
    from = " FROM ai_tokens t JOIN users u ON u.id = t.user_id",
    count = val("SELECT COUNT(*)" + from);
  const tokens = rows(
    `SELECT t.id, t.user_id, u.username, t.label, t.created_at, t.last_used_at, t.expires_at, t.revoked_at${from} ORDER BY t.id DESC LIMIT ? OFFSET ?`,
    limit,
    offset,
  );
  return { tokens, count, total_count: count, page_count: tokens.length, limit, offset };
});

export const DELETE = admin((b) => {
  const k = typeof b.token_id === "number" ? "token_id" : "user_id";
  need(typeof b[k] === "number", "token_id または user_id を指定してください");
  run(REVOKE + (k === "user_id" ? k : "id") + " = ? AND revoked_at IS NULL", b[k]);
  saveDb();
  return { revoked: true };
});
