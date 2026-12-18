import { acquireKeyedLock, rewardLockKey } from '@/lib/locks';
import { getDb, saveDb, saveDbSoon } from '../db';
import { parseDbDate } from "@/lib/utils/date";
import { nameColorSql, avatarFrameSql, badgeColorSql, titleSql, postCardSql } from "@/lib/models/shop";

export interface Post {
  id: number;
  user_id: number;
  content: string;
  image_url: string | null;
  image_alt?: string | null;
  quote_post_id: number | null;
  likes_count: number;
  dislikes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  created_at: string;
}

export interface QuotedPost {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  created_at: string;
}

export interface PostWithUser extends Post {
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified?: number;
  name_color?: string | null;
  avatar_frame?: string | null;
  badge_color?: string | null;
  title?: string | null;
  post_card?: string | null;
  boosted_until?: string | null;
  quoted_post?: QuotedPost | null;
  // リポスト情報
  reposted_by_user_id?: number;
  reposted_by_username?: string;
  reposted_by_display_name?: string;
  reposted_at?: string;
}

export interface GetPostsOptions {
  limit?: number;
  offset?: number;
  excludeUserIds?: number[];
  followingUserIds?: number[];
  hideMirror?: boolean;
}

// 予約投稿の公開チェック（5分に1回のみ実行）
let lastScheduledCheck = 0;
const SCHEDULED_CHECK_INTERVAL = 5 * 60 * 1000;

async function applyScheduledPublishSideEffects(postIds: number[]): Promise<void> {
  if (postIds.length === 0) return;
  const db = await getDb();
  const placeholders = postIds.map(() => "?").join(",");

  // 予約投稿の投票は作成時刻ではなく公開時刻から期限を数え直す
  db.run(
    `UPDATE polls
     SET ends_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+' || COALESCE(duration_minutes, 1440) || ' minutes')
     WHERE post_id IN (${placeholders})`,
    postIds
  );

  const published = db.exec(
    `SELECT id, user_id, content, quote_post_id, silent_quote,
            COALESCE(spam_score, 0),
            EXISTS(SELECT 1 FROM polls WHERE polls.post_id = posts.id)
     FROM posts WHERE id IN (${placeholders})`,
    postIds
  );
  if (published.length === 0 || published[0].values.length === 0) {
    await saveDb();
    return;
  }

  const { createNotification } = await import("./notification");
  for (const row of published[0].values) {
    const postId = Number(row[0]);
    const authorId = Number(row[1]);
    const content = typeof row[2] === "string" ? row[2] : "";
    const quotePostId = row[3] === null || row[3] === undefined ? null : Number(row[3]);
    const silentQuote = Number(row[4] ?? 0) === 1;

    const mentionNames = Array.from(
      new Set(
        (content.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase())
      )
    ).slice(0, 10);
    for (const username of mentionNames) {
      const mentioned = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [username]);
      const mentionedId =
        mentioned.length > 0 && mentioned[0].values.length > 0
          ? Number(mentioned[0].values[0][0])
          : null;
      if (!mentionedId || mentionedId === authorId) continue;
      try {
        await createNotification(mentionedId, authorId, "mention", postId);
      } catch (error) {
        console.error("Scheduled mention notification error:", error);
      }
    }

    if (quotePostId && !silentQuote) {
      const quoted = db.exec("SELECT user_id FROM posts WHERE id = ? LIMIT 1", [quotePostId]);
      const quotedUserId =
        quoted.length > 0 && quoted[0].values.length > 0 ? Number(quoted[0].values[0][0]) : null;
      if (quotedUserId && quotedUserId !== authorId) {
        try {
          await createNotification(quotedUserId, authorId, "quote", postId);
        } catch (error) {
          console.error("Scheduled quote notification error:", error);
        }
      }
    }

    // 予約投稿でも通常投稿と同じ報酬を公開時に付与する
    const spamScore = Number(row[5] ?? 0);
    const hasPoll = Number(row[6] ?? 0) === 1;
    const releasePostRewardLock = await acquireKeyedLock(rewardLockKey(authorId));
    try {
    if (spamScore < 30) {
      try {
        const { addCoins, getTodayRewardCount, hasReceivedReward } = await import("./wallet");
        const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

        // 1日最初の投稿ボーナス +10（公開日基準。同日に first_post_bonus が無ければ付与。
        // reward* は報酬ロックを再取得するため、ロック保持中のここでは直接付与する）
        if ((await getTodayRewardCount(authorId, TRANSACTION_TYPES.FIRST_POST_BONUS)) < 1) {
          await addCoins(
            authorId,
            COIN_REWARDS.FIRST_POST_OF_DAY,
            TRANSACTION_TYPES.FIRST_POST_BONUS,
            "1日最初の投稿ボーナス",
            undefined,
            postId,
            { locked: true }
          );
        }

        if (!(await hasReceivedReward(authorId, TRANSACTION_TYPES.POST_REWARD, undefined, postId))) {
          const MAX_DAILY_POST_REWARDS = 5;
          const todayPostRewards = await getTodayRewardCount(authorId, TRANSACTION_TYPES.POST_REWARD);
          if (todayPostRewards < MAX_DAILY_POST_REWARDS) {
            await addCoins(
              authorId,
              COIN_REWARDS.POST_CREATED,
              TRANSACTION_TYPES.POST_REWARD,
              "投稿作成報酬",
              undefined,
              postId,
              { locked: true }
            );
          }
        }

        if (
          hasPoll &&
          !(await hasReceivedReward(authorId, TRANSACTION_TYPES.POLL_CREATED_REWARD, undefined, postId))
        ) {
          const MAX_DAILY_POLL_REWARDS = 3;
          const todayPollRewards = await getTodayRewardCount(authorId, TRANSACTION_TYPES.POLL_CREATED_REWARD);
          if (todayPollRewards < MAX_DAILY_POLL_REWARDS) {
            await addCoins(
              authorId,
              COIN_REWARDS.POLL_CREATED,
              TRANSACTION_TYPES.POLL_CREATED_REWARD,
              "投票作成報酬",
              undefined,
              postId,
              { locked: true }
            );
          }
        }
      } catch (error) {
        console.error("Scheduled post reward error:", error);
      }
    }
    } finally {
      releasePostRewardLock();
    }
  }
  await saveDb();
}

async function publishDueScheduledPostsInternal(db: any): Promise<number[]> {
  // getRowsModified() は saveDb（db.export）で 0 にリセットされるため RETURNING で更新件数を受け取る
  const published = db.exec(`
    UPDATE posts
    SET is_published = 1, created_at = datetime(scheduled_at)
    WHERE is_published = 0
    AND scheduled_at IS NOT NULL
    AND datetime(scheduled_at) <= datetime('now')
    AND NOT EXISTS (
      SELECT 1 FROM users
      WHERE users.id = posts.user_id AND COALESCE(users.is_suspended, 0) = 1
    )
    RETURNING id
  `);
  if (published.length === 0 || published[0].values.length === 0) return [];
  const postIds = published[0].values
    .map((row: unknown[]) => Number(row[0]))
    .filter((id: number) => Number.isFinite(id));
  await applyScheduledPublishSideEffects(postIds);
  const { invalidateTrendsCache } = await import("@/lib/trendsCache"); invalidateTrendsCache();
  return postIds;
}

// 管理APIやバッチから即時に公開するための入口
export async function publishDueScheduledPosts(): Promise<number[]> {
  const db = await getDb();
  return publishDueScheduledPostsInternal(db);
}

async function publishScheduledPosts(db: any) {
  const now = Date.now();
  if (now - lastScheduledCheck < SCHEDULED_CHECK_INTERVAL) return;
  lastScheduledCheck = now;
  await publishDueScheduledPostsInternal(db);
}

export async function getAllPosts(options?: GetPostsOptions): Promise<PostWithUser[]> {
  const db = await getDb();
  const limit = options?.limit || 100;
  const offset = options?.offset || 0;
  
  // 予約投稿の公開チェック（頻度制限付き）
  await publishScheduledPosts(db);
  
  // spam_scoreカラムが存在するか確認
  let hasSpamScore = false;
  try {
    db.exec('SELECT spam_score FROM posts LIMIT 1');
    hasSpamScore = true;
  } catch {
    try {
      db.run('ALTER TABLE posts ADD COLUMN spam_score INTEGER DEFAULT 0');
      hasSpamScore = true;
    } catch { /* ignore */ }
  }

  const spamScoreCol = hasSpamScore ? 'COALESCE(posts.spam_score, 0)' : '0';
  try { db.run('ALTER TABLE posts ADD COLUMN boosted_until DATETIME'); } catch { /* 既存 */ }
  
  // フォロー中フィルターでリポストも含める場合はUNION ALLを使用
  if (options?.followingUserIds?.length) {
    const followingPlaceholders = options.followingUserIds.map(() => '?').join(',');
    const excludePlaceholders = options.excludeUserIds?.length 
      ? options.excludeUserIds.map(() => '?').join(',') 
      : '';
    const mirrorCondition = options.hideMirror ? "AND users.username NOT LIKE 'x_%'" : '';
    const mirrorConditionPost = options.hideMirror ? "AND post_users.username NOT LIKE 'x_%'" : '';
    const excludeCondition = excludePlaceholders ? `AND posts.user_id NOT IN (${excludePlaceholders})` : '';
    // リポスト者自身も除外対象（ブロック/ミュート/鍵アカ非フォロワー等は呼び出し側が excludeUserIds に集約、停止中は下のSQLで除外）
    const excludeRepostCondition = excludePlaceholders ? `AND retweets.user_id NOT IN (${excludePlaceholders})` : '';
    
    const params: (string | number)[] = [];
    
    // 通常投稿のパラメータ
    params.push(...options.followingUserIds);
    if (options.excludeUserIds?.length) params.push(...options.excludeUserIds);
    
    // リポストのパラメータ（投稿者除外＋リポスト者除外の2回分）
    params.push(...options.followingUserIds);
    if (options.excludeUserIds?.length) params.push(...options.excludeUserIds, ...options.excludeUserIds);
    
    // LIMIT, OFFSET
    params.push(limit, offset);
    
    const result = db.exec(`
      SELECT * FROM (
        SELECT 
          posts.id, posts.user_id, posts.content, posts.image_url, posts.image_alt, posts.quote_post_id,
          posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, 
          posts.retweets_count, posts.created_at, ${spamScoreCol} as spam_score,
          users.username, users.display_name, users.avatar_url, users.is_verified,
          ${nameColorSql('users')},
          ${avatarFrameSql('users')},
          ${badgeColorSql('users')},
          ${titleSql('users')},
          ${postCardSql('users')},
          posts.boosted_until,
          NULL as reposted_by_user_id, NULL as reposted_by_username, NULL as reposted_by_display_name,
          posts.created_at as sort_time,
          'post' as item_type
        FROM posts
        JOIN users ON posts.user_id = users.id
        WHERE (posts.is_published = 1 OR posts.is_published IS NULL)
          AND COALESCE(users.is_suspended, 0) = 0
          AND posts.user_id IN (${followingPlaceholders})
          ${excludeCondition}
          ${mirrorCondition}
        
        UNION ALL
        
        SELECT 
          posts.id, posts.user_id, posts.content, posts.image_url, posts.image_alt, posts.quote_post_id,
          posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, 
          posts.retweets_count, posts.created_at, ${spamScoreCol} as spam_score,
          post_users.username, post_users.display_name, post_users.avatar_url, post_users.is_verified,
          ${nameColorSql('post_users')},
          ${avatarFrameSql('post_users')},
          ${badgeColorSql('post_users')},
          ${titleSql('post_users')},
          ${postCardSql('post_users')},
          posts.boosted_until,
          retweets.user_id as reposted_by_user_id, 
          repost_users.username as reposted_by_username, 
          repost_users.display_name as reposted_by_display_name,
          retweets.created_at as sort_time,
          'repost' as item_type
        FROM retweets
        JOIN posts ON retweets.post_id = posts.id
        JOIN users AS post_users ON posts.user_id = post_users.id
        JOIN users AS repost_users ON retweets.user_id = repost_users.id
        WHERE (posts.is_published = 1 OR posts.is_published IS NULL)
          AND COALESCE(post_users.is_suspended, 0) = 0
          AND COALESCE(repost_users.is_suspended, 0) = 0
          AND retweets.user_id IN (${followingPlaceholders})
          ${excludeCondition}
          ${excludeRepostCondition}
          ${mirrorConditionPost}
      ) combined
      ORDER BY sort_time DESC, id DESC
      LIMIT ? OFFSET ?
    `, params);
    
    if (!result.length) return [];
    
    const columns = result[0].columns;
    const allPosts: PostWithUser[] = [];
    const seenPostIds = new Set<number>();
    
    result[0].values.forEach((row: any) => {
      const post: any = {};
      columns.forEach((col: string, idx: number) => {
        post[col] = row[idx];
      });
      
      // リポストの場合は同じ投稿IDでも追加（リポストユーザーが異なる）
      // 通常投稿の場合は重複を避ける
      const isRepost = post.item_type === 'repost';
      if (isRepost) {
        post.reposted_at = post.sort_time;
        allPosts.push(post as PostWithUser);
      } else if (!seenPostIds.has(post.id)) {
        seenPostIds.add(post.id);
        allPosts.push(post as PostWithUser);
      }
    });
    
    // 引用投稿のデータを取得
    const quotePostIds = allPosts
      .filter(p => p.quote_post_id)
      .map(p => p.quote_post_id as number);
    
    if (quotePostIds.length > 0) {
      const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
      allPosts.forEach(post => {
        if (post.quote_post_id) {
          post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
        }
      });
    }
    
    return allPosts;
  }
  
  // フォロー中フィルターでない場合は通常の投稿のみ
  const conditions: string[] = ['(posts.is_published = 1 OR posts.is_published IS NULL)', 'COALESCE(users.is_suspended, 0) = 0'];
  const params: (string | number)[] = [];
  
  if (options?.excludeUserIds?.length) {
    conditions.push(`posts.user_id NOT IN (${options.excludeUserIds.map(() => '?').join(',')})`);
    params.push(...options.excludeUserIds);
  }
  
  if (options?.hideMirror) {
    conditions.push(`users.username NOT LIKE 'x_%'`);
  }
  
  const whereClause = conditions.join(' AND ');
  
  const postsResult = db.exec(`
    SELECT 
      posts.id, posts.user_id, posts.content, posts.image_url, posts.image_alt, posts.quote_post_id,
      posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, 
      posts.retweets_count, posts.created_at, ${spamScoreCol} as spam_score,
      users.username, users.display_name, users.avatar_url, users.is_verified,
      ${nameColorSql('users')},
          ${avatarFrameSql('users')},
          ${badgeColorSql('users')},
          ${titleSql('users')},
          ${postCardSql('users')},
      posts.boosted_until,
      NULL as reposted_by_user_id, NULL as reposted_by_username, NULL as reposted_by_display_name,
      posts.created_at as sort_time
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE ${whereClause}
    ORDER BY CASE WHEN posts.boosted_until IS NOT NULL AND datetime(posts.boosted_until) > datetime('now') THEN 0 ELSE 1 END,
      posts.created_at DESC, posts.id DESC
    LIMIT ? OFFSET ?
  `, [...params, limit, offset]);
  
  if (!postsResult.length) return [];
  
  const columns = postsResult[0].columns;
  const allPosts: PostWithUser[] = postsResult[0].values.map((row: any) => {
    const post: any = {};
    columns.forEach((col: string, idx: number) => {
      post[col] = row[idx];
    });
    return post as PostWithUser;
  });

  // 引用投稿のデータを取得
  const quotePostIds = allPosts
    .filter(p => p.quote_post_id)
    .map(p => p.quote_post_id as number);
  
  if (quotePostIds.length > 0) {
    const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
    allPosts.forEach(post => {
      if (post.quote_post_id) {
        post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
      }
    });
  }

  return allPosts;
}

export async function getQuotedPostsByIds(ids: number[]): Promise<Map<number, QuotedPost>> {
  if (ids.length === 0) return new Map();
  
  const db = await getDb();
  const placeholders = ids.map(() => '?').join(',');
  const result = db.exec(`
    SELECT 
      posts.id,
      posts.content,
      posts.created_at,
      users.username,
      users.display_name,
      users.avatar_url
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE posts.id IN (${placeholders})
  `, ids);
  
  const map = new Map<number, QuotedPost>();
  if (result.length === 0) return map;
  
  const columns = result[0].columns;
  result[0].values.forEach((row: any) => {
    const post: any = {};
    columns.forEach((col: string, idx: number) => {
      post[col] = row[idx];
    });
    map.set(post.id, post as QuotedPost);
  });
  
  return map;
}

export async function getPostById(id: number): Promise<PostWithUser | undefined> {
  const db = await getDb();
  const result = db.exec(`
    SELECT 
      posts.*,
      users.username,
      users.display_name,
      users.avatar_url,
      users.is_verified
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE posts.id = ?
  `, [id]);
  
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  
  const columns = result[0].columns;
  const row = result[0].values[0];
  const post: any = {};
  columns.forEach((col: string, idx: number) => {
    post[col] = row[idx];
  });
  
  // 引用投稿のデータを取得
  if (post.quote_post_id) {
    const quotedPostsMap = await getQuotedPostsByIds([post.quote_post_id]);
    post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
  }
  
  return post as PostWithUser;
}

interface PollData {
  options: string[];
  duration: number;
}

// 投稿作成のロック（並行処理での重複防止）
// このロックはミラー投稿と通常投稿の両方で共有される
// 共有ロックモジュールからインポート
import { acquirePostCreationLock } from '../locks';

// 外部からも使用可能なようにre-export
export { acquirePostCreationLock };

export async function createPost(
  userId: number,
  content: string,
  imageUrl?: string,
  pollData?: PollData,
  quotePostId?: number,
  scheduledAt?: string,
  imageAlt?: string,
  silentQuote?: boolean,
  spamScore?: number
): Promise<PostWithUser> {
  // 共有ロックを取得（ミラー投稿と競合しないように）
  const releaseLock = await acquirePostCreationLock();
  
  try {
    return await doCreatePost(userId, content, imageUrl, pollData, quotePostId, scheduledAt, imageAlt, silentQuote, spamScore);
  } finally {
    // ロックを解放
    releaseLock();
  }
}

async function doCreatePost(
  userId: number,
  content: string,
  imageUrl?: string,
  pollData?: PollData,
  quotePostId?: number,
  scheduledAt?: string,
  imageAlt?: string,
  silentQuote?: boolean,
  spamScore?: number
): Promise<PostWithUser> {
  const db = await getDb();
  
  // ユーザーが存在するか確認
  const userCheck = db.exec('SELECT id FROM users WHERE id = ?', [userId]);
  
  if (userCheck.length === 0 || userCheck[0].values.length === 0) {
    throw new Error(`User with id ${userId} not found`);
  }
  
  // 引用元の投稿が存在するか確認
  if (quotePostId) {
    const quoteCheck = db.exec('SELECT id FROM posts WHERE id = ?', [quotePostId]);
    if (quoteCheck.length === 0 || quoteCheck[0].values.length === 0) {
      throw new Error(`Quote post with id ${quotePostId} not found`);
    }
  }
  
  // 予約投稿かどうか
  const isPublished = scheduledAt ? 0 : 1;

  // 予約投稿の上限（通常10件、ショップの予約枠拡張／プレミアムで50件）
  if (scheduledAt) {
    const { scheduledLimit } = await import("./shop");
    const limit = scheduledLimit(db, userId);
    const countResult = db.exec(
      "SELECT COUNT(*) FROM posts WHERE user_id = ? AND is_published = 0 AND scheduled_at IS NOT NULL",
      [userId]
    );
    const count = countResult.length ? Number(countResult[0].values[0][0]) : 0;
    if (count >= limit) {
      throw new Error(`予約投稿は${limit}件までです。ショップの「予約投稿枠拡張」で50件まで増やせます`);
    }
  }
  
  // spam_scoreカラムが存在するか確認し、なければ追加
  try {
    db.exec('SELECT spam_score FROM posts LIMIT 1');
  } catch {
    db.run('ALTER TABLE posts ADD COLUMN spam_score INTEGER DEFAULT 0');
  }
  
  // トランザクションを使用して、INSERTとID取得をアトミックに行う
  // RETURNING句を使用して、INSERTと同時にIDを取得（last_insert_rowid()の競合を回避）
  db.run('BEGIN EXCLUSIVE');
  
  let postId: number;
  
  try {
    // 投稿を作成（RETURNING句でIDを直接取得）
    const insertResult = db.exec(
      'INSERT INTO posts (user_id, content, image_url, image_alt, quote_post_id, scheduled_at, is_published, silent_quote, spam_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      [userId, content, imageUrl || null, imageAlt || null, quotePostId || null, scheduledAt || null, isPublished, silentQuote ? 1 : 0, spamScore || 0]
    );
    
    // RETURNING句から直接IDを取得（他のINSERTの影響を受けない）
    postId = insertResult[0]?.values[0]?.[0] as number;
    
    if (!postId) {
      throw new Error('Failed to get post ID from INSERT');
    }
    
    // 投票データがある場合は投票を作成
    if (pollData && pollData.options.length >= 2) {
      const endsAt = new Date();
      endsAt.setMinutes(endsAt.getMinutes() + pollData.duration);
      
      // RETURNING句でIDを直接取得
      const pollIdResult = db.exec(
        'INSERT INTO polls (post_id, duration_minutes, ends_at) VALUES (?, ?, ?) RETURNING id',
        [postId, pollData.duration, endsAt.toISOString()]
      );
      const pollId = pollIdResult[0]?.values[0]?.[0] as number;
      
      // 投票選択肢を作成
      for (const option of pollData.options) {
        db.run(
          'INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)',
          [pollId, option]
        );
      }
    }
    
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
  
  await saveDb();
  
  const post = await getPostById(postId);

  if (!post) {
    throw new Error(`Failed to retrieve created post with id ${postId}`);
  }

  // メンション通知（@username を解決して通知する。予約投稿は公開時ではなく作成時に通知しない）
  if (isPublished === 1) {
    try {
      const mentionNames = Array.from(
        new Set((content.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()))
      )
        .filter((name) => name.length > 0)
        .slice(0, 10);

      if (mentionNames.length > 0) {
        const { createNotification } = await import("./notification");
        for (const name of mentionNames) {
          const userRow = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
          const mentionedId = userRow[0]?.values[0]?.[0] as number | undefined;
          if (mentionedId && mentionedId !== userId) {
            await createNotification(mentionedId, userId, "mention", postId);
          }
        }
      }
    } catch (mentionError) {
      console.error("Mention notification error:", mentionError);
    }
  }

  return JSON.parse(JSON.stringify(post));
}




export async function incrementViewsBatch(postIds: number[], viewerId: number | null = null): Promise<number> {
  if (postIds.length === 0) return 0;
  const db = await getDb();
  const placeholders = postIds.map(() => '?').join(',');
  const viewer = viewerId ?? -1;
  const params: number[] = [...postIds, viewer, viewer, viewer];
  let blockFilter = '';
  if (viewerId !== null) {
    blockFilter = ` AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ? AND b.blocked_user_id = p.user_id) OR (b.user_id = p.user_id AND b.blocked_user_id = ?))`;
    params.push(viewerId, viewerId);
  }
  params.push(viewer, viewer);
  db.run(
    `UPDATE posts SET views_count = views_count + 1 WHERE id IN (
       SELECT p.id FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.id IN (${placeholders})
         AND (p.is_published IS NULL OR p.is_published = 1 OR p.user_id = ?)
         AND (COALESCE(u.is_private, 0) = 0 OR p.user_id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id))${blockFilter} AND (? = -1 OR p.user_id <> ?)
     )`,
    params
  );
  const counted = db.getRowsModified();
  // 閲覧数は非クリティカルなので、最大5秒に1回の保存へまとめる。
  // 未認証の posts/views から高頻度に呼ばれるため、毎回の全DB書き込みを避ける。
  void saveDbSoon();
  return counted;
}


// ユーザー別の投稿を取得（リポストも含む）
export async function getPostsByUserId(userId: number, limit = 500, offset = 0): Promise<PostWithUser[]> {
  const db = await getDb();
  // 取得件数の上限（無制限だと sql.js の単一スレッドを長時間占有する）
  const fetchCap = Math.min(Math.max(limit, 1) + Math.max(offset, 0), 2000);
  
  // ユーザーの投稿を取得
  const postsResult = db.exec(`
    SELECT 
      posts.*,
      users.username,
      users.display_name,
      users.avatar_url,
      users.is_verified,
      NULL as reposted_by_user_id,
      NULL as reposted_by_username,
      NULL as reposted_by_display_name,
      posts.created_at as sort_time
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE posts.user_id = ? AND (posts.is_published = 1 OR posts.is_published IS NULL)
    ORDER BY posts.created_at DESC
    LIMIT ?
  `, [userId, fetchCap]);
  
  // ユーザーのリポストを取得
  const repostsResult = db.exec(`
    SELECT 
      posts.*,
      post_users.username,
      post_users.display_name,
      post_users.avatar_url,
      post_users.is_verified,
      retweets.user_id as reposted_by_user_id,
      repost_users.username as reposted_by_username,
      repost_users.display_name as reposted_by_display_name,
      retweets.created_at as sort_time
    FROM retweets
    JOIN posts ON retweets.post_id = posts.id
    JOIN users AS post_users ON posts.user_id = post_users.id
    JOIN users AS repost_users ON retweets.user_id = repost_users.id
    WHERE retweets.user_id = ? AND (posts.is_published = 1 OR posts.is_published IS NULL)
    ORDER BY retweets.created_at DESC
    LIMIT ?
  `, [userId, fetchCap]);
  
  const allPosts: PostWithUser[] = [];
  
  // 通常の投稿を追加
  if (postsResult.length > 0) {
    const columns = postsResult[0].columns;
    postsResult[0].values.forEach((row: any) => {
      const post: any = {};
      columns.forEach((col: string, idx: number) => {
        post[col] = row[idx];
      });
      allPosts.push(post as PostWithUser);
    });
  }
  
  // リポストを追加
  if (repostsResult.length > 0) {
    const columns = repostsResult[0].columns;
    repostsResult[0].values.forEach((row: any) => {
      const post: any = {};
      columns.forEach((col: string, idx: number) => {
        post[col] = row[idx];
      });
      post.reposted_at = post.sort_time;
      allPosts.push(post as PostWithUser);
    });
  }
  
  // sort_timeでソート（新しい順）
  allPosts.sort((a: any, b: any) => {
    // created_at は UTC naive、sort_time（リポスト）は ISO 形式が混ざるため両対応の parseDbDate を使う
    const timeA = parseDbDate(a.sort_time || a.created_at).getTime();
    const timeB = parseDbDate(b.sort_time || b.created_at).getTime();
    return timeB - timeA;
  });

  // limit/offset で切り出す（無制限レスポンスを防ぐ）
  const pagedPosts = allPosts.slice(Math.max(offset, 0), Math.max(offset, 0) + Math.max(limit, 1));

  // 引用投稿のデータを取得
  const quotePostIds = pagedPosts
    .filter(p => p.quote_post_id)
    .map(p => p.quote_post_id as number);
  
  if (quotePostIds.length > 0) {
    const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
    pagedPosts.forEach(post => {
      if (post.quote_post_id) {
        post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
      }
    });
  }

  return pagedPosts;
}
