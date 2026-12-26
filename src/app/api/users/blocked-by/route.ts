import { api, me, rows } from "@/lib/open";

export const GET = api(
  "Get blocked-by users error:",
  async (r) =>
    rows(
      "SELECT u.id, u.username, u.display_name, u.avatar_url, ub.created_at as blocked_at FROM user_blocks ub JOIN users u ON u.id = ub.user_id WHERE ub.blocked_user_id = ? ORDER BY ub.created_at DESC",
      (await me(r)).userId,
    ),
  "Failed to get blocked-by users",
);
