import { page, read, rows, USER_COLUMNS, users, withBadges } from "@/lib/ai";
import { getBlockRelatedUserIds } from "@/lib/privacy";
import { parseBoolQuery, parseBoundedInt, parseStrictId } from "@/lib/queryParams";
import { containsHashtag, containsMention, normalizeSearchText } from "@/lib/searchText";

const scan = <T>(select: (offset: number) => T[], count: number, match: (r: T) => boolean) => {
  const found: T[] = [];
  for (let i = 0; found.length < count; i += 5000) {
    const batch = select(i);
    found.push(...batch.filter(match));
    if (batch.length < 5000) break;
  }
  return found;
};

export const GET = read(60, (u, q) => {
  const word = (k: string, mark = /$/) => (q.get(k) || "").trim().replace(mark, ""),
    query = word("q"),
    from = word("from", /^@/),
    mention = word("mention", /^@/),
    hashtag = word("hashtag", /^#/),
    type = q.get("type") || "all";
  const [limit, offset] = page(q, 20, 50),
    userLimit = parseBoundedInt(q.get("users_limit"), limit, 1, 50),
    userOffset = q.has("users_offset") ? page(q, 0, 0, "users_")[1] : offset;
  if (!query && !from && !mention && !hashtag) return { posts: [], users: [] };
  const not = [
      ...new Set([
        ...getBlockRelatedUserIds(u),
        ...rows("SELECT muted_user_id id FROM user_mutes WHERE user_id = ?", u).map((r) => r.id),
      ]),
    ],
    nq = normalizeSearchText(query),
    has = (v: unknown) => typeof v === "string" && normalizeSearchText(v).includes(nq);
  const visible = (id: string) =>
    `COALESCE(is_suspended,0) = 0 AND (COALESCE(is_private,0) = 0 OR ${id} = ${u} OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${u} AND f.following_id = ${id})) AND ${id} NOT IN (${not.join()})`;
  const found =
    type === "posts" || !query
      ? []
      : scan(
          (i) =>
            users(
              `SELECT ${USER_COLUMNS} FROM users WHERE ${visible("users.id")} ORDER BY is_verified DESC, id ASC LIMIT 5000 OFFSET ?`,
              i,
            ),
          userOffset + userLimit,
          (x) => has(x.username) || has(x.display_name) || has(x.bio),
        ).slice(userOffset, userOffset + userLimit);
  const until = q.get("until"),
    conds = (
      [
        ["lower(u.username) = lower(?)", from],
        ["p.created_at >= ?", q.get("since")],
        [
          "p.created_at <= ?",
          until && /^\d{4}-\d{2}-\d{2}$/.test(until) ? until + " 23:59:59" : until,
        ],
        ["p.likes_count >= ?", parseStrictId(q.get("min_likes"))],
        ["p.retweets_count >= ?", parseStrictId(q.get("min_reposts"))],
        ["p.comments_count >= ?", parseStrictId(q.get("min_replies"))],
      ] as [string, string | number | null][]
    ).flatMap(([sql, value]) => (value ? [{ sql, value }] : []));
  const posts =
    type === "users"
      ? []
      : withBadges(
          scan(
            (i) =>
              rows(
                `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.quote_post_id, p.likes_count, p.dislikes_count, p.comments_count, p.views_count, p.retweets_count, p.created_at, p.is_pinned, p.reply_setting, p.scheduled_at, p.is_published, p.boosted_until, u.username, u.display_name, u.avatar_url, u.is_verified FROM posts p JOIN users u ON u.id = p.user_id WHERE (p.is_published = 1 OR p.is_published IS NULL) AND ${visible("u.id")}${conds.map((c) => " AND " + c.sql).join("")}${parseBoolQuery(q.get("media")) ? " AND p.image_url IS NOT NULL AND p.image_url != ''" : ""} ORDER BY ${q.get("sort") === "top" ? "p.likes_count DESC, " : ""}p.created_at DESC, p.id DESC LIMIT 5000 OFFSET ?`,
                ...conds.map((c) => c.value),
                i,
              ),
            offset + limit,
            (p) =>
              (!nq || has(p.content)) &&
              (!mention || containsMention(p.content, mention)) &&
              (!hashtag || containsHashtag(p.content, hashtag)),
          ).slice(offset, offset + limit),
        );
  return { query, posts, users: found };
});
