import { NextResponse } from "next/server";

import { isRecord, strings } from "@/lib/json";
import { createNotification } from "@/lib/models/notification";
import { getPollsByPostIds } from "@/lib/models/poll";
import { createPost, getAllPosts, type FeedPost } from "@/lib/models/post";
import { effectivePostLength, mediaLimit, pollOptionLimit } from "@/lib/models/shop";
import { rewardPost } from "@/lib/models/wallet";
import {
  act,
  api,
  did,
  fail,
  made,
  need,
  rows,
  run,
  saveDb,
  str,
  val,
  type In,
  isId,
  type Body,
} from "@/lib/open";
import {
  canViewUserContent,
  getBlockRelatedUserIds,
  getViewerId,
  stripInvisibleQuotedPosts,
} from "@/lib/privacy";
import { hit } from "@/lib/rateLimit";
import { hasControl, isValidPostContent, sanitizeContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { checkSpam } from "@/lib/spam";
import { invalidateTrendsCache } from "@/lib/trends";
import { parseClientDateTime, parseDbDate } from "@/lib/utils/date";

type Status = Record<"isLiked" | "isDisliked" | "isBookmarked" | "isRetweeted", boolean>;
const cache = new Map<string, { data: Map<number, Status>; at: number }>();
const statuses = (v: number, ids: number[], now: number) => {
  const key = `${v}-${ids.join()}`,
    cached = cache.get(key);
  if (cached && now - cached.at < 2000) return cached.data;
  const data = new Map(
    ids.map((id): [number, Status] => [
      id,
      {
        isLiked: did(v, "like", id),
        isDisliked: did(v, "dislike", id),
        isBookmarked: did(v, "bookmark", id),
        isRetweeted: did(v, "retweet", id),
      },
    ]),
  );
  cache.set(key, { data, at: now });
  const [oldest = ""] = cache.keys();
  if (cache.size > 100) cache.delete(oldest);
  return data;
};
const score = (p: FeedPost, now: number, seen: Set<number>, seed: number) => {
  const age = Math.max((now - parseDbDate(p.created_at).getTime()) / 3600000, 0.1),
    spam = p.spam_score;
  return (
    (p.likes_count + p.comments_count * 2 + p.retweets_count + 1) *
    (1 / (1 + age / 12)) *
    (p.username.startsWith("x_") ? 0.02 : age < 1 ? 3 : age < 2 ? 2 : 1) *
    (seen.has(p.id) ? 0.3 : 1) *
    (spam >= 80 ? 0.01 : spam >= 50 ? 0.1 : spam >= 30 ? 0.5 : 1) *
    (0.7 + ((((p.id * 2654435761) ^ seed) >>> 0) % 1000) / 1666)
  );
};

export const GET = api(
  "Error fetching posts:",
  async (r, _, q) => {
    const int = (k: string, d: string) => parseInt(q.get(k) || d),
      page = int("page", "1") > 0 ? int("page", "1") : 1,
      limit = Math.min(Math.max(int("limit", "20") || 20, 1), 100),
      algorithm = q.get("algorithm") || "unified",
      unified = algorithm === "unified",
      now = Date.now(),
      v = await getViewerId(r),
      ids = (found: { id: number }[]) => found.map((x) => x.id);
    const hidden = new Set(
      rows(
        "SELECT id FROM users WHERE is_private = 1 AND id != ?1 AND id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?1)",
        v ?? -1,
      ).map((x) => x.id),
    );
    let posts = getAllPosts({
      limit: unified ? Math.min(limit * page + 40, 400) : limit,
      offset: unified ? 0 : (page - 1) * limit,
      excludeUserIds: [
        ...getBlockRelatedUserIds(v ?? 0),
        ...(v ? ids(rows("SELECT muted_user_id id FROM user_mutes WHERE user_id = ?", v)) : []),
      ],
      followingUserIds:
        v && q.get("filter") === "following"
          ? [...ids(rows("SELECT following_id id FROM follows WHERE follower_id = ?", v)), v]
          : undefined,
      hideMirror: q.get("hideMirror") === "true",
    }).filter((p) => !hidden.has(p.user_id));
    if (algorithm !== "chronological") {
      const seen = new Set((q.get("seenIds") || "").split(",").map((x) => parseInt(x))),
        seed = ((Math.floor(now / 86400000) * 2654435761) ^ ((v || 0) * 40503)) >>> 0,
        scored = posts
          .map((post) => ({ post, score: score(post, now, seen, seed) }))
          .sort((a, b) => b.score - a.score),
        list = scored.map((s) => s.post);
      let a = seed;
      for (
        let i = Math.min(Math.max(15, Math.floor(list.length * 0.5)), list.length) - 1;
        i > 0;
        i--
      ) {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const j = Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (i + 1));
        const x = list[i],
          y = list[j];
        if (x && y) {
          list[i] = y;
          list[j] = x;
        }
      }
      const start = unified ? (page - 1) * limit : 0;
      posts = list.slice(start, start + limit);
    }
    const shown = posts.map((p) => p.id),
      polls = getPollsByPostIds(shown, v),
      status = v ? statuses(v, shown, now) : undefined;
    return NextResponse.json(
      stripInvisibleQuotedPosts(
        v,
        posts.map((p) => ({ ...p, ...status?.get(p.id), poll: polls.get(p.id) || null })),
      ),
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" } },
    );
  },
  "Failed to fetch posts",
);

const similarity = (a: string, b: string) => {
  const pairs = (s: string) =>
      new Set(Array.from({ length: Math.max(s.length - 1, 0) }, (_, i) => s.slice(i, i + 2))),
    x = pairs(a),
    y = pairs(b),
    both = [...x].filter((g) => y.has(g)).length;
  return x.size && y.size ? both / (x.size + y.size - both) : 0;
};

export const POST = act(
  "Error creating post:",
  (
    u,
    b: In<
      | "content"
      | "imageUrl"
      | "poll"
      | "quotePostId"
      | "scheduledAt"
      | "imageAlt"
      | "silentQuote"
      | "replySetting"
    >,
  ) => {
    const { content: raw, imageUrl, poll: p, quotePostId: quote, scheduledAt } = b,
      given = (x: unknown) => x != null && x !== "";
    console.log("Creating post with imageUrl:", imageUrl);
    if (hit(`post:${u}`, 10))
      return NextResponse.json(
        { error: "投稿が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429, headers: { "X-RateLimit-Remaining": "0" } },
      );
    need(quote == null || isId(quote), "Invalid quotePostId");
    need(quote || (raw && typeof raw === "string"), "Content is required");
    const max = effectivePostLength(u, getMaxPostLength()),
      content = sanitizeContent(raw);
    need(quote || isValidPostContent(content, max), `本文は1〜${max}文字である必要があります`);
    need(content.length <= max, `本文は${max}文字以内で入力してください`);
    const spam = checkSpam(content);
    let spamScore = spam.score;
    if (spamScore >= 90)
      return NextResponse.json(
        { error: "スパムと判定されました。投稿内容を見直してください。", reasons: spam.reasons },
        { status: 400 },
      );
    if (content)
      for (const { content: old } of rows(
        "SELECT content FROM posts WHERE user_id = ? AND datetime(created_at) > datetime('now', '-5 minutes') ORDER BY created_at DESC LIMIT 5",
        u,
      )) {
        if (old === content) {
          spamScore = Math.max(spamScore, 50);
          break;
        }
        if (similarity(old, content) > 0.8) spamScore = Math.max(spamScore, 40);
      }
    let image: string | undefined,
      poll: { options: string[]; duration: number } | undefined,
      at: string | undefined,
      alt: string | undefined;
    if (given(imageUrl)) {
      need(typeof imageUrl === "string", "Invalid image URL");
      const t = imageUrl.trim(),
        urls = t
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        most = mediaLimit(u);
      need(
        urls.length &&
          urls.length <= most &&
          urls.every((x) => /^\/(api\/)?uploads\//.test(x)) &&
          t.length <= 4096 &&
          !/\.\.|\\/.test(t) &&
          !hasControl(t),
        `画像は最大${most}件までです`,
      );
      image = urls.join(",");
    }
    if (p) {
      const { options: choices, duration }: Body<"options" | "duration"> = isRecord(p) ? p : {};
      need(Array.isArray(choices), "投票の選択肢が不正です");
      const options = strings(choices)
          .map((o) => o.trim().slice(0, 25))
          .filter(Boolean),
        most = pollOptionLimit(u);
      need(options.length > 1, "投票の選択肢は2つ以上必要です（空の選択肢は使用できません）");
      need(options.length <= most, `投票の選択肢は${most}つまでです`);
      need(
        new Set(options.map((o) => o.toLowerCase())).size === options.length,
        "投票の選択肢が重複しています",
      );
      poll = {
        options,
        duration: Math.min(
          Math.max(
            typeof duration === "number" && Number.isFinite(duration) ? Math.floor(duration) : 1440,
            5,
          ),
          10080,
        ),
      };
    }
    if (quote) {
      const owner =
        val(
          "SELECT user_id FROM posts WHERE id = ? AND (is_published != 0 OR is_published IS NULL OR user_id = ?)",
          quote,
          u,
        ) ?? fail("引用先の投稿が見つかりません", 404);
      need(canViewUserContent(u, owner), "引用先の投稿を閲覧できないため引用できません", 403);
    }
    if (given(scheduledAt)) {
      const d =
          (typeof scheduledAt === "string" && parseClientDateTime(scheduledAt)) ||
          fail("予約日時が不正です"),
        now = new Date(),
        last = new Date();
      last.setFullYear(last.getFullYear() + 3);
      need(d > now, "予約日時は現在より後である必要があります");
      need(d <= last, "予約は最大3年先までです");
      at = d.toISOString();
    }
    if (given(b.imageAlt)) {
      need(typeof b.imageAlt === "string", "画像の代替テキストが不正です");
      alt = b.imageAlt.trim();
      need(
        alt.length <= 1000 && !hasControl(alt.replace(/[\t\n\r]/g, "")),
        "画像の代替テキストは1000文字以内で入力してください",
      );
    }
    const silent = b.silentQuote === true,
      post = createPost(u, content, image, poll, quote, at, alt, silent, spamScore),
      setting = str(b.replySetting);
    if (/^(following|mentioned)$/.test(setting)) {
      run("UPDATE posts SET reply_setting = ? WHERE id = ?", setting, post.id);
      saveDb();
    }
    invalidateTrendsCache();
    if (!at) {
      const owner = quote && !silent && val("SELECT user_id FROM posts WHERE id = ?", quote);
      if (owner && owner !== u) createNotification(owner, u, "quote", post.id);
      if (spamScore < 30) rewardPost(u, post.id, !!poll);
    }
    return made(post);
  },
  "Failed to create post",
);
