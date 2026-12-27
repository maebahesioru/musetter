import { api, claim, listOf, need, run, saveDb, val, oneOf } from "@/lib/open";

import { mine, visible } from "../history";

export const PATCH = claim(
  "Reply setting error:",
  (u, { replySetting }, { id }) => {
    need(oneOf(replySetting, "everyone", "following", "mentioned"), "Invalid reply setting");
    mine(u, id);
    run("UPDATE posts SET reply_setting = ? WHERE id = ?", replySetting, id);
    saveDb();
    return { success: true, replySetting };
  },
  "Failed to update reply setting",
  listOf,
);

export const GET = api(
  "Get reply setting error:",
  async (r, p) => ({
    replySetting:
      val("SELECT reply_setting FROM posts WHERE id = ?", await visible(r, p, "Invalid ID")) ||
      "everyone",
  }),
  "Failed to get reply setting",
);
