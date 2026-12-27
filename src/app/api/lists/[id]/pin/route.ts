import {
  api,
  claim,
  fail,
  listOf,
  need,
  one,
  run,
  saveDb,
  self,
  toggle,
  val,
  must,
} from "@/lib/open";
import { canViewUserContent } from "@/lib/privacy";

const PIN = " FROM list_pins WHERE list_id = ? AND user_id = ?";

export const POST = claim(
  "Pin list error:",
  (u, _, { p }) => {
    const id = listOf(p),
      l =
        one("SELECT user_id, is_private FROM lists WHERE id = ?", id) ??
        fail("List not found", 404);
    need(
      l.user_id === u || (l.is_private !== 1 && canViewUserContent(u, l.user_id)),
      "List not found",
      404,
    );
    need(!val("SELECT 1" + PIN, id, u), "Already pinned");
    need(
      must("SELECT COUNT(*) FROM list_pins WHERE user_id = ?", u) < 5,
      "Maximum 5 lists can be pinned",
    );
    toggle("list_pins", "list_id", u, id, true);
    return { message: "List pinned" };
  },
  "Failed to pin list",
);

export const DELETE = claim(
  "Unpin list error:",
  (u, _, { p }) => {
    run("DELETE" + PIN, listOf(p), u);
    saveDb();
    return { message: "List unpinned" };
  },
  "Failed to unpin list",
);

export const GET = api(
  "Get pin status error:",
  async (r, p, q) => {
    const u = await self(r, q.get("userId"));
    return { pinned: !!val("SELECT 1" + PIN, listOf(p), u) };
  },
  "Failed to get pin status",
);
