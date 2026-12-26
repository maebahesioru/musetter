import { api, rows, self } from "@/lib/open";

export const restrictedUsers = (kind: string, table: string) =>
  api(
    `Get ${kind} users error:`,
    async (r, _, q) =>
      rows(
        `SELECT u.id, u.username, u.display_name, u.avatar_url FROM user_${table} b JOIN users u ON b.${kind}_user_id = u.id WHERE b.user_id = ? ORDER BY b.created_at DESC`,
        await self(r, q.get("userId")),
      ),
    `Failed to get ${kind} users`,
  );
