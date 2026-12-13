import { getDb, saveDb } from '../db';

export interface Bookmark {
  id: number;
  user_id: number;
  post_id: number;
  created_at: string;
}


export async function addBookmark(userId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  
  try {
    db.run(
      'INSERT INTO bookmarks (user_id, post_id) VALUES (?, ?)',
      [userId, postId]
    );
    await saveDb();
    return true;
  } catch {
    return false;
  }
}

export async function removeBookmark(userId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  
  db.run(
    'DELETE FROM bookmarks WHERE user_id = ? AND post_id = ?',
    [userId, postId]
  );
  await saveDb();
  return true;
}

export async function isBookmarked(userId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    'SELECT id FROM bookmarks WHERE user_id = ? AND post_id = ?',
    [userId, postId]
  );
  return result.length > 0 && result[0].values.length > 0;
}
