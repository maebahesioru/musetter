import { ai, fail, need, one, page, read, run, saveDb, type In } from "@/lib/ai";
import { deletePost, deleteUploadIfUnused } from "@/lib/cleanup";
import { entry } from "@/lib/json";

export const listOwned = <const K extends string, T>(
  field: K,
  fallback: number,
  max: number,
  load: (u: number, ...page: readonly [number, number]) => T[],
) => read(60, (u, q) => entry(field, load(u, ...page(q, fallback, max))));

export const deleteOwned = (field: string, limit: number, label: string, from: string) =>
  ai("write", limit, (u, b: In<"id">, _, { r }) => {
    const id = typeof b.id === "number" ? b.id : Number(new URL(r.url).searchParams.get("id"));
    need(id, "id が必要です");
    const { image_url } =
      one(`SELECT * FROM ${from}`, id, u) ?? fail(label + "が見つかりません", 404);
    if (field === "post_id") deletePost(id);
    else {
      run(`DELETE FROM ${from}`, id, u);
      if (field === "folder_id")
        run("UPDATE bookmarks SET folder_id = NULL WHERE folder_id = ? AND user_id = ?", id, u);
      saveDb();
      deleteUploadIfUnused(image_url);
    }
    return { deleted: true, [field]: id };
  });
