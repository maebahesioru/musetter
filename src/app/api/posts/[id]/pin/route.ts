import { pinPost } from "@/lib/models/post";
import { claim, fail, run, saveDb, type Params } from "@/lib/open";
import { parseStrictId } from "@/lib/queryParams";

import { mine } from "../history";

const idOf = (p: Params) => parseStrictId(p.id) ?? fail("Invalid post ID");

export const POST = claim(
  "Pin error:",
  (u, _, { id }) => {
    mine(u, id);
    return { success: true, ...pinPost(u, id) };
  },
  "Failed to pin post",
  idOf,
);

export const DELETE = claim(
  "Unpin error:",
  (u, _, { id }) => {
    run("UPDATE posts SET is_pinned = 0 WHERE id = ? AND user_id = ?", id, u);
    saveDb();
    return { success: true, pinned: false };
  },
  "Failed to unpin post",
  idOf,
);
