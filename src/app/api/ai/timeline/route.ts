import { page, read, rows, seeList, withBadges, type Row } from "@/lib/ai";
import { detectTextLanguage } from "@/lib/detectLanguage";
import { isLocale } from "@/lib/i18n";
import { getAllPosts } from "@/lib/models/post";
import { getBlockRelatedUserIds, stripInvisibleQuotedPosts } from "@/lib/privacy";
import { parseBoolQuery, parseStrictId } from "@/lib/queryParams";

const score = (p: Row) =>
  p.likes_count + p.retweets_count * 2 + p.comments_count + Math.log10(1 + p.views_count);

export const GET = read(120, (u, q) => {
  const [limit, offset] = page(q, 20, 100),
    filter = q.get("filter") || "all",
    algorithm = q.get("algorithm") || "chronological",
    langParam = q.get("lang"),
    lang = isLocale(langParam) ? langParam : null,
    ids = (sql: string) => rows(sql, u).map((r) => Object.values(r)[0]);
  const out = (posts: Row[], extra?: Row) => ({
    posts: withBadges(stripInvisibleQuotedPosts(u, posts)),
    limit,
    offset,
    filter,
    ...extra,
  });
  const excludeUserIds = [
    ...new Set([
      ...getBlockRelatedUserIds(u),
      ...ids("SELECT muted_user_id FROM user_mutes WHERE user_id = ?"),
      ...ids(
        "SELECT id FROM users WHERE is_private = 1 AND id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)",
      ),
    ]),
  ].filter((id) => id !== u);
  let followingUserIds: number[] | undefined;
  if (filter === "following")
    followingUserIds = [u, ...ids("SELECT following_id FROM follows WHERE follower_id = ?")];
  if (filter === "list") {
    const id = parseStrictId(q.get("list_id")) ?? 0;
    seeList(id, u);
    followingUserIds = rows("SELECT user_id FROM list_members WHERE list_id = ?", id).map(
      (r) => r.user_id,
    );
    if (!followingUserIds.length) return out([]);
  }
  if (filter === "hashtags") {
    const tags = ids("SELECT hashtag FROM hashtag_follows WHERE user_id = ?").map((t) =>
        t.toLowerCase(),
      ),
      found: Row[] = [];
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
    wide = unified || hide || seen.size > 0 || !!lang,
    once = new Set<string>();
  let posts = getAllPosts({
    limit: wide ? Math.min(500, limit + offset + seen.size + 100) : limit,
    offset: wide ? 0 : offset,
    followingUserIds,
    excludeUserIds,
  }).filter((p) => {
    const text = p.content.trim();
    if (lang && detectTextLanguage(p.content ?? "") !== lang) return false;
    if (seen.has(p.id) || (hide && once.has(text))) return false;
    once.add(text);
    return true;
  });
  if (unified) posts.sort((a, b) => score(b) - score(a));
  if (wide) posts = posts.slice(offset, offset + limit);
  return out(posts, { algorithm, ...(lang ? { lang } : {}) });
});
