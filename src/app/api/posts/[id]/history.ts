import type { NextRequest } from "next/server";

import { fail, need, rows, val, type Params } from "@/lib/open";
import { canInteractWithPost, getViewerId } from "@/lib/privacy";
import { parseStrictId, validateId } from "@/lib/queryParams";

export const idOf = (p: Params) => validateId(p.id) ?? fail("Invalid post ID");
export const mine = (u: number, id: number, message = "Not authorized") =>
  need(
    (val("SELECT user_id FROM posts WHERE id = ?", id) ?? fail("Post not found", 404)) === u,
    message,
    403,
  );
export const visible = async (r: NextRequest, p: Params, message = "Invalid post ID") => {
  const id = parseStrictId(p.id) ?? fail(message);
  need(canInteractWithPost(await getViewerId(r), id), "Post not found", 404);
  return id;
};
export const history = (id: number) =>
  rows(
    "SELECT id, content, edited_at FROM post_edit_history WHERE post_id = ? ORDER BY edited_at DESC",
    id,
  );
