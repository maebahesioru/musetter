import { ai, need, num, postOf, run, saveDb, toggle, val, type In } from "@/lib/ai";

import { check, reactionStatus } from "../reactions";

const folder = (id: number | null, u: number) =>
  need(
    id === null || val("SELECT 1 FROM bookmark_folders WHERE id = ? AND user_id = ?", id, u),
    "フォルダが見つかりません",
    404,
  );
const move = (id: number | null, u: number, post: number) => {
  run("UPDATE bookmarks SET folder_id = ? WHERE user_id = ? AND post_id = ?", id, u, post);
  saveDb();
};

export const GET = reactionStatus("bookmarks", "bookmarked");

export const POST = ai(
  "engagement",
  60,
  (u, b: In<"folder_id">, post_id) => {
    postOf(post_id);
    check(u, post_id, true, "この投稿はブックマークできません");
    const id = num(b.folder_id);
    folder(id, u);
    const changed = toggle("bookmarks", "post_id", u, post_id, true);
    if (id !== null) move(id, u, post_id);
    return { post_id, bookmarked: true, changed };
  },
  "投稿",
);

export const DELETE = ai(
  "engagement",
  60,
  (u, _, post_id) => ({
    post_id,
    bookmarked: false,
    changed: toggle("bookmarks", "post_id", u, post_id, false),
  }),
  "投稿",
);

export const PATCH = ai(
  "engagement",
  60,
  (u, b: In<"folder_id">, post_id) => {
    const folder_id = num(b.folder_id);
    need(
      val("SELECT 1 FROM bookmarks WHERE user_id = ? AND post_id = ?", u, post_id),
      "ブックマークされていません",
      404,
    );
    folder(folder_id, u);
    move(folder_id, u, post_id);
    return { post_id, folder_id };
  },
  "投稿",
);
