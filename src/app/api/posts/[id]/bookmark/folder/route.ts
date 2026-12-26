import { act, fail, need, run, saveDb, val } from "@/lib/open";
import { validateId } from "@/lib/queryParams";

export const PATCH = act("Update bookmark folder error:", (u, { folderId = null }, { p }) => {
  const id = validateId(p.id) ?? fail("投稿IDが不正です");
  need(folderId === null || (Number.isInteger(folderId) && folderId > 0), "フォルダIDが不正です");
  need(
    val("SELECT 1 FROM bookmarks WHERE user_id = ? AND post_id = ?", u, id),
    "ブックマークが見つかりません",
    404,
  );
  need(
    folderId === null ||
      val("SELECT 1 FROM bookmark_folders WHERE id = ? AND user_id = ?", folderId, u),
    "フォルダが見つかりません",
    404,
  );
  run("UPDATE bookmarks SET folder_id = ? WHERE user_id = ? AND post_id = ?", folderId, u, id);
  saveDb();
  return { success: true, folderId };
});
