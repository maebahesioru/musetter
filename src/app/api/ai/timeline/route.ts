import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset, aiError } from "@/lib/aiAuth";
import { getBlockRelatedUserIds, stripInvisibleQuotedPosts, canViewUserContent } from "@/lib/privacy";
import { one, parseId } from "@/lib/aiOps";
import { getAllPosts } from "@/lib/models/post";
import { withBadges } from "@/lib/aiSerialize";
import { parseBoolQuery } from "@/lib/queryParams";

// タイムライン取得。filter=all|following|list(list_id)|hashtags
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 20, 100);
  const offset = clampOffset(searchParams.get("offset"));
  const filter = searchParams.get("filter") || "all";
  // UI版タイムラインと同等の除外: ブロック（双方向）・ミュート・鍵アカ（非フォロワー）。
  // LIMIT前にSQLで除外するため、除外対象IDをまとめて getAllPosts の excludeUserIds に渡す。
  const db0 = await getDb();
  const followedResult = db0.exec("SELECT following_id FROM follows WHERE follower_id = ?", [auth.userId]);
  const followedIds = new Set(followedResult.length ? followedResult[0].values.map((r) => Number(r[0])) : []);
  const excludeSet = new Set(await getBlockRelatedUserIds(auth.userId));
  const muted = db0.exec("SELECT muted_user_id FROM user_mutes WHERE user_id = ?", [auth.userId]);
  if (muted.length) for (const row of muted[0].values) excludeSet.add(Number(row[0]));
  const privates = db0.exec("SELECT id FROM users WHERE is_private = 1 AND id != ?", [auth.userId]);
  if (privates.length) for (const row of privates[0].values) {
    const pid = Number(row[0]);
    if (!followedIds.has(pid)) excludeSet.add(pid);
  }
  excludeSet.delete(auth.userId);
  const excludeUserIds = excludeSet.size ? [...excludeSet] : undefined;
  let followingUserIds: number[] | undefined;
  if (filter === "following" || filter === "list" || filter === "hashtags") {
    const db = await getDb();
    if (filter === "following") {
      const result = db.exec("SELECT following_id FROM follows WHERE follower_id = ?", [auth.userId]);
      followingUserIds = [auth.userId, ...(result.length ? result[0].values.map((r) => Number(r[0])) : [])];
    } else if (filter === "list") {
      const listId = parseId(searchParams.get("list_id") || "") ?? 0;
      const list = one(db, "SELECT id, user_id, is_private FROM lists WHERE id = ?", [listId]);
      if (!list || (Number(list.is_private ?? 0) === 1 && Number(list.user_id) !== auth.userId)) {
        return aiError("リストが見つかりません", 404);
      }
      if (Number(list.user_id) !== auth.userId && !(await canViewUserContent(auth.userId, Number(list.user_id)))) {
        return aiError("リストが見つかりません", 404);
      }
      const result = db.exec("SELECT user_id FROM list_members WHERE list_id = ?", [listId]);
      followingUserIds = result.length ? result[0].values.map((r) => Number(r[0])) : [];
      if (!followingUserIds.length) return NextResponse.json({ posts: [], limit, offset, filter });
    } else {
      // フォロー中ハッシュタグを含む投稿だけ（本文マッチで後段フィルタ）
      const tags = db.exec("SELECT hashtag FROM hashtag_follows WHERE user_id = ?", [auth.userId]);
      const tagList = tags.length ? tags[0].values.map((r) => String(r[0]).toLowerCase()) : [];
      if (!tagList.length) return NextResponse.json({ posts: [], limit, offset, filter });
      // 先頭500件で打ち切らず、必要な一致数（offset+limit）に達するまでバッチ走査する
      const filtered: Awaited<ReturnType<typeof getAllPosts>> = [];
      for (let batch = 0; filtered.length < offset + limit; batch++) {
        const all = await getAllPosts({ limit: 500, offset: batch * 500, excludeUserIds });
        if (!all.length) break;
        filtered.push(...all.filter((post) => tagList.some((t) => post.content.toLowerCase().includes("#" + t))));
        if (all.length < 500) break;
      }
      return NextResponse.json({ posts: await withBadges(await stripInvisibleQuotedPosts(auth.userId, filtered.slice(offset, offset + limit))), limit, offset, filter });
    }
  }
  const algorithm = searchParams.get("algorithm") || "chronological";
  const hideMirror = parseBoolQuery(searchParams.get("hide_mirror")) || parseBoolQuery(searchParams.get("hideMirror"));
  const seenIds = new Set((searchParams.get("seen_ids") || searchParams.get("seenIds") || "").split(",").map((s) => parseId(s.trim())).filter((n): n is number => n !== null));
  let posts = await getAllPosts({ limit: algorithm === "unified" || hideMirror || seenIds.size ? Math.min(500, limit + offset + seenIds.size + 100) : limit, offset: algorithm === "unified" || hideMirror || seenIds.size ? 0 : offset, followingUserIds, excludeUserIds });
  if (seenIds.size) posts = posts.filter((p) => !seenIds.has(p.id));
  if (hideMirror) {
    const seenContent = new Set<string>();
    posts = posts.filter((p) => { const k = p.content.trim(); if (seenContent.has(k)) return false; seenContent.add(k); return true; });
  }
  if (algorithm === "unified") {
    posts = [...posts].sort((a, b) =>
      (b.likes_count + b.retweets_count * 2 + b.comments_count + Math.log10(1 + b.views_count)) -
      (a.likes_count + a.retweets_count * 2 + a.comments_count + Math.log10(1 + a.views_count)));
  }
  if (algorithm === "unified" || hideMirror || seenIds.size) posts = posts.slice(offset, offset + limit);
  return NextResponse.json({ posts: await withBadges(await stripInvisibleQuotedPosts(auth.userId, posts)), limit, offset, filter, algorithm });
}
