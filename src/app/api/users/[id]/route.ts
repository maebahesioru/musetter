import { checkPassword } from "@/lib/account";
import { verifyAccessToken } from "@/lib/auth";
import { evict } from "@/lib/cache";
import { deleteUnusedUploads, deleteUploadIfUnused, purgeUserData, uploadsOf } from "@/lib/cleanup";
import type { RowOf } from "@/lib/db/sql";
import { bioLimit } from "@/lib/models/shop";
import { rewardProfile } from "@/lib/models/wallet";
import {
  act,
  api,
  fail,
  limit,
  need,
  ok,
  one,
  run,
  saveDb,
  val,
  type In,
  type Params,
  str,
  type Tables,
  oneOf,
} from "@/lib/open";
import { isBlockedBetween, isSuspendedUser } from "@/lib/privacy";
import { validateId } from "@/lib/queryParams";
import { isReservedPath } from "@/lib/reservedRoutes";
import { isValidDisplayName, isValidUrl, isValidUsername, sanitizeContent } from "@/lib/sanitize";
import { invalidateTrendsCache } from "@/lib/trends";

const cache = new Map<number, { data: RowOf<typeof PUBLIC>; at: number }>();
const idOf = (p: Params) => validateId(p.id) ?? fail("Invalid user ID");
const COLUMNS =
    "SELECT id, username, display_name, bio, avatar_url, header_url, location, website, ",
  PUBLIC =
    `${COLUMNS}is_private, is_verified, created_at, (SELECT COUNT(*) FROM follows WHERE follower_id = ?1) following_count, (SELECT COUNT(*) FROM follows WHERE following_id = ?1) followers_count FROM users WHERE id = ?1` as const;

type Text =
  | "display_name"
  | "bio"
  | "avatar_url"
  | "header_url"
  | "location"
  | "website"
  | "birth_date";
export const PATCH = act(
  "Update user error:",
  (
    u,
    b: In<
      Text | "username" | "is_private" | "dm_setting" | "show_read_receipts" | "filter_low_quality"
    >,
    { p },
  ) => {
    need(u === idOf(p), "Unauthorized", 403);
    const text = (k: Text) => {
        const x = b[k];
        need(x == null || typeof x === "string", k + " は文字列で指定してください");
        return x;
      },
      display_name = text("display_name"),
      bio = text("bio"),
      images = { avatar_url: text("avatar_url"), header_url: text("header_url") },
      location = text("location"),
      website = text("website"),
      birth_date = text("birth_date");
    const old =
        one("SELECT avatar_url, header_url, username FROM users WHERE id = ?", u) ??
        fail("User not found", 404),
      set: Partial<Tables["users"]> = {},
      { username, is_private, dm_setting } = b;
    if (username !== undefined) {
      need(
        typeof username === "string" && isValidUsername(username),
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
      need(display_name && isValidDisplayName(display_name), "Invalid display name");
      set.display_name = display_name;
    }
    if (bio !== undefined) {
      const max = bioLimit(u),
        clean = bio ? sanitizeContent(bio) : null;
      need(!clean || clean.length <= max, `bio は${max}文字以内です`);
      set.bio = clean;
    }
    for (const k of ["avatar_url", "header_url"] as const) {
      const url = images[k];
      if (url === undefined) continue;
      need(!url || url.length <= 2048, "画像URLが長すぎます");
      need(!url || /^(\/(api\/)?uploads\/|https?:\/\/)/.test(url), `Invalid ${k.slice(0, 6)} URL`);
      set[k] = url || null;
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
      need(oneOf(dm_setting, "everyone", "following", "none"), "Invalid DM setting");
      set.dm_setting = dm_setting;
    }
    for (const k of ["show_read_receipts", "filter_low_quality"] as const) {
      const on = b[k];
      if (on === undefined) continue;
      need(typeof on === "boolean" || on === 0 || on === 1, k + " は真偽値で指定してください");
      set[k] = Number(on);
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
    for (const k of ["avatar_url", "header_url"] as const)
      if (k in set) deleteUploadIfUnused(old[k]);
    rewardProfile(u);
    cache.delete(u);
    if (is_private !== undefined) invalidateTrendsCache();
    return {
      success: true,
      user: one(`${COLUMNS}birth_date, created_at FROM users WHERE id = ?`, u),
    };
  },
);

export const GET = api("Get user error:", async (r, p) => {
  const id = idOf(p),
    v = (await verifyAccessToken(r))?.userId;
  if (v !== id) {
    need(!isBlockedBetween(v ?? null, id), "このアカウントは表示できません", 403);
    need(!isSuspendedUser(id), "User not found", 404);
  }
  let hit = cache.get(id);
  if (!hit || Date.now() - hit.at >= 10000) {
    hit = {
      data: one(PUBLIC, id) ?? fail("User not found", 404),
      at: Date.now(),
    };
    cache.set(id, hit);
    evict(cache, 100);
  }
  return {
    ...hit.data,
    ...(v === id &&
      one(
        "SELECT account_number, COALESCE(dm_setting, 'everyone') dm_setting, COALESCE(show_read_receipts, 1) show_read_receipts, COALESCE(filter_low_quality, 1) filter_low_quality, COALESCE(totp_enabled, 0) totp_enabled FROM users WHERE id = ?",
        id,
      )),
  };
});

export const DELETE = act(
  "Delete user error:",
  async (u, { password: given }: In<"password">, { p }) => {
    const password = str(given);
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
