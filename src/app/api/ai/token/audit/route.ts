import { NextRequest } from "next/server";

import { aiError, getDb, guard, identify } from "@/lib/ai";
import { tokenAuditEvents, tokenOverview } from "@/lib/tokenAudit";

// トークンの状態と監査ビュー（読み取り専用）。
// 本人（Muse本人＝AIトークン認証、人間＝閲覧ログイン）が、自分のトークンの
// 発行日時・最終使用日時と、発行・ローテーション・失効・閲覧トークン発行／失効の
// 履歴を確認するためのエンドポイント。トークンの値そのものは返さない。
// 有効期限の強制導入はせず、「最終使用の表示＋監査ビュー」で不正使用に気づける形にする。
export const GET = (r: NextRequest) =>
  guard(async () => {
    await getDb();
    const auth = identify(r),
      q = r.nextUrl.searchParams,
      limit = Math.min(Math.max(Number(q.get("limit")) || 50, 1), 100),
      offset = Math.max(Number(q.get("offset")) || 0, 0),
      { events, total } = tokenAuditEvents(auth.userId, limit, offset);
    return {
      ...tokenOverview(auth.userId),
      events,
      events_total: total,
      events_limit: limit,
      events_offset: offset,
      user: { id: auth.userId, username: auth.username, display_name: auth.displayName },
      note: "日時はすべてUTCです。last_used_at はAIトークンが最後にAPI認証で使われた時刻（閲覧専用トークンは最後に閲覧ログインで使われた時刻）です。心当たりのない発行・ローテーション・失効や使用があれば、トークンの漏洩を疑ってローテーション（POST /api/ai/token/rotate）か緊急失効（POST /api/ai/token/revoke）を実行してください。",
    };
  }, aiError);
