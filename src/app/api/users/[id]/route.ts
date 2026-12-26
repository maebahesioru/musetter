import { checkPassword } from "@/lib/account";
import { verifyAccessToken } from "@/lib/auth";
import { evict } from "@/lib/cache";
import { deleteUnusedUploads, deleteUploadIfUnused, purgeUserData, uploadsOf } from "@/lib/cleanup";
import { bioLimit } from "@/lib/models/shop";
import { rewardProfile } from "@/lib/models/wallet";
import { act, api, fail, limit, need, ok, one, run, saveDb, val, type Row } from "@/lib/open";
import { isBlockedBetween, isSuspendedUser } from "@/lib/privacy";
import { validateId } from "@/lib/queryParams";
import { isReservedPath } from "@/lib/reservedRoutes";
import { isValidDisplayName, isValidUrl, isValidUsername, sanitizeContent } from "@/lib/sanitize";
import { invalidateTrendsCache } from "@/lib/trends";

const cache = new Map<number, { data: Row; at: number }>();
const idOf = (p: Row) => validateId(p.id) ?? fail("Invalid user ID");
const COLUMNS =
  "SELECT id, username, display_name, bio, avatar_url, header_url, location, website, ";

export const PATCH = act("Update user error:", (u, b, { p }) => {
  need(u === idOf(p), "Unauthorized", 403);
  for (const k of [
    "display_name",
    "bio",
    "avatar_url",
    "header_url",
    "location",
    "website",
    "birth_date",
  ])
    need(b[k] == null || typeof b[k] === "string", k + " は文字列で指定してください");
  const old =
      one("SELECT avatar_url, header_url, username FROM users WHERE id = ?", u) ??
      fail("User not found", 404),
    set: Record<string, string | number | null> = {},
    { username, display_name, bio, location, website, birth_date, is_private, dm_setting } = b;
  if (username !== undefined) {
    need(
      isValidUsername(username),
      "ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます",
    );
    need(!isReservedPath(username), "このユーザー名は使用できません");
    set.username = username.toLowerCase();
    need(
      !val("SELECT 1 FROM users WHERE LOWER(username) = ? AND id != ?", set.username, u),
      "このユーザー名は既に使用されています",
    );
  }
  if (display_name !== undefined) {
    need(!display_name || isValidDisplayName(display_name), "Invalid display name");
    set.display_name = display_name || null;
  }
  if (bio !== undefined) {
    const max = bioLimit(u),
      text = bio ? sanitizeContent(bio) : null;
    need(!text || text.length <= max, `bio は${max}文字以内です`);
    set.bio = text;
  }
  for (const k of ["avatar", "header"]) {
    const url = b[k + "_url"];
    if (url === undefined) continue;
    need(!url || url.length <= 2048, "画像URLが長すぎます");
    need(!url || /^(\/(api\/)?uploads\/|https?:\/\/)/.test(url), `Invalid ${k} URL`);
    set[k + "_url"] = url || null;
  }
  if (location !== undefined)
    set.location = location ? sanitizeContent(location).slice(0, 30) : null;
  if (website !== undefined) {
    need(!website || isValidUrl(website), "Invalid website URL");
    set.website = website || null;
  }
  if (birth_date !== undefined) {
    need(!birth_date || /^\d{4}-\d{2}-\d{2}$/.test(birth_date), "Invalid birth date format");
    set.birth_date = birth_date || null;
  }
  if (is_private !== undefined) {
    need(typeof is_private === "boolean", "is_private は真偽値で指定してください");
    set.is_private = +is_private;
  }
  if (dm_setting !== undefined) {
    need(["everyone", "following", "none"].includes(dm_setting), "Invalid DM setting");
    set.dm_setting = dm_setting;
  }
  for (const k of ["show_read_receipts", "filter_low_quality"])
    if (b[k] !== undefined) {
      need([true, false, 0, 1].includes(b[k]), k + " は真偽値で指定してください");
      set[k] = +b[k];
    }
  const keys = Object.keys(set);
  need(keys.length, "No fields to update");
  need(
    !set.username ||
      set.username === old.username ||
      !val(
        "SELECT 1 FROM handle_listings WHERE seller_id = ? AND status IN ('active', 'processing') LIMIT 1",
        u,
      ),
    "出品中または購入処理中のハンドルがあるため、ユーザー名を変更できません。先に出品を取り消してください",
    409,
  );
  run(
    `UPDATE users SET ${keys.map((k) => k + " = ?").join(", ")} WHERE id = ?`,
    ...Object.values(set),
    u,
  );
  saveDb();
  for (const k of ["avatar_url", "header_url"]) if (k in set) deleteUploadIfUnused(old[k]);
  rewardProfile(u);
  cache.delete(u);
  if (is_private !== undefined) invalidateTrendsCache();
  return {
    success: true,
    user: one(COLUMNS + "birth_date, created_at FROM users WHERE id = ?", u),
  };
});

export const GET = api("Get user error:", async (r, p) => {
  const id = idOf(p),
    v = (await verifyAccessToken(r))?.userId;
  if (v !== id) {
    need(!isBlockedBetween(v, id), "このアカウントは表示できません", 403);
    need(!isSuspendedUser(id), "User not found", 404);
  }
  let hit = cache.get(id);
  if (!hit || Date.now() - hit.at >= 10000) {
    hit = {
      data:
        one(
          COLUMNS +
            "is_private, is_verified, created_at, (SELECT COUNT(*) FROM follows WHERE follower_id = ?1) following_count, (SELECT COUNT(*) FROM follows WHERE following_id = ?1) followers_count FROM users WHERE id = ?1",
          id,
        ) ?? fail("User not found", 404),
      at: Date.now(),
    };
    cache.set(id, hit);
    evict(cache, 100);
  }
  return {
    ...hit.data,
    ...(v === id &&
      one<Row>(
        "SELECT account_number, COALESCE(dm_setting, 'everyone') dm_setting, COALESCE(show_read_receipts, 1) show_read_receipts, COALESCE(filter_low_quality, 1) filter_low_quality, COALESCE(totp_enabled, 0) totp_enabled FROM users WHERE id = ?",
        id,
      )),
  };
});

export const DELETE = act(
  "Delete user error:",
  async (u, { password }, { p }) => {
    need(u === idOf(p), "Unauthorized", 403);
    limit(
      `account-delete:${u}`,
      5,
      "試行回数が多すぎます。しばらく待ってから再試行してください",
      900000,
    );
    need(password, "パスワードが必要です");
    const user =
      one("SELECT password FROM users WHERE id = ?", u) ?? fail("ユーザーが見つかりません", 404);
    need(await checkPassword(password, user.password), "パスワードが正しくありません");
    const urls = uploadsOf(u);
    purgeUserData(u);
    run("DELETE FROM users WHERE id = ?", u);
    cache.delete(u);
    deleteUnusedUploads(urls);
    run("DELETE FROM upload_files WHERE user_id = ?", u);
    return ok();
  },
  "アカウントの削除に失敗しました",
);
