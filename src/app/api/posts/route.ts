import { acquireKeyedLock, rewardLockKey } from '@/lib/locks';
import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getAllPosts, createPost, PostWithUser } from '@/lib/models/post';
import { getDb } from '@/lib/db';
import { sanitizeContent, isValidPostContent } from '@/lib/sanitize';
import { getMaxPostLength } from '@/lib/settings';
import { getPollsByPostIds } from '@/lib/models/poll';
import { stripInvisibleQuotedPosts, getViewerId } from '@/lib/privacy';
import { checkRateLimit, rateLimitPresets } from '@/lib/rateLimit';
import { parseDbDate, parseClientDateTime } from "@/lib/utils/date";

// ユーザー状態キャッシュ（いいね/ブックマーク等）- 2秒間有効
const userStatusCache = new Map<string, { data: any; timestamp: number }>();
const USER_STATUS_CACHE_TTL = 2 * 1000;

// 決定的PRNG（シードが同じなら同じ並び）。ページングを跨いでも順序が変わらないようにする
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 文字列の類似度を計算（Jaccard係数ベース）
function calculateSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  if (str1 === str2) return 1;
  
  // 2-gramに分割
  const ngrams1 = new Set<string>();
  const ngrams2 = new Set<string>();
  
  for (let i = 0; i < str1.length - 1; i++) {
    ngrams1.add(str1.slice(i, i + 2));
  }
  for (let i = 0; i < str2.length - 1; i++) {
    ngrams2.add(str2.slice(i, i + 2));
  }
  
  if (ngrams1.size === 0 || ngrams2.size === 0) return 0;
  
  // 共通要素を計算
  let intersection = 0;
  ngrams1.forEach(ng => {
    if (ngrams2.has(ng)) intersection++;
  });
  
  // Jaccard係数
  const union = ngrams1.size + ngrams2.size - intersection;
  return union > 0 ? intersection / union : 0;
}

// 超軽量スコア計算（インライン）- ランダム性を追加してリロード時に異なる順序を実現
function quickScore(post: PostWithUser & { spam_score?: number }, now: number, seenIds: Set<number>, randomSeed: number): number {
  const ageHours = Math.max((now - parseDbDate(post.created_at).getTime()) / 3600000, 0.1);
  const engagement = (post.likes_count || 0) + (post.comments_count || 0) * 2 + (post.retweets_count || 0);
  const timeDecay = 1 / (1 + ageHours / 12); // 12時間で半減
  const isMirror = post.username?.startsWith('x_');
  const mirrorPenalty = isMirror ? 0.02 : (ageHours < 1 ? 3 : ageHours < 2 ? 2 : 1);
  const seenPenalty = seenIds.has(post.id) ? 0.3 : 1;
  // スパムペナルティ
  const spamScore = post.spam_score || 0;
  const spamPenalty = spamScore >= 80 ? 0.01 : spamScore >= 50 ? 0.1 : spamScore >= 30 ? 0.5 : 1;
  // 投稿IDとシードを組み合わせた決定的だが変化するランダム係数（0.7〜1.3の範囲）
  const hash = ((post.id * 2654435761) ^ randomSeed) >>> 0;
  const randomFactor = 0.7 + (hash % 1000) / 1666;
  return (engagement + 1) * timeDecay * mirrorPenalty * seenPenalty * spamPenalty * randomFactor;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const filter = searchParams.get('filter');
    const algorithm = searchParams.get('algorithm') || 'unified';
    // 不正な page（'abc' や 0 以下）は 1 に丸める。NaN のまま unified の fetchLimit に
    // 入ると LIMIT が NaN になり、常に空配列が返る。
    const parsedPage = parseInt(searchParams.get('page') || '1', 10);
    const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20') || 20, 1), 100);
    // 引用元の可視性判定に使う閲覧者IDは、クエリの userId ではなく
    // トークンから解決する（?userId=<他人> を付けるだけで予約投稿が読めてしまうため）
    const viewerId = await getViewerId(request);
    const hideMirror = searchParams.get('hideMirror') === 'true';
    
    const now = Date.now();
    
    const db = await getDb();
    
    // ミュート/ブロック/フォロー情報を1クエリで取得
    let excludeUserIds: number[] = [];
    let followingUserIds: number[] | undefined;
    
    // ミュート/ブロック/フォローは「閲覧者」の関係を使う。
    // クエリの userId を信じると ?userId=<他人> で他人のフォロー一覧が推定できてしまう。
    if (viewerId) {
      // 1クエリで全ての関係を取得
      const relationsResult = db.exec(`
        SELECT 'muted' as type, muted_user_id as user_id FROM user_mutes WHERE user_id = ?
        UNION ALL
        SELECT 'blocked' as type, blocked_user_id FROM user_blocks WHERE user_id = ?
        UNION ALL
        SELECT 'blocked_by' as type, user_id FROM user_blocks WHERE blocked_user_id = ?
        ${filter === 'following' ? `UNION ALL SELECT 'following' as type, following_id FROM follows WHERE follower_id = ?` : ''}
      `, filter === 'following' ? [viewerId, viewerId, viewerId, viewerId] : [viewerId, viewerId, viewerId]);
      
      if (relationsResult.length > 0) {
        const followingIds: number[] = [];
        relationsResult[0].values.forEach((row: any) => {
          const [type, userId] = row;
          if (type === 'following') {
            followingIds.push(userId);
          } else {
            excludeUserIds.push(userId);
          }
        });
        
        if (filter === 'following') {
          followingUserIds = [...followingIds, viewerId];
        }
      } else if (filter === 'following') {
        followingUserIds = [viewerId];
      }
    }
    
    // ページネーション用のoffset計算
    // unified（おすすめ）はスコア順に並べ替えてから切り出すため、
    // offset を DB に渡すとページ間で重複・欠落が起きる。
    // 常に先頭から page*limit 件を取得し、並べ替え後に該当ページを切り出す。
    const offset = algorithm === 'unified' ? 0 : (page - 1) * limit;

    // おすすめタブは多様性のため多めに取得する
    const fetchLimit = algorithm === 'unified'
      ? Math.min(limit * page + 40, 400)
      : limit;
    
    // SQLレベルでフィルタリングして投稿を取得
    let posts = await getAllPosts({
      limit: fetchLimit,
      offset,
      excludeUserIds: excludeUserIds.length > 0 ? excludeUserIds : undefined,
      followingUserIds,
      hideMirror,
    });

    // 非公開アカウントの投稿は、本人とフォロワー以外のタイムラインから除外する
    {
      const privResult = db.exec("SELECT id FROM users WHERE is_private = 1 AND id != COALESCE(?, -1)", [viewerId]);
      if (privResult.length > 0 && privResult[0].values.length > 0) {
        const privateIds = new Set<number>(privResult[0].values.map((v: any) => Number(v[0])));
        const followedIds = new Set<number>();
        if (viewerId) {
          const folResult = db.exec("SELECT following_id FROM follows WHERE follower_id = ?", [viewerId]);
          if (folResult.length > 0) folResult[0].values.forEach((v: any) => followedIds.add(Number(v[0])));
        }
        posts = posts.filter((p) => !privateIds.has(Number(p.user_id)) || followedIds.has(Number(p.user_id)));
      }
    }
    
    // 閲覧済み投稿ID
    const seenIdsParam = searchParams.get('seenIds');
    const seenPostIds = seenIdsParam 
      ? new Set(seenIdsParam.split(',').map(id => parseInt(id)).filter(id => !isNaN(id)))
      : new Set<number>();
    
    // ソート
    let sortedPosts: PostWithUser[];
    
    if (algorithm === 'chronological') {
      sortedPosts = posts;
    } else {
      // 軽量スコア計算でソート
      // シードは「ユーザー × 日付」で固定する（リクエストごとに変わると
      // ページ2以降で同じ投稿が再登場し、無限スクロールが壊れる）
      const daySeed = Math.floor(now / 86400000);
      const randomSeed = ((daySeed * 2654435761) ^ ((viewerId || 0) * 40503)) >>> 0;
      const rng = mulberry32(randomSeed);
      const scored = posts.map(p => ({ post: p, score: quickScore(p, now, seenPostIds, randomSeed) }));
      scored.sort((a, b) => b.score - a.score);
      
      // 上位投稿をより広範囲にシャッフルして多様性を確保
      // スコアが近い投稿群をグループ化してシャッフル
      const shuffleRange = Math.min(Math.max(15, Math.floor(scored.length * 0.5)), scored.length);
      const toShuffle = scored.slice(0, shuffleRange);
      for (let i = toShuffle.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [toShuffle[i], toShuffle[j]] = [toShuffle[j], toShuffle[i]];
      }
      const shuffledScored = [...toShuffle, ...scored.slice(shuffleRange)];
      
      // 必要なページ分だけ切り出す（多めに取得した場合はトリム）
      // unified だけが「先頭から多めに取って切り出す」方式。それ以外のアルゴリズムは
      // DB 側で既に offset/limit を適用済みなので、ここで再度 page 分を切り出すと
      // page=2 以降が必ず空になる（二重ページネーションのバグ）。
      const pageStart = algorithm === 'unified' ? (page - 1) * limit : 0;
      sortedPosts = shuffledScored.slice(pageStart, pageStart + limit).map(s => s.post);
    }
    
    const postIds = sortedPosts.map(p => p.id);
    
    // 投票データを取得
    // 投票の「自分がどの選択肢を選んだか」はトークンから解決した閲覧者分だけ返す
    const pollsMap = await getPollsByPostIds(postIds, viewerId ?? undefined);
    
    // ユーザーIDがある場合、いいね・ブックマーク状態を取得（キャッシュ付き）
    if (viewerId && viewerId > 0) {
      let likedPostIds = new Set<number>();
      let bookmarkedPostIds = new Set<number>();
      let retweetedPostIds = new Set<number>();
      let dislikedPostIds = new Set<number>();
      
      // 投稿がある場合のみ状態を取得
      if (postIds.length > 0) {
        const postIdsStr = postIds.join(',');
        // キーを途中で切ると別の投稿集合と衝突し、他人のページの
        // いいね/ブックマーク状態を表示してしまうため、全体をハッシュ化する
        let idsHash = 0;
        for (let i = 0; i < postIdsStr.length; i++) {
          idsHash = (idsHash * 31 + postIdsStr.charCodeAt(i)) | 0;
        }
        const statusCacheKey = `${viewerId}-${postIds.length}-${idsHash >>> 0}`;
        const cachedStatus = userStatusCache.get(statusCacheKey);
        
        if (userStatusCache.size > 500) userStatusCache.clear();
        if (cachedStatus && now - cachedStatus.timestamp < USER_STATUS_CACHE_TTL) {
          // キャッシュから取得
          likedPostIds = cachedStatus.data.liked;
          bookmarkedPostIds = cachedStatus.data.bookmarked;
          retweetedPostIds = cachedStatus.data.retweeted;
          dislikedPostIds = cachedStatus.data.disliked;
        } else {
          // 1クエリで全ての状態を取得
          const statusResult = db.exec(`
            SELECT 
              'like' as type, post_id FROM likes WHERE user_id = ? AND post_id IN (${postIdsStr})
            UNION ALL
            SELECT 'bookmark' as type, post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${postIdsStr})
            UNION ALL
            SELECT 'retweet' as type, post_id FROM retweets WHERE user_id = ? AND post_id IN (${postIdsStr})
            UNION ALL
            SELECT 'dislike' as type, post_id FROM dislikes WHERE user_id = ? AND post_id IN (${postIdsStr})
          `, [viewerId, viewerId, viewerId, viewerId]);
          
          if (statusResult.length > 0) {
            statusResult[0].values.forEach((row: any) => {
              const [type, postId] = row;
              if (type === 'like') likedPostIds.add(postId);
              else if (type === 'bookmark') bookmarkedPostIds.add(postId);
              else if (type === 'retweet') retweetedPostIds.add(postId);
              else if (type === 'dislike') dislikedPostIds.add(postId);
            });
          }
          
          // キャッシュに保存
          userStatusCache.set(statusCacheKey, {
            data: { liked: likedPostIds, bookmarked: bookmarkedPostIds, retweeted: retweetedPostIds, disliked: dislikedPostIds },
            timestamp: now,
          });
          
          // 古いキャッシュを削除（100件以上になったら）
          if (userStatusCache.size > 100) {
            const oldestKey = userStatusCache.keys().next().value;
            if (oldestKey) userStatusCache.delete(oldestKey);
          }
        }
      }
      
      const postsWithStatus = await stripInvisibleQuotedPosts(viewerId, sortedPosts.map(post => ({
        ...post,
        isLiked: likedPostIds.has(post.id),
        isDisliked: dislikedPostIds.has(post.id),
        isBookmarked: bookmarkedPostIds.has(post.id),
        isRetweeted: retweetedPostIds.has(post.id),
        poll: pollsMap.get(post.id) || null,
      })));

      await stripInvisibleQuotedPosts(viewerId, postsWithStatus);
      
      return NextResponse.json(postsWithStatus, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Pragma': 'no-cache',
        },
      });
    }
    
    // ユーザーIDがない場合も投票データを含める
    const postsWithPolls = sortedPosts.map(post => ({
      ...post,
      poll: pollsMap.get(post.id) || null,
    }));
    await stripInvisibleQuotedPosts(viewerId, postsWithPolls);
    
    return NextResponse.json(postsWithPolls, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
      },
    });
  } catch (error) {
    console.error('Error fetching posts:', error);
    return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const body = await readJsonSafe(request);
    const { content, imageUrl, poll, quotePostId, scheduledAt, silentQuote } = body;
    
    // デバッグログ
    console.log("Creating post with imageUrl:", imageUrl);

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    // レート制限チェック
    const rateLimit = checkRateLimit(`post:${userId}`, rateLimitPresets.post);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: '投稿が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429, headers: { 'X-RateLimit-Remaining': rateLimit.remaining.toString() } }
      );
    }

    // 引用投稿の場合はコンテンツが空でもOK
    if (quotePostId !== undefined && quotePostId !== null && (typeof quotePostId !== 'number' || !Number.isSafeInteger(quotePostId) || quotePostId <= 0)) {
      return NextResponse.json({ error: 'Invalid quotePostId' }, { status: 400 });
    }

    const hasQuote = quotePostId && typeof quotePostId === 'number' && quotePostId > 0;
    
    if (!hasQuote && (!content || typeof content !== 'string')) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    // コンテンツのサニタイズと検証（長文特典 long_post_plus 有効時は上限拡張）
    const { effectivePostLength, mediaLimit, pollOptionLimit } = await import('@/lib/models/shop');
    const maxPostLength = effectivePostLength(await getDb(), userId, await getMaxPostLength());
    const sanitizedContent = content ? sanitizeContent(content) : '';
    if (!hasQuote && !isValidPostContent(sanitizedContent, maxPostLength)) {
      return NextResponse.json({ error: '本文は1〜' + maxPostLength + '文字である必要があります' }, { status: 400 });
    }
    
    // 引用投稿でもコンテンツがある場合は280文字制限
    if (sanitizedContent && sanitizedContent.length > maxPostLength) {
      return NextResponse.json({ error: '本文は' + maxPostLength + '文字以内で入力してください' }, { status: 400 });
    }

    // スパムチェック
    let spamScore = 0;
    if (sanitizedContent) {
      const { checkSpam } = await import('@/lib/spam');
      const spamResult = checkSpam(sanitizedContent);
      spamScore = spamResult.score;
      
      // スコアが90以上の場合は投稿を拒否
      if (spamResult.score >= 90) {
        return NextResponse.json({ 
          error: 'スパムと判定されました。投稿内容を見直してください。',
          reasons: spamResult.reasons 
        }, { status: 400 });
      }
      
      // 直近5分以内の同一・類似投稿をチェック（連投スパム防止）
      const db = await getDb();
      // created_at は UTC naive の YYYY-MM-DD HH:MM:SS。ISO 文字列と比較すると
      // 10 文字目が空白(0x20)と T(0x54) で常に偽になるため SQL 側で比較する
      const recentPosts = db.exec(
        `SELECT content FROM posts WHERE user_id = ? AND datetime(created_at) > datetime('now', '-5 minutes') ORDER BY created_at DESC LIMIT 5`,
        [userId]
      );
      
      if (recentPosts.length > 0 && recentPosts[0].values.length > 0) {
        for (const row of recentPosts[0].values) {
          const recentContent = row[0] as string;
          // 完全一致チェック
          if (recentContent === sanitizedContent) {
            spamScore = Math.max(spamScore, 50); // 同一投稿は報酬対象外
            break;
          }
          // 類似度チェック（80%以上類似なら報酬対象外）
          const similarity = calculateSimilarity(recentContent, sanitizedContent);
          if (similarity > 0.8) {
            spamScore = Math.max(spamScore, 40);
          }
        }
      }
    }

    // imageUrlの検証（存在する場合）
    let safeImageUrl: string | undefined;
    if (imageUrl !== undefined && imageUrl !== null && imageUrl !== '') {
      // 旧URL(/uploads/...)と実行時アップロードの新URL(/api/uploads/...)の両方を許可
      if (typeof imageUrl !== 'string') {
        return NextResponse.json({ error: 'Invalid image URL' }, { status: 400 });
      }
      const trimmedImageUrl = imageUrl.trim();
      // 複数メディアはカンマ連結で来る。枚数は通常4件、media_slot_plus 特典時は8件まで
      const mediaUrls = trimmedImageUrl.split(',').map((u) => u.trim()).filter(Boolean);
      const maxMedia = mediaLimit(await getDb(), userId);
      if (
        mediaUrls.length === 0 ||
        mediaUrls.length > maxMedia ||
        mediaUrls.some((u) => !u.startsWith('/uploads/') && !u.startsWith('/api/uploads/')) ||
        trimmedImageUrl.length > 4096 ||
        trimmedImageUrl.includes('..') ||
        trimmedImageUrl.includes('\\') ||
        /[\u0000-\u001f\u007f]/.test(trimmedImageUrl)
      ) {
        return NextResponse.json({ error: `画像は最大${maxMedia}件までです` }, { status: 400 });
      }
      safeImageUrl = mediaUrls.join(',');
    }

    // 投票データの検証（存在する場合）
    let pollData: { options: string[]; duration: number } | undefined;
    if (poll) {
      if (!Array.isArray(poll.options)) {
        return NextResponse.json({ error: '投票の選択肢が不正です' }, { status: 400 });
      }
      const cleanedOptions = poll.options
        .filter((opt: unknown): opt is string => typeof opt === 'string')
        .map((opt: string) => opt.trim().slice(0, 25))
        .filter((opt: string) => opt.length > 0);
      if (cleanedOptions.length < 2) {
        return NextResponse.json({ error: '投票の選択肢は2つ以上必要です（空の選択肢は使用できません）' }, { status: 400 });
      }
      const maxPollOptions = pollOptionLimit(await getDb(), userId);
      if (cleanedOptions.length > maxPollOptions) {
        return NextResponse.json({ error: `投票の選択肢は${maxPollOptions}つまでです` }, { status: 400 });
      }
      const lowered = cleanedOptions.map((opt: string) => opt.toLowerCase());
      if (new Set(lowered).size !== lowered.length) {
        return NextResponse.json({ error: '投票の選択肢が重複しています' }, { status: 400 });
      }
      const rawDuration = typeof poll.duration === 'number' && Number.isFinite(poll.duration) ? Math.floor(poll.duration) : 1440;
      const duration = Math.min(Math.max(rawDuration, 5), 10080);
      pollData = { options: cleanedOptions, duration };
    }

    // 引用投稿IDの検証
    // 閲覧権限のない投稿（鍵アカ等）は引用できない
    if (hasQuote) {
      const { canViewUserContent } = await import('@/lib/privacy');
      const dbQuote = await getDb();
      const q = dbQuote.exec('SELECT user_id, is_published FROM posts WHERE id = ?', [quotePostId as number]);
      const quoteOwner = q.length > 0 && q[0].values.length > 0 ? Number(q[0].values[0][0]) : null;
      const quotePublished = q.length > 0 && q[0].values.length > 0 ? q[0].values[0][1] : null;
      if (quoteOwner === null) {
        return NextResponse.json({ error: '引用先の投稿が見つかりません' }, { status: 404 });
      }
      // 予約投稿（未公開）は所有者以外は引用できない
      if (quotePublished !== null && quotePublished !== undefined && Number(quotePublished) === 0 && quoteOwner !== userId) {
        return NextResponse.json({ error: '引用先の投稿が見つかりません' }, { status: 404 });
      }
      if (!(await canViewUserContent(userId, quoteOwner))) {
        return NextResponse.json({ error: '引用先の投稿を閲覧できないため引用できません' }, { status: 403 });
      }
    }
    const safeQuotePostId = hasQuote ? quotePostId : undefined;

    // 予約投稿の検証
    let safeScheduledAt: string | undefined;
    if (scheduledAt !== undefined && scheduledAt !== null && scheduledAt !== '') {
      // 型と日時形式を検証（非文字列や Invalid Date は 500 になるため 400 で返す）
      const scheduledDate = typeof scheduledAt === 'string' ? parseClientDateTime(scheduledAt) : null;
      if (!scheduledDate) {
        return NextResponse.json({ error: '予約日時が不正です' }, { status: 400 });
      }
      const now = new Date();
      const maxDate = new Date();
      maxDate.setFullYear(maxDate.getFullYear() + 3);
      
      if (scheduledDate <= now) {
        return NextResponse.json({ error: '予約日時は現在より後である必要があります' }, { status: 400 });
      }
      if (scheduledDate > maxDate) {
        return NextResponse.json({ error: '予約は最大3年先までです' }, { status: 400 });
      }
      safeScheduledAt = scheduledDate.toISOString();
    }

    // imageAltの検証（型・長さ・制御文字）
    let safeImageAlt: string | undefined;
    if (body.imageAlt !== undefined && body.imageAlt !== null && body.imageAlt !== '') {
      if (typeof body.imageAlt !== 'string') {
        return NextResponse.json({ error: '画像の代替テキストが不正です' }, { status: 400 });
      }
      const trimmedAlt = body.imageAlt.trim();
      if (trimmedAlt.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmedAlt)) {
        return NextResponse.json({ error: '画像の代替テキストは1000文字以内で入力してください' }, { status: 400 });
      }
      safeImageAlt = trimmedAlt.length > 0 ? trimmedAlt : undefined;
    }
    
    // 通知なし引用フラグ
    const safeSilentQuote = silentQuote === true;

    // 返信できる範囲（everyone / following / mentioned のみ許可）
    const replySettingValues = ["everyone", "following", "mentioned"];
    const requestedReplySetting = typeof body.replySetting === "string" ? body.replySetting : "everyone";
    const safeReplySetting = replySettingValues.includes(requestedReplySetting)
      ? requestedReplySetting
      : "everyone";

    const post = await createPost(userId, sanitizedContent, safeImageUrl, pollData, safeQuotePostId, safeScheduledAt, safeImageAlt, safeSilentQuote, spamScore);

    // createPost は reply_setting を受け取らないので、既定値以外のときだけ後追いで更新する
    if (safeReplySetting !== "everyone" && post?.id) {
      const dbReply = await getDb();
      dbReply.run("UPDATE posts SET reply_setting = ? WHERE id = ?", [safeReplySetting, post.id]);
      const { saveDb } = await import("@/lib/db");
      await saveDb();
    }

    // トレンドは投稿内容から毎回作るので、作成時点でキャッシュを破棄する
    try {
      const { invalidateTrendsCache } = await import('@/lib/trendsCache');
      invalidateTrendsCache();
    } catch { /* キャッシュ破棄の失敗は致命的ではない */ }
    
    // 引用投稿の通知を送信（silentQuoteがfalseの場合のみ）
    if (safeQuotePostId && !safeSilentQuote && !safeScheduledAt) {
      try {
        const db = await getDb();
        const quotePostResult = db.exec('SELECT user_id FROM posts WHERE id = ?', [safeQuotePostId]);
        if (quotePostResult.length > 0 && quotePostResult[0].values.length > 0) {
          const quotePostUserId = quotePostResult[0].values[0][0] as number;
          if (quotePostUserId !== userId) {
            const { createNotification } = await import('@/lib/models/notification');
            await createNotification(quotePostUserId, userId, 'quote', post.id);
          }
        }
      } catch (e) {
        console.error('Failed to create quote notification:', e);
      }
    }
    
    // 投稿報酬を付与（予約投稿でない場合のみ、1日5回まで、スパムスコア30未満のみ）
    const releasePostRewardLock = await acquireKeyedLock(rewardLockKey(userId));
    try {
    if (!safeScheduledAt && spamScore < 30) {
      try {
        const { addCoins, getTodayRewardCount, hasReceivedReward } = await import('@/lib/models/wallet');
        const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
        
        // 1日最初の投稿ボーナス +10（同日に first_post_bonus が無ければ付与。
        // reward* は報酬ロックを再取得するため、ロック保持中のここでは直接付与する）
        if ((await getTodayRewardCount(userId, TRANSACTION_TYPES.FIRST_POST_BONUS)) < 1) {
          await addCoins(userId, COIN_REWARDS.FIRST_POST_OF_DAY, TRANSACTION_TYPES.FIRST_POST_BONUS, '1日最初の投稿ボーナス', undefined, post.id, { locked: true });
        }

        // この投稿に対して既に報酬を受け取っていないかチェック（重複防止）
        const alreadyRewarded = await hasReceivedReward(userId, TRANSACTION_TYPES.POST_REWARD, undefined, post.id);
        
        if (!alreadyRewarded) {
          const MAX_DAILY_POST_REWARDS = 5; // 1日最大5回まで報酬
          const todayPostRewards = await getTodayRewardCount(userId, TRANSACTION_TYPES.POST_REWARD);
          
          if (todayPostRewards < MAX_DAILY_POST_REWARDS) {
            await addCoins(userId, COIN_REWARDS.POST_CREATED, TRANSACTION_TYPES.POST_REWARD, '投稿作成報酬', undefined, post.id, { locked: true });
          }
        }
        
        // 投票作成報酬（こちらも1日3回まで）
        if (pollData) {
          const alreadyPollRewarded = await hasReceivedReward(userId, TRANSACTION_TYPES.POLL_CREATED_REWARD, undefined, post.id);
          if (!alreadyPollRewarded) {
            const MAX_DAILY_POLL_REWARDS = 3;
            const todayPollRewards = await getTodayRewardCount(userId, TRANSACTION_TYPES.POLL_CREATED_REWARD);
            if (todayPollRewards < MAX_DAILY_POLL_REWARDS) {
              await addCoins(userId, COIN_REWARDS.POLL_CREATED, TRANSACTION_TYPES.POLL_CREATED_REWARD, '投票作成報酬', undefined, post.id, { locked: true });
            }
          }
        }
      } catch (e) {
        console.error('Failed to add post reward:', e);
      }
    }
    } finally {
      releasePostRewardLock();
    }
    
    return NextResponse.json(post, { status: 201 });
  } catch (error) {
    console.error('Error creating post:', error);
    return NextResponse.json({ 
      error: 'Failed to create post'
    }, { status: 500 });
  }
}
