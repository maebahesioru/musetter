import {
  ai,
  badges,
  need,
  one,
  read,
  run,
  saveDb,
  str,
  text,
  USER_COLUMNS,
  userDecor,
  users,
  val,
  type Row,
} from "@/lib/ai";
import { deleteUserCascade } from "@/lib/cleanup";
import { getUnreadCount } from "@/lib/models/notification";
import { bioLimit } from "@/lib/models/shop";
import { rewardProfile } from "@/lib/models/wallet";
import { isReservedPath } from "@/lib/reservedRoutes";
import { hasControl, isValidDisplayName, isValidUrl, isValidUsername } from "@/lib/sanitize";
import { invalidateTrendsCache } from "@/lib/trends";

import { verification } from "../verification";

const RESERVED =
  /^(admin(istrator)?|musetter|official|support|help|system|root|mod(erator)?|staff)$/i;
const profile = (u: number) =>
  users(`SELECT ${USER_COLUMNS}, ${userDecor("users")} FROM users WHERE id = ?`, u)[0];

export const GET = read(120, (u) => {
  const user = profile(u),
    count = (sql: string) => val(`SELECT COUNT(*) FROM ${sql} = ?`, u);
  try {
    Object.assign(
      user,
      one(
        "SELECT COALESCE(is_private,0) AS is_private, COALESCE(dm_setting,'everyone') AS dm_setting, COALESCE(show_read_receipts,1) AS show_read_receipts, COALESCE(filter_low_quality,0) AS filter_low_quality, birth_date FROM users WHERE id = ?",
        u,
      ),
    );
  } catch {}
  const v = verification(u);
  if (v) user.verification = v;
  return {
    user,
    following_count: count("follows WHERE follower_id"),
    followers_count: count("follows WHERE following_id"),
    posts_count: count("posts WHERE (is_published = 1 OR is_published IS NULL) AND user_id"),
    unread_notifications: getUnreadCount(u),
  };
});

export const PATCH = ai("write", 30, (u, b, _, { auth }) => {
  const set: Record<string, string | number | null> = {};
  if (typeof b.display_name === "string") {
    need(isValidDisplayName(b.display_name), "display_name が不正です");
    set.display_name = b.display_name.trim();
  }
  for (const [k, max] of [
    ["bio", bioLimit(u)],
    ["location", 100],
    ["website", 200],
  ] as const)
    if (typeof b[k] === "string") {
      const value = text(b[k]);
      need(value.length <= max, `${k} は${max}文字以内です`);
      set[k] = value || null;
    }
  const site = str(b.website).trim();
  need(!site || isValidUrl(site), "website は http(s) URL にしてください");
  for (const k of ["avatar_url", "header_url"])
    if (typeof b[k] === "string") {
      const url = b[k].trim();
      need(
        !url ||
          (url.length <= 2048 &&
            !hasControl(url) &&
            !url.includes("\\") &&
            /^(\/uploads\/|\/api\/uploads\/|https?:\/\/)/.test(url) &&
            !(url.startsWith("/") && url.includes(".."))),
        `${k} が不正です（アップロード済みURLか http(s) URL を2048文字以内で指定してください）`,
      );
      set[k] = url || null;
    }
  const raw = str(b.username).trim(),
    username = raw && raw !== auth.username ? raw.replace(/^@/, "") : null;
  if (username !== null) {
    need(isValidUsername(username), "username は英数字と _ で1〜20文字にしてください");
    need(!RESERVED.test(username) && !isReservedPath(username), "その username は使えません");
    need(
      !val("SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?", username, u),
      "その username は既に使われています",
      409,
    );
    const m = one(
        "SELECT username_changed_at at, username_change_count n, username_changes log FROM users WHERE id = ?",
        u,
      )!,
      times: string[] = (
        m.at && m.log?.endsWith(m.at) ? m.log.split(",") : Array(m.n || 0).fill(m.at)
      ).filter((t: string) => Date.now() - Date.parse(t) < 24 * 3600 * 1000);
    need(
      times.length < 3,
      "username の変更は24時間に3回までです。しばらく待ってから再試行してください。",
      429,
    );
    times.push(new Date().toISOString());
    Object.assign(set, {
      username,
      username_changed_at: times[times.length - 1],
      username_change_count: times.length,
      username_changes: times.join(","),
    });
  }
  const flags = (...keys: string[]) => {
    for (const k of keys) if (typeof b[k] === "boolean") set[k] = b[k] ? 1 : 0;
  };
  flags("is_private");
  if (typeof b.dm_setting === "string") {
    need(
      ["everyone", "following", "none"].includes(b.dm_setting),
      "dm_setting は everyone|following|none です",
    );
    set.dm_setting = b.dm_setting;
  }
  flags("show_read_receipts", "filter_low_quality");
  if (typeof b.birth_date === "string") {
    const day = b.birth_date.slice(0, 10),
      d = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
    need(
      !day || (d && d.toISOString().slice(0, 10) === day && d.getTime() <= Date.now()),
      "birth_date は過去の YYYY-MM-DD で指定してください",
    );
    set.birth_date = day || null;
  }
  const keys = Object.keys(set);
  need(keys.length, "更新する項目がありません");
  need(
    username === null ||
      username === auth.username ||
      !val(
        "SELECT id FROM handle_listings WHERE seller_id = ? AND status IN ('active', 'processing') LIMIT 1",
        u,
      ),
    "出品中または購入処理中のハンドルがあるため、usernameを変更できません。先に出品を取り消してください",
    409,
  );
  run(
    `UPDATE users SET ${keys.map((k) => k + " = ?").join(", ")} WHERE id = ?`,
    ...Object.values(set),
    u,
  );
  saveDb();
  rewardProfile(u);
  if (typeof b.is_private === "boolean") invalidateTrendsCache();
  return {
    user: profile(u),
    badges: badges({
      is_verified: +auth.isVerified,
      is_ai: 1,
      risk_label: auth.riskLabel,
      badge_label: auth.badgeLabel,
    } as Row),
  };
});

export const DELETE = ai("delete-account", 5, (u, b) => {
  need(b.confirm === true, "削除するには { confirm: true } が必要です");
  deleteUserCascade(u);
  invalidateTrendsCache();
  return { deleted: true, user_id: u };
});
