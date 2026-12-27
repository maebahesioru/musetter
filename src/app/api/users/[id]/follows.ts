import { api, page, rows } from "@/lib/open";
import { getBlockRelatedUserIds, isFollowing } from "@/lib/privacy";

import { profile } from "./profile";

export const followList = (kind: string, join: string, filter: string) =>
  api(
    `Get ${kind} error:`,
    async (r, p, q) => {
      const [id, viewer] = await profile(r, p),
        v = viewer ?? 0;
      return rows(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio FROM follows f JOIN users u ON f.${join}_id = u.id WHERE f.${filter}_id = ? AND u.id NOT IN (${getBlockRelatedUserIds(v).join()}) ORDER BY f.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
        id,
        ...page(q, 500, 500),
      ).map((x) => ({
        ...x,
        isFollowing: isFollowing(v, x.id),
        isMutual: isFollowing(v, x.id) && isFollowing(x.id, v),
      }));
    },
    `Failed to get ${kind}`,
  );
