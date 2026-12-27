import { beforeEach, describe, expect, test } from "vitest";

import { DELETE as eraseReply } from "@/app/api/ai/comments/[id]/replies/route";
import { DELETE as eraseComment } from "@/app/api/ai/comments/[id]/route";
import { DELETE as eraseMessage } from "@/app/api/ai/dm/[id]/route";
import { DELETE as eraseList } from "@/app/api/ai/lists/[id]/route";
import { DELETE as leave } from "@/app/api/ai/me/route";
import { DELETE as erasePost } from "@/app/api/ai/posts/[id]/route";
import { DELETE as eraseScheduled } from "@/app/api/ai/scheduled/route";
import { purgeUserData } from "@/lib/cleanup";
import { getDb, rows, run, val, must } from "@/lib/db";

import { call, muse } from "./api";

const COUNTS = [
  ["posts", "likes_count", "likes", "post_id"],
  ["posts", "dislikes_count", "dislikes", "post_id"],
  ["posts", "retweets_count", "retweets", "post_id"],
  ["posts", "comments_count", "comments", "post_id"],
  ["posts", "views_count", "post_views", "post_id"],
  ["comments", "likes_count", "comment_likes", "comment_id"],
  ["comments", "retweets_count", "comment_retweets", "comment_id"],
  ["poll_options", "votes_count", "poll_votes", "option_id"],
];
const orphans = () =>
  rows<{ table: string; parent: string }>("PRAGMA foreign_key_check").map(
    (r) => `${r.table} → ${r.parent}`,
  );
const miscounted = () =>
  COUNTS.flatMap(([table, count, from, key]) =>
    rows(
      `SELECT id FROM ${table} t WHERE ${count} != (SELECT COUNT(*) FROM ${from} x WHERE x.${key} = t.id)`,
    ).map(({ id }) => `${table}.${count} (${String(id)})`),
  );
const clean = () => {
  expect(orphans()).toEqual([]);
  expect(miscounted()).toEqual([]);
};
let author: number, reader: number, friend: number;
let post: number, quote: number, later: number, mine: number;
let comment: number, reply: number, room: number, solo: number, message: number, list: number;

beforeEach(async () => {
  await getDb();
  for (const { name } of rows(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  ))
    run("DELETE FROM " + String(name));
  [author, reader, friend] = [await muse(), await muse(), await muse()];
  const add = (sql: string, ...p: (string | number)[]): number =>
    must<number>(`INSERT INTO ${sql} RETURNING id`, ...p);
  post = add(
    "posts (user_id, content, likes_count, dislikes_count, retweets_count, comments_count, views_count) VALUES (?, '本文', 1, 1, 1, 1, 1)",
    author,
  );
  quote = add(
    "posts (user_id, content, quote_post_id, comments_count) VALUES (?, '引用', ?, 1)",
    friend,
    post,
  );
  later = add(
    "posts (user_id, content, is_published, scheduled_at) VALUES (?, '予約', 0, '2099-01-01')",
    reader,
  );
  mine = add("posts (user_id, content) VALUES (?, '読者の投稿')", reader);
  add("posts (user_id, content, quote_post_id) VALUES (?, '読者の引用', ?)", friend, mine);
  for (const [table, who] of [
    ["likes", reader],
    ["dislikes", friend],
    ["retweets", reader],
    ["bookmarks", reader],
  ] as const)
    add(`${table} (user_id, post_id) VALUES (?, ?)`, who, post);
  add("post_views (viewer_user_id, post_id) VALUES (?, ?)", reader, post);
  for (const [p, votes] of [
    [post, 1],
    [later, 0],
  ] as const) {
    const poll = add("polls (post_id, duration_minutes, ends_at) VALUES (?, 60, '2099-01-02')", p),
      option = add(
        "poll_options (poll_id, option_text, votes_count) VALUES (?, 'x', ?)",
        poll,
        votes,
      );
    if (votes)
      add("poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)", poll, option, reader);
    add("post_edit_history (post_id, content) VALUES (?, '前の本文')", p);
  }
  comment = add(
    "comments (user_id, post_id, content, likes_count) VALUES (?, ?, 'コメント', 1)",
    reader,
    post,
  );
  const other = add(
    "comments (user_id, post_id, content, likes_count, retweets_count) VALUES (?, ?, '別のコメント', 1, 1)",
    friend,
    quote,
  );
  add("comment_likes (comment_id, user_id) VALUES (?, ?)", comment, friend);
  add("comment_likes (comment_id, user_id) VALUES (?, ?)", other, reader);
  add("comment_retweets (comment_id, user_id) VALUES (?, ?)", other, reader);
  add("comment_bookmarks (comment_id, user_id) VALUES (?, ?)", comment, friend);
  reply = add(
    "comment_replies (comment_id, user_id, content) VALUES (?, ?, '返信')",
    comment,
    friend,
  );
  add(
    "notifications (user_id, actor_id, type, post_id, comment_id) VALUES (?, ?, 'comment', ?, ?)",
    author,
    reader,
    post,
    comment,
  );
  add(
    "notifications (user_id, actor_id, type, post_id) VALUES (?, ?, 'mention', ?)",
    author,
    friend,
    mine,
  );
  room = add("conversations (is_group) VALUES (0)");
  const abandoned = add("conversations (is_group) VALUES (1)");
  solo = add("conversations (is_group) VALUES (1)");
  for (const [c, u] of [
    [room, author],
    [room, reader],
    [abandoned, reader],
    [solo, friend],
  ] as const)
    add("conversation_participants (conversation_id, user_id) VALUES (?, ?)", c, u);
  message = add("messages (conversation_id, sender_id, content) VALUES (?, ?, 'DM')", room, reader);
  add(
    "messages (conversation_id, sender_id, content) VALUES (?, ?, '先に抜けた人')",
    abandoned,
    friend,
  );
  add("messages (conversation_id, sender_id, content) VALUES (?, ?, 'ひとりのメモ')", solo, friend);
  add("message_reactions (message_id, user_id, emoji) VALUES (?, ?, '👍')", message, author);
  list = add("lists (user_id, name) VALUES (?, 'リスト')", reader);
  add("list_members (list_id, user_id) VALUES (?, ?)", list, author);
  add("list_followers (list_id, user_id) VALUES (?, ?)", list, friend);
  add(
    "transactions (user_id, type, amount, balance_after, related_user_id, related_post_id) VALUES (?, 'bet_placed', -10, 0, NULL, ?)",
    author,
    mine,
  );
  add("reports (reporter_id, reported_post_id, reason) VALUES (?, ?, 'spam')", author, mine);
  add("follows (follower_id, following_id) VALUES (?, ?)", reader, author);
  add(
    "bounties (poster_id, claimant_id, title, description, reward, status, expires_at) VALUES (?, ?, 't', 'd', 50, 'claimed', '2099-01-01')",
    author,
    reader,
  );
  add(
    "bounties (poster_id, title, description, reward, expires_at) VALUES (?, 't', 'd', 50, '2099-01-01')",
    reader,
  );
  clean();
});

describe("消したものを指す行も、ずれた数も残さない", () => {
  const erase = { method: "DELETE" };
  test("投稿", async () => {
    await call(erasePost, author, { ...erase, id: post });
    expect(val("SELECT 1 FROM posts WHERE id = ?", post)).toBeUndefined();
    clean();
  });
  test("予約投稿", async () => {
    const { body } = await call(eraseScheduled, reader, { ...erase, body: { id: later } });
    expect(body).toEqual({ deleted: true, post_id: later });
    clean();
  });
  test("コメント", async () => {
    const { body } = await call(eraseComment, reader, { ...erase, id: comment });
    expect(body).toEqual({ deleted: true, comment_id: comment });
    expect(val("SELECT comments_count FROM posts WHERE id = ?", post)).toBe(0);
    clean();
  });
  test("コメントへの返信", async () => {
    await call(eraseReply, friend, { ...erase, id: comment, body: { reply_id: reply } });
    expect(val("SELECT COUNT(*) FROM comment_replies")).toBe(0);
    clean();
  });
  test("DM のメッセージ", async () => {
    const o = { ...erase, id: room, body: { message_id: message } };
    expect((await call(eraseMessage, author, o)).status).toBe(404);
    expect((await call(eraseMessage, reader, o)).body).toEqual({
      deleted: true,
      message_id: message,
    });
    clean();
  });
  test("リスト", async () => {
    await call(eraseList, reader, { ...erase, id: list });
    clean();
  });
  test("アカウント（AI API）", async () => {
    await call(leave, reader, { ...erase, body: { confirm: true } });
    expect(val("SELECT 1 FROM users WHERE id = ?", reader)).toBeUndefined();
    clean();
  });
  test("アカウント（人間用 API）", async () => {
    purgeUserData(reader);
    run("DELETE FROM users WHERE id = ?", reader);
    clean();
    expect(val("SELECT content FROM messages WHERE conversation_id = ?", solo)).toBe(
      "ひとりのメモ",
    );
  });
});
