import fs from "node:fs";
import path from "node:path";

import { one, rows, run, saveDb, tx, val, type ColumnOf, type Table } from "./db";
import { refundActiveBets } from "./models/wallet";
import { safeDecodeURIComponent } from "./utils/decode";

const uploadRel = (url: string) => {
  let p = url.trim();
  if (/^https?:\/\//i.test(p))
    try {
      p = new URL(p).pathname;
    } catch {
      return "";
    }
  const rel = safeDecodeURIComponent(
      p.split(/[?#]/)[0]?.match(/^(?:\/api)?\/uploads\/([^]+)$/)?.[1] ?? "",
    ),
    parts = rel.split("/").filter((s) => s && s !== ".");
  return /[\\\0]/.test(rel) || parts.includes("..") ? "" : parts.join("/");
};
const uploadRels = (list: unknown) =>
  typeof list === "string" ? list.split(",").map(uploadRel) : [];
const COLUMNS =
  "posts.image_url comments.image_url comment_replies.image_url drafts.image_url users.avatar_url users.header_url messages.image_url conversations.group_avatar_url lists.cover_image_url ads.image_url"
    .split(" ")
    .map((c) => c.split("."));
export const deleteUnusedUploads = (lists: Iterable<unknown>) => {
  const unused = new Set([...lists].flatMap(uploadRels));
  unused.delete("");
  if (!unused.size) return;
  for (const [t = "", c = ""] of COLUMNS)
    for (const { list } of rows(`SELECT ${c} list FROM ${t} WHERE ${c} LIKE '%uploads/%'`))
      for (const rel of uploadRels(list)) unused.delete(rel);
  let freed = false;
  for (const rel of unused) {
    const file = (root: string) => path.join(process.cwd(), root, "uploads", rel);
    for (const root of ["data", "public"])
      try {
        fs.unlinkSync(file(root));
      } catch {}
    if (!fs.existsSync(file("data")))
      freed = !!val("DELETE FROM upload_files WHERE path = ? RETURNING 1", rel) || freed;
  }
  try {
    if (freed) saveDb();
  } catch {}
};
export const deleteUploadIfUnused = (list: unknown) => deleteUnusedUploads([list]);

type Condition = [table: Table, where: string];
const deleteRows = (id: number, ...conditions: Condition[]) => {
  for (const [table, where] of conditions) run(`DELETE FROM ${table} WHERE ${where}`, id);
};
const clearColumn = <T extends Table>(id: number, table: T, column: ColumnOf<T>) =>
  run(`UPDATE ${table} SET ${column} = NULL WHERE ${column} = ?`, id);
const where = (condition: string, ...tables: Table[]) =>
  tables.map((t): Condition => [t, condition]);

const OWN = "user_id = ?1",
  POSTS = `(SELECT id FROM posts WHERE ${OWN})`,
  POLLS = `(SELECT id FROM polls WHERE post_id IN ${POSTS})`,
  COMMENTS = `(SELECT id FROM comments WHERE ${OWN} OR post_id IN ${POSTS})`,
  LISTS = `(SELECT id FROM lists WHERE ${OWN})`,
  MESSAGES = "(SELECT id FROM messages WHERE sender_id = ?1)";
const COMMENT_TABLES = [
  "comment_likes",
  "comment_dislikes",
  "comment_retweets",
  "comment_bookmarks",
  "comment_replies",
] as const;
const RELATIONS: Condition[] = [
  ["reports", "reporter_id = ?1 OR reported_user_id = ?1"],
  ["follow_requests", "requester_id = ?1 OR target_id = ?1"],
  ["user_blocks", "user_id = ?1 OR blocked_user_id = ?1"],
  ["user_mutes", "user_id = ?1 OR muted_user_id = ?1"],
  ["follows", "follower_id = ?1 OR following_id = ?1"],
  ["notifications", "user_id = ?1 OR actor_id = ?1"],
  ["profile_views", "profile_user_id = ?1 OR viewer_user_id = ?1"],
  ["audit_logs", "user_id = ?1 OR target_user_id = ?1"],
  ...where(
    "sender_id = ?1 OR receiver_id = ?1",
    "shop_gifts",
    "tips",
    "transfers",
    "coin_transfer_idempotency",
  ),
  ["handle_listings", "seller_id = ?1"],
];
const ORPHANS = "NOT IN (SELECT conversation_id FROM conversation_participants)";

const leaveCounts = (u: number) => {
  for (const [parent, key, by, table, count] of [
    ["posts", "post_id", "user_id", "likes", "likes_count"],
    ["posts", "post_id", "user_id", "dislikes", "dislikes_count"],
    ["posts", "post_id", "user_id", "retweets", "retweets_count"],
    ["posts", "post_id", "viewer_user_id", "post_views", "views_count"],
    ["posts", "post_id", "user_id", "comments", "comments_count"],
    ["comments", "comment_id", "user_id", "comment_likes", "likes_count"],
    ["comments", "comment_id", "user_id", "comment_dislikes", "dislikes_count"],
    ["comments", "comment_id", "user_id", "comment_retweets", "retweets_count"],
    ["poll_options", "option_id", "user_id", "poll_votes", "votes_count"],
  ] as const)
    run(
      `UPDATE ${parent} SET ${count} = MAX(${count} - (SELECT COUNT(*) FROM ${table} t WHERE t.${key} = ${parent}.id AND t.${by} = ?1), 0) WHERE id IN (SELECT ${key} FROM ${table} WHERE ${by} = ?1)`,
      u,
    );
};
const leaveBounties = (u: number) => {
  run("DELETE FROM bounties WHERE poster_id = ?", u);
  run(
    "UPDATE bounties SET status = 'open', claimant_id = NULL, claimed_at = NULL, delivery_note = NULL, delivered_at = NULL WHERE claimant_id = ? AND status IN ('claimed', 'delivered')",
    u,
  );
  clearColumn(u, "bounties", "claimant_id");
};
const leaveViews = (u: number) => {
  try {
    run("DELETE FROM view_sessions WHERE user_id = ?", u);
  } catch {}
};

export const uploadsOf = (u: number): Set<string> =>
  new Set(
    rows<{ u: string | null }>(
      `SELECT image_url u FROM posts WHERE user_id = ?1 UNION ALL SELECT image_url FROM comments WHERE user_id = ?1 OR post_id IN ${POSTS} UNION ALL SELECT image_url FROM comment_replies WHERE user_id = ?1 OR comment_id IN ${COMMENTS} UNION ALL SELECT image_url FROM drafts WHERE user_id = ?1 UNION ALL SELECT image_url FROM messages WHERE sender_id = ?1 UNION ALL SELECT avatar_url FROM users WHERE id = ?1 UNION ALL SELECT header_url FROM users WHERE id = ?1 UNION ALL SELECT cover_image_url FROM lists WHERE user_id = ?1 UNION ALL SELECT image_url FROM ads WHERE user_id = ?1 UNION ALL SELECT group_avatar_url FROM conversations WHERE id IN (SELECT conversation_id FROM conversation_participants WHERE user_id = ?1) UNION ALL SELECT '/api/uploads/' || path FROM upload_files WHERE user_id = ?1`,
      u,
    ).flatMap((r) => r.u?.split(",").map((s) => s.trim()) ?? []),
  );
const unlinkPosts = (id: number, posts: string) => {
  for (const [table, column] of [
    ["tips", "post_id"],
    ["transactions", "related_post_id"],
    ["reports", "reported_post_id"],
    ["posts", "quote_post_id"],
  ] as const)
    run(`UPDATE ${table} SET ${column} = NULL WHERE ${column} ${posts}`, id);
};
export const purgeConversations = (which: string) => {
  run(
    `DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id ${which})`,
  );
  const messages = rows(`DELETE FROM messages WHERE conversation_id ${which} RETURNING image_url`);
  run("DELETE FROM conversation_participants WHERE conversation_id " + which);
  run("DELETE FROM conversations WHERE id " + which);
  return messages.map((m) => m.image_url);
};
export const deleteUserCascade = (u: number) => {
  const urls = uploadsOf(u);
  tx(() => {
    refundActiveBets("post_id IN " + POSTS, u, u, "アカウント削除");
    leaveCounts(u);
    leaveBounties(u);
    unlinkPosts(u, "IN " + POSTS);
    clearColumn(u, "transactions", "related_user_id");
    clearColumn(u, "handle_listings", "buyer_id");
    deleteRows(
      u,
      ["notifications", `post_id IN ${POSTS} OR comment_id IN ${COMMENTS}`],
      ["poll_votes", `poll_id IN ${POLLS} OR ${OWN}`],
      ["poll_options", "poll_id IN " + POLLS],
      ["polls", "post_id IN " + POSTS],
      ["post_edit_history", "post_id IN " + POSTS],
      ["post_views", `post_id IN ${POSTS} OR viewer_user_id = ?1`],
      ...where(
        `post_id IN ${POSTS} OR ${OWN}`,
        "likes",
        "dislikes",
        "retweets",
        "bookmarks",
        "bets",
      ),
      ...where(`comment_id IN ${COMMENTS} OR ${OWN}`, ...COMMENT_TABLES),
      ["comments", `${OWN} OR post_id IN ${POSTS}`],
      ...where(`list_id IN ${LISTS} OR ${OWN}`, "list_members", "list_followers", "list_pins"),
      ["message_reactions", `${OWN} OR message_id IN ${MESSAGES}`],
      ["messages", "sender_id = ?1"],
      ...RELATIONS,
      ...where(
        OWN,
        "hashtag_follows",
        "lists",
        "conversation_participants",
        "idempotency_keys",
        "ad_clicks",
        "transactions",
        "wallets",
        "daily_bonuses",
        "subscriptions",
        "ads",
        "bookmark_folders",
        "drafts",
        "search_history",
        "notification_settings",
        "push_subscriptions",
        "sessions",
        "login_history",
        "oauth_accounts",
        "user_verifications",
        "upload_files",
        "ai_token_claims",
        "ai_tokens",
        "posts",
      ),
      ["users", "id = ?1"],
    );
    for (const url of purgeConversations(ORPHANS)) if (url) urls.add(url);
    leaveViews(u);
  });
  saveDb();
  deleteUnusedUploads(urls);
};

const purgePostChildren = (id: number) => {
  const comments = "(SELECT id FROM comments WHERE post_id = ?1)",
    polls = "(SELECT id FROM polls WHERE post_id = ?1)";
  deleteRows(
    id,
    ...where("comment_id IN " + comments, ...COMMENT_TABLES),
    ...where(
      "post_id = ?1",
      "likes",
      "dislikes",
      "retweets",
      "bookmarks",
      "comments",
      "post_views",
      "post_edit_history",
      "notifications",
    ),
  );
  refundActiveBets("post_id = ?", id);
  unlinkPosts(id, "= ?");
  deleteRows(
    id,
    ["poll_votes", "poll_id IN " + polls],
    ["poll_options", "poll_id IN " + polls],
    ["polls", "post_id = ?1"],
  );
};
const commentMedia = (comments: string) =>
  `SELECT image_url u FROM comments WHERE ${comments} UNION ALL SELECT image_url FROM comment_replies WHERE comment_id IN (SELECT id FROM comments WHERE ${comments})`;
const erase = (id: number, media: string, remove: () => void) => {
  const urls = rows<{ u: string | null }>(media, id);
  tx(remove);
  saveDb();
  deleteUnusedUploads(urls.map((r) => r.u));
};
export const deletePost = (id: number) =>
  erase(
    id,
    `SELECT image_url u FROM posts WHERE id = ?1 UNION ALL ${commentMedia("post_id = ?1")}`,
    () => {
      purgePostChildren(id);
      run("DELETE FROM posts WHERE id = ?", id);
    },
  );
export const deleteComment = (id: number, post: number) =>
  erase(id, commentMedia("id = ?1"), () => {
    deleteRows(id, ...where("comment_id = ?1", ...COMMENT_TABLES, "notifications"), [
      "comments",
      "id = ?1",
    ]);
    run("UPDATE posts SET comments_count = MAX(comments_count - 1, 0) WHERE id = ?", post);
  });

export const purgeUserData = (u: number) => {
  const media = Object.values(
      one("SELECT avatar_url, header_url FROM users WHERE id = ?", u) ?? {},
    ),
    rooms = rows(
      "SELECT conversation_id id FROM conversation_participants WHERE user_id = ?",
      u,
    ).map((r) => r.id);
  run("UPDATE users SET avatar_url = NULL, header_url = NULL WHERE id = ?", u);
  leaveCounts(u);
  leaveBounties(u);
  clearColumn(u, "transactions", "related_user_id");
  clearColumn(u, "handle_listings", "buyer_id");
  deleteRows(
    u,
    ...where(`list_id IN ${LISTS} OR ${OWN}`, "list_followers", "list_members", "list_pins"),
    ["message_reactions", `${OWN} OR message_id IN ${MESSAGES}`],
    ["messages", "sender_id = ?1"],
    ["post_views", "viewer_user_id = ?1"],
    ...RELATIONS,
    ...where(
      OWN,
      "sessions",
      "push_subscriptions",
      "login_history",
      "drafts",
      "search_history",
      "bookmarks",
      "bookmark_folders",
      "likes",
      "dislikes",
      "retweets",
      ...COMMENT_TABLES,
      "conversation_participants",
      "lists",
      "hashtag_follows",
      "daily_bonuses",
      "bets",
      "poll_votes",
      "ads",
      "wallets",
      "notification_settings",
      "subscriptions",
      "user_verifications",
      "oauth_accounts",
      "idempotency_keys",
      "ad_clicks",
      "transactions",
      "ai_token_claims",
      "ai_tokens",
    ),
  );
  leaveViews(u);
  const images = [
    ORPHANS,
    `IN (SELECT c.id FROM conversations c WHERE c.id IN (${rooms.join()}) AND (SELECT COUNT(*) FROM conversation_participants p WHERE p.conversation_id = c.id) < 2)`,
  ].flatMap(purgeConversations);
  for (const p of rows("SELECT id FROM posts WHERE user_id = ?", u)) purgePostChildren(p.id);
  deleteRows(
    u,
    ...where(
      `comment_id IN (SELECT id FROM comments WHERE ${OWN})`,
      ...COMMENT_TABLES,
      "notifications",
    ),
    ...where(OWN, "comments", "posts"),
  );
  deleteUnusedUploads([...media, ...images]);
};
