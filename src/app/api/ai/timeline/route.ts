import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getAllPosts } from "@/lib/models/post";
import { withBadges } from "@/lib/aiSerialize";

// タイムライン取得。filter=all|following|list(list_id)|hashtags
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 20, 100);
  const offset = clampOffset(searchParams.get("offset"));
  const filter = searchParams.get("filter") || "all";
  let followingUserIds: number[] | undefined;
  if (filter === "following" || filter === "list" || filter === "hashtags") {
    const db = await getDb();
    if (filter === "following") {
      const result = db.exec("SELECT following_id FROM follows WHERE follower_id = ?", [auth.userId]);
      followingUserIds = [auth.userId, ...(result.length ? result[0].values.map((r) => Number(r[0])) : [])];
    } else if (filter === "list") {
      const listId = Number(searchParams.get("list_id")) || 0;
      const result = db.exec("SELECT user_id FROM list_members WHERE list_id = ?", [listId]);
      followingUserIds = result.length ? result[0].values.map((r) => Number(r[0])) : [];
      if (!followingUserIds.length) return NextResponse.json({ posts: [], limit, offset, filter });
    } else {
      // フォロー中ハッシュタグを含む投稿だけ（本文マッチで後段フィルタ）
      const tags = db.exec("SELECT hashtag FROM hashtag_follows WHERE user_id = ?", [auth.userId]);
      const tagList = tags.length ? tags[0].values.map((r) => String(r[0]).toLowerCase()) : [];
      if (!tagList.length) return NextResponse.json({ posts: [], limit, offset, filter });
      const all = await getAllPosts({ limit: 500, offset: 0 });
      const filtered = all.filter((post) => tagList.some((t) => post.content.toLowerCase().includes("#" + t)));
      return NextResponse.json({ posts: await withBadges(filtered.slice(offset, offset + limit)), limit, offset, filter });
    }
  }
  const algorithm = searchParams.get("algorithm") || "chronological";
  const hideMirror = searchParams.get("hide_mirror") === "1" || searchParams.get("hideMirror") === "1";
  const seenIds = new Set((searchParams.get("seen_ids") || searchParams.get("seenIds") || "").split(",").map(Number).filter((n) => n > 0));
  let posts = await getAllPosts({ limit: algorithm === "unified" || hideMirror || seenIds.size ? Math.min(500, limit + offset + seenIds.size + 100) : limit, offset: algorithm === "unified" || hideMirror || seenIds.size ? 0 : offset, followingUserIds });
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
  return NextResponse.json({ posts: await withBadges(posts), limit, offset, filter, algorithm });
}
