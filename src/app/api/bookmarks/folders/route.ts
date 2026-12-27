import { bookmarkFolderLimit } from "@/lib/models/shop";
import {
  api,
  claim,
  need,
  ok,
  rows,
  run,
  saveDb,
  self,
  str,
  val,
  type In,
  must,
  num,
} from "@/lib/open";

const short = (name: string) => need(name.length <= 50, "フォルダ名は50文字以内で入力してください");
const unique = (u: number, name: string, id = 0) =>
  need(
    !val("SELECT 1 FROM bookmark_folders WHERE user_id = ? AND name = ? AND id != ?", u, name, id),
    "同じ名前のフォルダが既に存在します",
  );
const own = (u: number, id: number) =>
  need(
    val("SELECT 1 FROM bookmark_folders WHERE id = ? AND user_id = ?", id, u),
    "Folder not found",
    404,
  );

export const GET = api("Get bookmark folders error:", async (r, _, q) =>
  rows(
    "SELECT f.id, f.name, f.created_at, (SELECT COUNT(*) FROM bookmarks WHERE folder_id = f.id) as bookmark_count FROM bookmark_folders f WHERE f.user_id = ? ORDER BY f.created_at DESC",
    await self(r, q.get("userId")),
  ),
);

export const POST = claim("Create bookmark folder error:", (u, b: In<"name">) => {
  const name = str(b.name).trim(),
    max = bookmarkFolderLimit(u);
  need(name, "userId and name are required");
  short(name);
  need(
    must("SELECT COUNT(*) FROM bookmark_folders WHERE user_id = ?", u) < max,
    `ブックマークフォルダは${max}件まで作成できます`,
  );
  unique(u, name);
  const id = must(
    "INSERT INTO bookmark_folders (user_id, name) VALUES (?, ?) RETURNING id",
    u,
    name,
  );
  saveDb();
  return { id, name, bookmark_count: 0 };
});

export const DELETE = claim("Delete bookmark folder error:", (u, { folderId }: In<"folderId">) => {
  const id = num(folderId);
  need(id, "userId and folderId are required");
  own(u, id);
  run("UPDATE bookmarks SET folder_id = NULL WHERE folder_id = ?", id);
  run("DELETE FROM bookmark_folders WHERE id = ?", id);
  return ok();
});

export const PATCH = claim(
  "Update bookmark folder error:",
  (u, { folderId, name: raw }: In<"folderId" | "name">) => {
    const id = num(folderId),
      name = str(raw).trim();
    need(id && name, "userId, folderId and name are required");
    short(name);
    own(u, id);
    unique(u, name, id);
    run("UPDATE bookmark_folders SET name = ? WHERE id = ?", name, id);
    return ok();
  },
);
