import { page, read, rows, seeList, withBadges } from "@/lib/ai";
import { getAllPosts, type FeedPost } from "@/lib/models/post";
import { getBlockRelatedUserIds, stripInvisibleQuotedPosts } from "@/lib/privacy";
import { parseBoolQuery, parseStrictId } from "@/lib/queryParams";

const score = (p: FeedPost) =>
  p.likes_count + p.retweets_count * 2 + p.comments_count + Math.log10(1 + p.views_count);

export const GET = read(120, (u, q) => {
  const [limit, offset] = page(q, 20, 100),
    filter = q.get("filter") || "all",
    algorithm = q.get("algorithm") || "chronological",
    ids = (found: { id: number }[]) => found.map((r) => r.id);
  const out = (posts: FeedPost[], extra?: object) => ({
    posts: withBadges(stripInvisibleQuotedPosts(u, posts)),
    limit,
    offset,
    filter,
    ...extra,
  });
  const excludeUserIds = [
    ...new Set([
      ...getBlockRelatedUserIds(u),
      ...ids(rows("SELECT muted_user_id id FROM user_mutes WHERE user_id = ?", u)),
      ...ids(
        rows(
          "SELECT id FROM users WHERE is_private = 1 AND id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)",
          u,
        ),
      ),
    ]),
  ].filter((id) => id !== u);
  let followingUserIds: number[] | undefined;
  if (filter === "following")
    followingUserIds = [
      u,
      ...ids(rows("SELECT following_id id FROM follows WHERE follower_id = ?", u)),
    ];
  if (filter === "list") {
    const id = parseStrictId(q.get("list_id")) ?? 0;
    seeList(id, u);
    followingUserIds = rows("SELECT user_id FROM list_members WHERE list_id = ?", id).map(
      (r) => r.user_id,
    );
    if (!followingUserIds.length) return out([]);
  }
  if (filter === "hashtags") {
    const tags = rows("SELECT hashtag FROM hashtag_follows WHERE user_id = ?", u).map((r) =>
        r.hashtag.toLowerCase(),
      ),
      found: FeedPost[] = [];
    for (let i = 0; tags.length && found.length < offset + limit; i += 500) {
      const all = getAllPosts({ limit: 500, offset: i, excludeUserIds });
      found.push(...all.filter((p) => tags.some((t) => p.content.toLowerCase().includes("#" + t))));
      if (all.length < 500) break;
    }
    return out(found.slice(offset, offset + limit));
  }
  const hide = parseBoolQuery(q.get("hide_mirror")) || parseBoolQuery(q.get("hideMirror")),
    seen = new Set(
      (q.get("seen_ids") || q.get("seenIds") || "")
        .split(",")
        .map((s) => parseStrictId(s.trim()))
        .filter((n) => n !== null),
    ),
    unified = algorithm === "unified",
    wide = unified || hide || seen.size > 0,
    once = new Set<string>();
  let posts = getAllPosts({
    limit: wide ? Math.min(500, limit + offset + seen.size + 100) : limit,
    offset: wide ? 0 : offset,
    followingUserIds,
    excludeUserIds,
  }).filter((p) => {
    const text = p.content.trim();
    if (seen.has(p.id) || (hide && once.has(text))) return false;
    once.add(text);
    return true;
  });
  if (unified) posts.sort((a, b) => score(b) - score(a));
  if (wide) posts = posts.slice(offset, offset + limit);
  return out(posts, { algorithm });
});
