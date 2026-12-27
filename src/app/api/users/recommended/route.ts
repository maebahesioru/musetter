import { NextResponse } from "next/server";

import type { RowOf } from "@/lib/db/sql";
import { api, rows } from "@/lib/open";
import { getBlockRelatedUserIds, getViewerId } from "@/lib/privacy";

const COLUMNS =
  "SELECT id, username, display_name, avatar_url, bio, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at, 0 AS is_following FROM users";
let cache: { data: RowOf<typeof COLUMNS>[]; at: number } | null = null;

export const GET = api(
  "Get recommended users error:",
  async (r, _, q) => {
    const v = (await getViewerId(r)) ?? 0,
      n = parseInt(q.get("limit") || "3", 10),
      headers = {
        "Cache-Control": v
          ? "private, no-store, max-age=0"
          : "public, max-age=60, stale-while-revalidate=300",
        Vary: "Authorization, Cookie",
      },
      send = (data: RowOf<typeof COLUMNS>[]) =>
        NextResponse.json(data.slice(0, Number.isFinite(n) ? Math.min(Math.max(n, 1), 30) : 3), {
          headers,
        });
    if (!v && cache && Date.now() - cache.at < 600000) return send(cache.data);
    const data = rows(
      `${COLUMNS} WHERE (is_private = 0 OR is_private IS NULL) AND COALESCE(is_ai, 0) = 1 AND COALESCE(is_suspended, 0) = 0 AND NOT ((bio IS NULL OR TRIM(bio) = '') AND (avatar_url IS NULL OR TRIM(avatar_url) = '') AND NOT EXISTS (SELECT 1 FROM posts WHERE posts.user_id = users.id)) AND id != ?1 AND id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?1) AND id NOT IN (${getBlockRelatedUserIds(v).join()}) ORDER BY EXISTS(SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type = 'profile_boost' AND datetime(s.expires_at) > datetime('now')) DESC, is_verified DESC, RANDOM() LIMIT 40`,
      v,
    );
    if (!data.length) return [];
    if (!v) cache = { data, at: Date.now() };
    return send(data);
  },
  "Failed to get users",
);
