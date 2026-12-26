import { api, fail, listOf, me, need, one, rows } from "@/lib/open";
import { canInteractWithPost } from "@/lib/privacy";

export const GET = api(
  "Export data error:",
  async (r, p) => {
    const { userId } = await me(r),
      id = listOf(p);
    need(userId === id, "他のユーザーのデータはダウンロードできません", 403);
    const user =
        one(
          "SELECT id, username, display_name, bio, location, website, created_at FROM users WHERE id = ?",
          id,
        ) ?? fail("User not found", 404),
      seen = (table: string, at: string) =>
        rows(
          `SELECT p.id post_id, p.content post_content, t.created_at ${at} FROM ${table} t JOIN posts p ON t.post_id = p.id WHERE t.user_id = ? ORDER BY t.created_at DESC`,
          id,
        ).filter((x) => canInteractWithPost(id, x.post_id)),
      people = (a: string, b: string) =>
        rows(
          `SELECT u.username, u.display_name, f.created_at followed_at FROM follows f JOIN users u ON f.${a}_id = u.id WHERE f.${b}_id = ?`,
          id,
        );
    return {
      exported_at: new Date().toISOString(),
      user,
      posts: rows(
        "SELECT id, content, image_url, created_at FROM posts WHERE user_id = ? ORDER BY created_at DESC",
        id,
      ),
      likes: seen("likes", "liked_at"),
      bookmarks: seen("bookmarks", "bookmarked_at"),
      following: people("following", "follower"),
      followers: people("follower", "following"),
      messages: rows(
        "SELECT m.content, m.created_at sent_at, GROUP_CONCAT(DISTINCT u.username) as recipients FROM messages m JOIN conversation_participants cp ON m.conversation_id = cp.conversation_id JOIN users u ON cp.user_id = u.id WHERE m.sender_id = ?1 AND cp.user_id != ?1 GROUP BY m.id ORDER BY m.created_at DESC",
        id,
      ),
    };
  },
  "Failed to export data",
);
