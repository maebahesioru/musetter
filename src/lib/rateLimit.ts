import { getDb, saveDbSoon } from "@/lib/db";
/**
 * レート制限モジュール
 * 
 * 本番環境ではRedisを使用し、開発環境ではインメモリにフォールバック
 * 
 * 環境変数:
 * - REDIS_URL: Redis接続URL（本番環境で必須）
 * - RATE_LIMIT_ENABLED: "false"で無効化（テスト用）
 * 
 * Redis実装例:
 * - @upstash/ratelimit
 * - rate-limiter-flexible with Redis store
 */

interface RateLimitEntry {
  count: number;
  resetTime: number;
  blockedUntil?: number; // ブロック期間（連続違反時）
}

// インメモリストア（開発環境用フォールバック）
const rateLimitStore = new Map<string, RateLimitEntry>();
const violationCount = new Map<string, number>(); // 連続違反回数

interface RateLimitConfig {
  windowMs: number; // 時間枠（ミリ秒）
  maxRequests: number; // 最大リクエスト数
  /** 全体枠など、違反ブロックを適用しない（窓の自然回復だけで戻す） */
  noBlock?: boolean;
  /** false でDB永続化しない（認証失敗の洪水で全DB書き出しを起こさない） */
  persist?: boolean;
}

const defaultConfig: RateLimitConfig = {
  windowMs: 60 * 1000, // 1分
  maxRequests: 60, // 1分あたり60リクエスト
};

// 本番環境での警告（起動時に1回だけ）
let warnedAboutRedis = false;
function warnIfNoRedis() {
  if (!warnedAboutRedis && process.env.NODE_ENV === "production" && !process.env.REDIS_URL) {
    console.warn(
      "⚠️ SECURITY WARNING: Using in-memory rate limiting in production. " +
      "This is NOT secure. Please configure REDIS_URL for rate limiting. " +
      "In-memory rate limiting can be bypassed by server restarts or in distributed environments."
    );
    warnedAboutRedis = true;
  }
}

// Redis接続（本番環境用）
// TODO: 本番環境では以下のようにRedisを使用することを強く推奨
// import { Ratelimit } from "@upstash/ratelimit";
// import { Redis } from "@upstash/redis";
// const redis = process.env.REDIS_URL ? new Redis({ url: process.env.REDIS_URL }) : null;

/**
 * レート制限をチェック
 * 
 * @param identifier - 識別子（例: `signin:${ipAddress}`, `post:${userId}`）
 * @param config - レート制限設定
 * @returns レート制限の結果
 */
type SqlJsDb = { run: (sql: string, params?: unknown[]) => unknown; exec: (sql: string) => unknown };
let rateLimitTablePromise: Promise<SqlJsDb> | null = null;
let rlWriteChain: Promise<void> = Promise.resolve();
function getRateLimitDbAsync(): Promise<SqlJsDb> {
  if (!rateLimitTablePromise) {
    rateLimitTablePromise = (async (): Promise<SqlJsDb> => {
      const db = (await getDb()) as unknown as SqlJsDb;
      db.run("CREATE TABLE IF NOT EXISTS rate_limits (identifier TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_time INTEGER NOT NULL, blocked_until INTEGER, violations INTEGER NOT NULL DEFAULT 0)");
      return db;
    })();
    rateLimitTablePromise.catch(() => { rateLimitTablePromise = null; });
  }
  return rateLimitTablePromise;
}
function persistRateLimit(key: string, entry: RateLimitEntry, persist = true): void {
  if (!persist) return;
  const count = entry.count;
  const resetTime = entry.resetTime;
  const blockedUntil = entry.blockedUntil ?? null;
  const violations = violationCount.get(key) || 0;
  rlWriteChain = rlWriteChain.then(async () => {
    try {
      const db = await getRateLimitDbAsync();
      db.run("INSERT OR REPLACE INTO rate_limits (identifier, count, reset_time, blocked_until, violations) VALUES (?, ?, ?, ?, ?)", [key, count, resetTime, blockedUntil, violations]);
      void saveDbSoon();
    } catch {}
  });
}
function deletePersistedRateLimit(key: string): void {
  rlWriteChain = rlWriteChain.then(async () => {
    try {
      const db = await getRateLimitDbAsync();
      db.run("DELETE FROM rate_limits WHERE identifier = ?", [key]);
      void saveDbSoon();
    } catch {}
  });
}
void (async () => {
  try {
    const db = await getRateLimitDbAsync();
    const res = db.exec("SELECT identifier, count, reset_time, blocked_until, violations FROM rate_limits") as Array<{ values: unknown[][] }>;
    const rows = (res && res[0] && res[0].values) || [];
    const now = Date.now();
    for (const row of rows) {
      const key = String(row[0]);
      const entry: RateLimitEntry = { count: Number(row[1]) || 0, resetTime: Number(row[2]) || 0 };
      if (row[3] != null) entry.blockedUntil = Number(row[3]);
      const blockedFuture = entry.blockedUntil != null && now < entry.blockedUntil;
      if (now > entry.resetTime && !blockedFuture) { deletePersistedRateLimit(key); continue; }
      if (!rateLimitStore.has(key)) rateLimitStore.set(key, entry);
      const violations = Number(row[4]) || 0;
      if (violations > 0 && !violationCount.has(key)) violationCount.set(key, violations);
    }
  } catch {}
})();
export function checkRateLimit(
  identifier: string,
  config: Partial<RateLimitConfig> = {}
): { allowed: boolean; remaining: number; resetTime: number; retryAfter?: number } {
  // レート制限が無効化されている場合（テスト用）
  if (process.env.RATE_LIMIT_ENABLED === "false") {
    return { allowed: true, remaining: 999, resetTime: Date.now() + 60000 };
  }

  warnIfNoRedis();

  const { windowMs, maxRequests, noBlock, persist } = { ...defaultConfig, ...config };
  const now = Date.now();
  const key = identifier;

  // TODO: 本番環境ではRedisを使用
  // if (redis) {
  //   return checkRateLimitWithRedis(key, windowMs, maxRequests);
  // }

  let entry = rateLimitStore.get(key);

  // ブロック中かチェック
  if (entry?.blockedUntil && now < entry.blockedUntil) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: entry.blockedUntil,
      retryAfter: Math.ceil((entry.blockedUntil - now) / 1000),
    };
  }

  // エントリがない、または時間枠が過ぎた場合はリセット
  if (!entry || now > entry.resetTime) {
    // 時間枠が過ぎたら違反カウントをリセット
    if (entry && now > entry.resetTime) {
      violationCount.delete(key);
    }
    entry = {
      count: 0,
      resetTime: now + windowMs,
    };
  }

  entry.count++;
  rateLimitStore.set(key, entry);
  persistRateLimit(key, entry, persist);

  const allowed = entry.count <= maxRequests;
  const remaining = Math.max(0, maxRequests - entry.count);

  // レート制限を超えた場合、連続違反をカウント（全体枠はブロックしない）
  if (!allowed && !noBlock) {
    const violations = (violationCount.get(key) || 0) + 1;
    violationCount.set(key, violations);

    // 連続3回以上の違反で一時ブロック（違反回数に応じて増加）
    if (violations >= 3) {
      const blockDuration = Math.min(violations * 60 * 1000, 30 * 60 * 1000); // 最大30分
      entry.blockedUntil = now + blockDuration;
      rateLimitStore.set(key, entry);
      persistRateLimit(key, entry, persist);
    }
  }

  return {
    allowed,
    remaining,
    resetTime: entry.resetTime,
  };
}

/** 加算せずに「次に数えたら上限内か」だけ判定する（失敗時だけ数える制限用） */
export function peekRateLimit(
  identifier: string,
  config: Partial<RateLimitConfig> = {}
): { allowed: boolean; remaining: number; resetTime: number; retryAfter?: number } {
  if (process.env.RATE_LIMIT_ENABLED === "false") {
    return { allowed: true, remaining: 999, resetTime: Date.now() + 60000 };
  }
  const { windowMs, maxRequests } = { ...defaultConfig, ...config };
  const now = Date.now();
  const entry = rateLimitStore.get(identifier);
  if (entry?.blockedUntil && now < entry.blockedUntil) {
    return { allowed: false, remaining: 0, resetTime: entry.blockedUntil, retryAfter: Math.ceil((entry.blockedUntil - now) / 1000) };
  }
  if (!entry || now > entry.resetTime) {
    return { allowed: true, remaining: maxRequests, resetTime: now + windowMs };
  }
  const allowed = entry.count < maxRequests;
  return {
    allowed,
    remaining: Math.max(0, maxRequests - entry.count),
    resetTime: entry.resetTime,
    ...(allowed ? {} : { retryAfter: Math.max(1, Math.ceil((entry.resetTime - now) / 1000)) }),
  };
}

// 認証成功時などに、その識別子の試行カウントをリセットする
export function resetRateLimit(identifier: string): void {
  rateLimitStore.delete(identifier);
  violationCount.delete(identifier);
  deletePersistedRateLimit(identifier);
}

// 定期的に古いエントリをクリーンアップ（メモリリーク防止）
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    // ブロック期間も過ぎていれば削除
    const expireTime = entry.blockedUntil 
      ? Math.max(entry.resetTime, entry.blockedUntil)
      : entry.resetTime;
    if (now > expireTime) {
      rateLimitStore.delete(key);
      violationCount.delete(key);
    }
  }
  try {
    const nowAtCleanup = now;
    rlWriteChain = rlWriteChain.then(async () => {
      try {
        const db = await getRateLimitDbAsync();
        db.run("DELETE FROM rate_limits WHERE reset_time < ? AND (blocked_until IS NULL OR blocked_until < ?)", [nowAtCleanup, nowAtCleanup]);
        for (const [k, e] of rateLimitStore) {
          db.run("INSERT OR REPLACE INTO rate_limits (identifier, count, reset_time, blocked_until, violations) VALUES (?, ?, ?, ?, ?)", [k, e.count, e.resetTime, e.blockedUntil ?? null, violationCount.get(k) || 0]);
        }
        void saveDbSoon();
      } catch {}
    });
  } catch {}
}, 60 * 1000); // 1分ごとにクリーンアップ
if (typeof cleanupInterval.unref === 'function') cleanupInterval.unref();

// プロセス終了時にクリーンアップ
if (typeof process !== "undefined") {
  process.on("beforeExit", () => {
    clearInterval(cleanupInterval);
  });
}

// レート制限設定のプリセット
export const rateLimitPresets = {
  // 認証関連（開発環境では緩め、本番では厳しく）
  auth: { windowMs: 5 * 60 * 1000, maxRequests: 20 }, // 5分で20回
  // 投稿作成
  post: { windowMs: 60 * 1000, maxRequests: 10 }, // 1分で10回
  // いいね・リツイート
  engagement: { windowMs: 60 * 1000, maxRequests: 30 }, // 1分で30回
  // 検索
  search: { windowMs: 60 * 1000, maxRequests: 30 }, // 1分で30回
  // API全般
  api: { windowMs: 60 * 1000, maxRequests: 100 }, // 1分で100回
};
