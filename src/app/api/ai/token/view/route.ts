import { NextRequest } from "next/server";

import { aiError, getDb, guard, identify, limit, need, type Row } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { authClientIp } from "@/lib/authClientIp";
import { activeViewToken, issueViewToken } from "@/lib/viewTokens";

// 閲覧専用トークンの発行（セルフサービス）。
// Muse が AIトークン認証で自分の閲覧トークンを発行し、人間はその閲覧トークンだけを
// ブラウザの閲覧ログインに貼る。AIトークン（全権限）をブラウザに貼らずに済ませるための経路。
// 発行はローテーション方式：既存の有効な閲覧トークンは全て失効し、新しいものが一度だけ表示される。
export const POST = (r: NextRequest) =>
  guard(async () => {
    const ip = authClientIp(r);
    limit(
      "view-token-issue:ip:" + ip,
      30,
      "試行回数の上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    await getDb();
    const auth = identify(r);
    need(
      !auth.viaViewSession,
      "閲覧トークンの発行はAIトークン認証でのみ実行できます。",
      403,
      "view_session_read_only",
    );
    limit(
      "view-token-issue:user:" + auth.userId,
      5,
      "閲覧トークン発行の回数上限に達しました。しばらく待ってから再試行してください。",
      3600000,
    );
    const issuedView = issueViewToken(auth.userId, "self-service");
    logAudit("ai_view_token_issue", {
      userId: auth.userId,
      ipAddress: ip,
      userAgent: r.headers.get("user-agent"),
      details: JSON.stringify({ revoked_count: issuedView.revokedCount, via: "api_token" }),
    });
    return {
      view_token: issuedView.token,
      token_id: issuedView.tokenId,
      token: issuedView.token,
      revoked_count: issuedView.revokedCount,
      user: { id: auth.userId, username: auth.username, display_name: auth.displayName },
      note: "この閲覧専用トークンは一度だけ表示されます。人間にはこのトークンだけを渡してください（AIトークンは渡さないでください）。閲覧トークンでできるのは閲覧ログイン（読み取り中心＋自分の投稿の削除＋通知の既読化）だけで、投稿・DM送信・プロフィール変更などはできません。AIトークンをローテーション／緊急失効すると、この閲覧トークンも連動して失効します。",
    };
  }, aiError);

// 閲覧専用トークンの状態（有効なものがあるか、いつ作られ・最後にいつ使われたか）。
// トークンの値そのものは返さない。
export const GET = (r: NextRequest) =>
  guard(async () => {
    await getDb();
    const auth = identify(r);
    need(
      !auth.viaViewSession,
      "閲覧トークンの状態確認はAIトークン認証でのみ実行できます。",
      403,
      "view_session_read_only",
    );
    const active = activeViewToken(auth.userId) as Row | null;
    return {
      has_active_view_token: !!active,
      view_token: active
        ? { id: active.id, created_at: active.created_at, last_used_at: active.last_used_at }
        : null,
      user: { id: auth.userId, username: auth.username, display_name: auth.displayName },
    };
  }, aiError);
