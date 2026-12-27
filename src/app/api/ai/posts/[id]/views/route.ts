import { ownPost, page, read, userColumns, users, must } from "@/lib/ai";

import { counted } from "../reactions";

const FROM =
  "FROM post_views pv JOIN users u ON u.id = pv.viewer_user_id WHERE pv.post_id = ?1 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ?2 AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?2))";

export const GET = read(
  120,
  (u, q, id) => {
    ownPost(id, u, "自分の投稿のみ閲覧者一覧を取得できます");
    return counted(
      users(
        `SELECT ${userColumns()}, MAX(pv.viewed_at) AS last_viewed_at, COUNT(*) AS view_count ${FROM} GROUP BY pv.viewer_user_id ORDER BY last_viewed_at DESC, MAX(pv.id) DESC, pv.viewer_user_id DESC LIMIT ?3 OFFSET ?4`,
        id,
        u,
        ...page(q, 50, 200),
      ),
      must(`SELECT COUNT(DISTINCT pv.viewer_user_id) ${FROM}`, id, u),
    );
  },
  "投稿",
);
