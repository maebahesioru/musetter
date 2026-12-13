import { getDb } from "@/lib/db";
import { DEFAULT_MAX_POST_LENGTH } from "@/lib/sanitize";

// 管理画面から設定できる投稿文字数の上限
export const MAX_POST_LENGTH_UPPER_BOUND = 5000;

// system_settings.max_post_length を実効値として読む（未設定・不正値は 280、1〜5000 にクランプ）
export async function getMaxPostLength(): Promise<number> {
  try {
    const db = await getDb();
    const result = db.exec(
      "SELECT value FROM system_settings WHERE key = 'max_post_length'"
    );
    if (result.length > 0 && result[0].values.length > 0) {
      const parsed = parseInt(String(result[0].values[0][0] ?? ""), 10);
      if (Number.isFinite(parsed)) {
        return Math.min(Math.max(parsed, 1), MAX_POST_LENGTH_UPPER_BOUND);
      }
    }
  } catch {
    // system_settings が未作成の場合などは既定値を使う
  }
  return DEFAULT_MAX_POST_LENGTH;
}

export function clampPostLength(value: unknown): number {
  const parsed = parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return DEFAULT_MAX_POST_LENGTH;
  return Math.min(Math.max(parsed, 1), MAX_POST_LENGTH_UPPER_BOUND);
}
