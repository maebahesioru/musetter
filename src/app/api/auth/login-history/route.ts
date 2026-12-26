import { api, page, rows, self } from "@/lib/open";

export const GET = api(
  "Get login history error:",
  async (r, _, q) =>
    rows(
      "SELECT id, ip_address, user_agent, device_info, location, success, created_at FROM login_history WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      await self(r, q.get("userId")),
      ...page(q, 20, 100),
    ),
  "Failed to get login history",
);
