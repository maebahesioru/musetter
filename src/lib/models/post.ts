import { marks, rows, run, saveDb, saveDbSoon, db, tx, val, type Row } from "../db";
import { invalidateTrendsCache } from "../trends";
import { parseDbDate } from "../utils/date";
import { createNotification, notifyMentions } from "./notification";
import { decor, pinLimit, POST_DECOR, scheduledLimit } from "./shop";
import { rewardPost } from "./wallet";

export interface QuotedPost {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  created_at: string;
}

let lastCheck = 0;
export const publishDueScheduledPosts = (): number[] => {
  const list = rows(
    "UPDATE posts SET is_published = 1, created_at = datetime(scheduled_at) WHERE is_published = 0 AND scheduled_at IS NOT NULL AND datetime(scheduled_at) <= datetime('now') AND NOT EXISTS (SELECT 1 FROM users WHERE users.id = posts.user_id AND users.is_suspended = 1) RETURNING id, user_id, content, quote_post_id, silent_quote, spam_score",
  );
  if (!list.length) return [];
  for (const { id, user_id, content, quote_post_id, silent_quote, spam_score } of [...list].sort(
    (a, b) => a.id - b.id,
  )) {
    const poll = val(
        "UPDATE polls SET ends_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+' || COALESCE(duration_minutes, 1440) || ' minutes') WHERE post_id = ? RETURNING id",
        id,
      ),
      author =
        quote_post_id &&
        silent_quote !== 1 &&
        val("SELECT user_id FROM posts WHERE id = ?", quote_post_id);
    notifyMentions(content, user_id, id);
    if (author && author !== user_id) createNotification(author, user_id, "quote", id);
    if (spam_score < 30) rewardPost(user_id, id, !!poll);
  }
  saveDb();
  invalidateTrendsCache();
  return list.map((p) => p.id);
};

const BASE =
  "posts.id, posts.user_id, posts.content, posts.image_url, posts.image_alt, posts.quote_post_id, posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, posts.retweets_count, posts.created_at, COALESCE(posts.spam_score, 0) as spam_score";
const AUTHOR = "users.username, users.display_name, users.avatar_url, users.is_verified";
const BY = ["user_id", "username", "display_name"]
  .map((c) => (c === "user_id" ? "retweets." : "by_users.") + c + " as reposted_by_" + c)
  .join(", ");
const FROM = " FROM posts JOIN users ON posts.user_id = users.id",
  REPOSTS =
    " FROM retweets JOIN posts ON retweets.post_id = posts.id JOIN users ON posts.user_id = users.id JOIN users AS by_users ON retweets.user_id = by_users.id";
const PUBLISHED = "(posts.is_published = 1 OR posts.is_published IS NULL)";
const none = (s: string) => s.replace(/[\w.]+ as/g, "NULL as") + ", posts.created_at as sort_time";
const select = (by: string) =>
  `SELECT ${BASE}, ${AUTHOR}, ${decor("users", ...POST_DECOR)}, posts.boosted_until, ${by}`;

export const withQuotes = (posts: Row[]) => {
  const ids = posts.flatMap((p) => p.quote_post_id || []),
    map = new Map(
      ids.length
        ? rows(
            `SELECT posts.id, posts.content, posts.created_at, users.username, users.display_name, users.avatar_url${FROM} WHERE posts.id IN (${marks(ids)})`,
            ...ids,
          ).map((q) => [q.id, q])
        : [],
    );
  for (const p of posts) {
    if (p.quote_post_id) p.quoted_post = map.get(p.quote_post_id) ?? null;
    // A post cannot have more reactions than views: floor the displayed
    // view count at the reaction total so the numbers never contradict.
    if (typeof p.views_count === "number")
      p.views_count = Math.max(
        p.views_count,
        (p.likes_count ?? 0) +
          (p.dislikes_count ?? 0) +
          (p.comments_count ?? 0) +
          (p.retweets_count ?? 0),
      );
  }
  return posts;
};

export const getAllPosts = ({
  limit = 100,
  offset = 0,
  excludeUserIds: not = [],
  followingUserIds: only,
  hideMirror,
}: {
  limit?: number;
  offset?: number;
  excludeUserIds?: number[];
  followingUserIds?: number[];
  hideMirror?: boolean;
}) => {
  if (Date.now() - lastCheck >= 300000) {
    lastCheck = Date.now();
    publishDueScheduledPosts();
  }
  const skip = (c: string) => (not.length ? ` AND ${c}.user_id NOT IN (${not})` : ""),
    where = ` WHERE ${PUBLISHED} AND COALESCE(users.is_suspended, 0) = 0${skip("posts")}${hideMirror ? " AND users.username NOT LIKE 'x_%'" : ""}`;
  const list = only?.length
    ? rows(
        `SELECT * FROM (${select(none(BY))}, 'post' as item_type${FROM}${where} AND posts.user_id IN (${only}) UNION ALL ${select(BY)}, retweets.created_at as sort_time, 'repost' as item_type${REPOSTS}${where}${skip("retweets")} AND COALESCE(by_users.is_suspended, 0) = 0 AND retweets.user_id IN (${only})) ORDER BY sort_time DESC, id DESC LIMIT ? OFFSET ?`,
        limit,
        offset,
      )
    : rows(
        `${select(none(BY))}${FROM}${where} ORDER BY CASE WHEN posts.boosted_until IS NOT NULL AND datetime(posts.boosted_until) > datetime('now') THEN 0 ELSE 1 END, posts.created_at DESC, posts.id DESC LIMIT ? OFFSET ?`,
        limit,
        offset,
      );
  for (const p of list) if (p.item_type === "repost") p.reposted_at = p.sort_time;
  return withQuotes(list);
};

export const getPostById = (id: number): Row | undefined =>
  withQuotes(rows(`SELECT posts.*, ${AUTHOR}${FROM} WHERE posts.id = ?`, id))[0];

export const pinPost = (u: number, id: number) => {
  const pin_limit = pinLimit(u),
    old = rows(
      "SELECT id FROM posts WHERE user_id = ? AND is_pinned = 1 AND id != ? ORDER BY id ASC",
      u,
      id,
    ).map((p) => p.id),
    unpinned_post_ids = old.slice(0, Math.max(0, old.length - pin_limit + 1));
  for (const o of unpinned_post_ids) run("UPDATE posts SET is_pinned = 0 WHERE id = ?", o);
  run("UPDATE posts SET is_pinned = 1 WHERE id = ?", id);
  saveDb();
  return { pinned: true, pin_limit, unpinned_post_ids };
};
export const createPost = (
  u: number,
  content: string,
  imageUrl?: string | null,
  poll?: { options: string[]; duration: number } | null,
  quote?: number | null,
  scheduledAt?: string | null,
  imageAlt?: string | null,
  silentQuote?: boolean,
  spamScore?: number,
) => {
  if (scheduledAt) {
    const limit = scheduledLimit(u);
    if (
      val(
        "SELECT COUNT(*) FROM posts WHERE user_id = ? AND is_published = 0 AND scheduled_at IS NOT NULL",
        u,
      ) >= limit
    )
      throw new Error(
        `予約投稿は${limit}件までです。ショップの「予約投稿枠拡張」で50件まで増やせます`,
      );
  }
  const id: number = tx(() => {
    const post = val(
      "INSERT INTO posts (user_id, content, image_url, image_alt, quote_post_id, scheduled_at, is_published, silent_quote, spam_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
      u,
      content,
      imageUrl || null,
      imageAlt || null,
      quote || null,
      scheduledAt || null,
      scheduledAt ? 0 : 1,
      silentQuote ? 1 : 0,
      spamScore || 0,
    );
    if (poll && poll.options.length > 1) {
      const end = new Date();
      end.setMinutes(end.getMinutes() + poll.duration);
      const p = val(
        "INSERT INTO polls (post_id, duration_minutes, ends_at) VALUES (?, ?, ?) RETURNING id",
        post,
        poll.duration,
        end.toISOString(),
      );
      for (const o of poll.options)
        run("INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)", p, o);
    }
    return post;
  });
  saveDb();
  if (!scheduledAt) notifyMentions(content, u, id);
  return getPostById(id)!;
};

export const incrementViewsBatch = (ids: number[], v: number | null) => {
  if (!ids.length) return 0;
  run(
    `UPDATE posts SET views_count = views_count + 1 WHERE id IN (SELECT p.id FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id IN (${marks(ids)}) AND (p.is_published IS NULL OR p.is_published = 1 OR p.user_id = ${v ?? -1}) AND (COALESCE(u.is_private, 0) = 0${v === null ? "" : ` OR p.user_id = ${v} OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${v} AND f.following_id = p.user_id)) AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ${v} AND b.blocked_user_id = p.user_id) OR (b.user_id = p.user_id AND b.blocked_user_id = ${v})) AND (p.user_id <> ${v}`}))`,
    ...ids,
  );
  const counted = db.getRowsModified();
  saveDbSoon();
  return counted;
};

export const getPostsByUserId = (u: number, limit = 500, offset = 0) => {
  const cap = Math.min(limit + offset, 2000),
    time = (p: Row) => parseDbDate(p.sort_time || p.created_at).getTime();
  return withQuotes(
    [
      ...rows(
        `SELECT posts.*, ${AUTHOR}, ${none(BY)}${FROM} WHERE posts.user_id = ? AND ${PUBLISHED} ORDER BY posts.created_at DESC LIMIT ?`,
        u,
        cap,
      ),
      ...rows(
        `SELECT posts.*, ${AUTHOR}, ${BY}, retweets.created_at as sort_time${REPOSTS} WHERE retweets.user_id = ? AND ${PUBLISHED} ORDER BY retweets.created_at DESC LIMIT ?`,
        u,
        cap,
      ).map((p) => ({ ...p, reposted_at: p.sort_time })),
    ]
      .sort((a, b) => time(b) - time(a))
      .slice(offset, offset + limit),
  );
};
