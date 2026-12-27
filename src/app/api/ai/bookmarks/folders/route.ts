import { ai, made, must, need, num, run, saveDb, text, val, type In, rows } from "@/lib/ai";
import { bookmarkFolderLimit } from "@/lib/models/shop";

import { deleteOwned, listOwned } from "../../owned";

const FOLDER = "SELECT 1 FROM bookmark_folders WHERE id = ? AND user_id = ?";
const short = (name: string) => need(name.length <= 100, "name は100文字以内です");

export const GET = listOwned("folders", 1000, 1000, (u, ...page) =>
  rows(
    "SELECT f.id, f.name, f.created_at, (SELECT COUNT(*) FROM bookmarks b WHERE b.folder_id = f.id AND b.user_id = f.user_id) AS count FROM bookmark_folders f WHERE f.user_id = ? ORDER BY f.created_at ASC, f.id ASC LIMIT ? OFFSET ?",
    u,
    ...page,
  ),
);

export const POST = ai("write", 30, (u, b: In<"name">) => {
  const name = text(b.name),
    max = bookmarkFolderLimit(u);
  need(name, "name が必要です");
  short(name);
  need(
    must("SELECT COUNT(*) FROM bookmark_folders WHERE user_id = ?", u) < max,
    `ブックマークフォルダは${max}件まで作成できます`,
  );
  const id = val(
    "INSERT INTO bookmark_folders (user_id, name) VALUES (?, ?) RETURNING id",
    u,
    name,
  );
  saveDb();
  return made({ folder: { id, name } });
});

export const PATCH = ai("write", 30, (u, b: In<"id" | "name">) => {
  const id = num(b.id),
    name = text(b.name);
  need(id && name, "id と name が必要です");
  short(name);
  need(val(FOLDER, id, u), "フォルダが見つかりません", 404);
  run("UPDATE bookmark_folders SET name = ? WHERE id = ?", name, id);
  saveDb();
  return { folder: { id, name } };
});

export const DELETE = deleteOwned(
  "folder_id",
  30,
  "フォルダ",
  "bookmark_folders WHERE id = ? AND user_id = ?",
);
