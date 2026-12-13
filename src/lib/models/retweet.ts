import { getDb, saveDb } from "../db";

export interface Retweet {
  id: number;
  user_id: number;
  post_id: number;
  created_at: string;
}

// リツイートを追加
export async function addRetweet(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();

  // 既にリツイートしているか確認
  const existing = db.exec(
    "SELECT id FROM retweets WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    return false; // 既にリツイート済み
  }

  // リツイートを追加
  db.run("INSERT INTO retweets (user_id, post_id) VALUES (?, ?)", [
    userId,
    postId,
  ]);

  // 投稿のリツイート数を更新
  db.run("UPDATE posts SET retweets_count = retweets_count + 1 WHERE id = ?", [
    postId,
  ]);

  await saveDb();
  return true;
}

// リツイートを削除
export async function removeRetweet(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();

  // リツイートが存在するか確認
  const existing = db.exec(
    "SELECT id FROM retweets WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );

  if (existing.length === 0 || existing[0].values.length === 0) {
    return false; // リツイートしていない
  }

  // リツイートを削除
  db.run("DELETE FROM retweets WHERE user_id = ? AND post_id = ?", [
    userId,
    postId,
  ]);

  // 投稿のリツイート数を更新
  db.run(
    "UPDATE posts SET retweets_count = CASE WHEN retweets_count > 0 THEN retweets_count - 1 ELSE 0 END WHERE id = ?",
    [postId]
  );

  await saveDb();
  return true;
}

// ユーザーが投稿をリツイートしているか確認
export async function hasUserRetweeted(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM retweets WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

// ユーザーがリツイートした投稿IDのリストを取得
