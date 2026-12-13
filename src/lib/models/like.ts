import { getDb, saveDb } from "../db";

export interface Like {
  id: number;
  user_id: number;
  post_id: number;
  created_at: string;
}

// いいねを追加
export async function addLike(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();

  // 既にいいねしているか確認
  const existing = db.exec(
    "SELECT id FROM likes WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    return false; // 既にいいね済み
  }

  // いいねを追加
  db.run("INSERT INTO likes (user_id, post_id) VALUES (?, ?)", [
    userId,
    postId,
  ]);

  // 投稿のいいね数を更新
  db.run("UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?", [
    postId,
  ]);

  await saveDb();
  return true;
}

// いいねを削除
export async function removeLike(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();

  // いいねが存在するか確認
  const existing = db.exec(
    "SELECT id FROM likes WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );

  if (existing.length === 0 || existing[0].values.length === 0) {
    return false; // いいねしていない
  }

  // いいねを削除
  db.run("DELETE FROM likes WHERE user_id = ? AND post_id = ?", [
    userId,
    postId,
  ]);

  // 投稿のいいね数を更新
  db.run(
    "UPDATE posts SET likes_count = CASE WHEN likes_count > 0 THEN likes_count - 1 ELSE 0 END WHERE id = ?",
    [postId]
  );

  await saveDb();
  return true;
}

// ユーザーが投稿にいいねしているか確認
export async function hasUserLiked(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM likes WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

// ユーザーがいいねした投稿IDのリストを取得
