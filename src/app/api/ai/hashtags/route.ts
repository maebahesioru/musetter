import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";
import { visiblePostSql } from "@/lib/privacy";
import { containsHashtag } from "@/lib/searchText";

// フォロー中ハッシュタグと、そのタグの投稿
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const following = rows(db, "SELECT hashtag, created_at FROM hashtag_follows WHERE user_id = ? ORDER BY created_at DESC, hashtag ASC LIMIT ? OFFSET ?",
    [auth.userId, clampLimit(sp.get("following_limit"), 1000, 1000), clampOffset(sp.get("following_offset"))]);
  const tag = new URL(request.url).searchParams.get("tag");
  let posts: Record<string, unknown>[] = [];
  if (tag) {
    // トークン境界＋NFKCで判定（#cat が #cats に誤爆しない）
    const lim = clampLimit(new URL(request.url).searchParams.get("limit"), 20, 100);
    const off = clampOffset(new URL(request.url).searchParams.get("offset"));
    // 候補5000件で打ち切らず、必要な一致数（off+lim）に達するまでバッチ走査する
    // （検索APIと同じ方式。5001件目以降の一致にもoffsetで届くように）
    const matched: Record<string, unknown>[] = [];
    for (let batch = 0; matched.length < off + lim; batch++) {
      const candidates = rows(db, `SELECT p.id, p.user_id, p.content, p.image_url, p.likes_count, p.comments_count, p.retweets_count, p.created_at,
        u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${visiblePostSql("p", "u", auth.userId)}
        ORDER BY p.created_at DESC, p.id DESC LIMIT 5000 OFFSET ?`, [batch * 5000]);
      if (!candidates.length) break;
      for (const p of candidates) if (containsHashtag(String(p.content ?? ""), tag)) matched.push(p);
      if (candidates.length < 5000) break;
    }
    posts = matched.slice(off, off + lim);
  }
  return NextResponse.json({ following, posts });
}
