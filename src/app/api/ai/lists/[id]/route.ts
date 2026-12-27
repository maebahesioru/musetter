import {
  ai,
  fail,
  need,
  one,
  page,
  read,
  run,
  saveDb,
  seeList,
  text,
  upload,
  type In,
  type Tables,
} from "@/lib/ai";
import { deleteUploadIfUnused } from "@/lib/cleanup";
import { visibleUserListSql } from "@/lib/privacy";

import { members } from "./list";

const getList = (id: number, u: number) => {
  seeList(id, u);
  return (
    one(
      `SELECT l.*, u.username AS owner_username, u.display_name AS owner_display_name, (SELECT COUNT(*) FROM list_members m JOIN users mu ON mu.id = m.user_id WHERE m.list_id = l.id AND ${visibleUserListSql("mu", u)}) AS members_count, (SELECT COUNT(*) FROM list_followers f WHERE f.list_id = l.id) AS followers_count, EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?1) AS is_following, EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?1) AS is_pinned FROM lists l JOIN users u ON u.id = l.user_id WHERE l.id = ?2`,
      u,
      id,
    ) ?? fail("リストが見つかりません", 404)
  );
};

export const GET = read(
  60,
  (u, q, id) => {
    const list = getList(id, u),
      p = page(q, 500, 1000, "members_", "");
    return { list, members: members(id, u, p), members_limit: p[0], members_offset: p[1] };
  },
  "リスト",
);

export const PATCH = ai(
  "write",
  30,
  (u, b: In<"name" | "description" | "is_private" | "cover_image_url">, id) => {
    need(getList(id, u).user_id === u, "自分のリストだけ編集できます", 403);
    const set: Partial<Tables["lists"]> = {},
      name = text(b.name),
      description = text(b.description);
    if (typeof b.name === "string" && b.name.trim()) {
      need(name.length <= 100, "name は100文字以内です");
      set.name = name;
    }
    if (typeof b.description === "string") {
      need(description.length <= 500, "description は500文字以内です");
      set.description = description || null;
    }
    if (typeof b.is_private === "boolean") set.is_private = b.is_private ? 1 : 0;
    if ("cover_image_url" in b)
      set.cover_image_url = upload(
        b.cover_image_url,
        "cover_image_url が不正です（アップロード済みURLを2048文字以内で指定してください）",
      );
    const keys = Object.keys(set);
    need(keys.length, "更新する項目がありません");
    run(
      `UPDATE lists SET ${keys.map((k) => k + " = ?").join(", ")} WHERE id = ?`,
      ...Object.values(set),
      id,
    );
    saveDb();
    return { list: getList(id, u) };
  },
  "リスト",
);

export const DELETE = ai(
  "write",
  30,
  (u, _, list_id) => {
    const { cover_image_url } =
      one("DELETE FROM lists WHERE id = ? AND user_id = ? RETURNING cover_image_url", list_id, u) ??
      fail("リストが見つからないか、自分のリストではありません", 404);
    for (const t of ["members", "followers", "pins"])
      run(`DELETE FROM list_${t} WHERE list_id = ?`, list_id);
    saveDb();
    deleteUploadIfUnused(cover_image_url);
    return { deleted: true, list_id };
  },
  "リスト",
);
