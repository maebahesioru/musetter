/**
 * ランキング関数
 */

import { PostWithUser } from '../models/post';
import { getDb } from '../db';
import { ALGORITHM_CONFIG } from './config';
import { RankedPost, UserProfile, RankPostsOptions } from './types';
import {
  calculateEngagementScore,
  calculateTimeDecay,
  calculateContentScore,
  calculateTrustScore,
  calculateViralScore,
  calculateExplorationScore,
  calculateContextScore,
  calculateQualityScore,
} from './scoring';
import {
  buildUserProfile,
  calculateRelationshipScores,
  getInteractedPostIds,
  calculateTopicSimilarity,
  clearProfileCache,
} from './profile';
import { applyMMRDiversity } from './diversity';
import { parseDbDate } from "@/lib/utils/date";
import {
  calculateSentimentBoost,
  calculateInfluenceBoost,
  clusterPosts,
  calculateClusterBoost,
  getSegmentBasedBoosts,
  clearAdvancedCaches,
} from './advanced';

// 高速版ランキング（シンプルなスコア計算）
async function rankPostsFast(
  posts: PostWithUser[],
  currentUserId?: number,
  seenPostIds: Set<number> = new Set()
): Promise<RankedPost[]> {
  if (posts.length === 0) return [];
  
  const now = Date.now();
  
  const rankedPosts: RankedPost[] = posts.map(post => {
    const ageHours = Math.max((now - parseDbDate(post.created_at).getTime()) / (1000 * 60 * 60), 0.1);
    const engagement = (post.likes_count || 0) + (post.comments_count || 0) * 2 + (post.retweets_count || 0) * 1.5;
    const timeDecay = Math.pow(0.5, ageHours / 24);
    
    // ミラー投稿ペナルティ
    const isMirror = post.username?.startsWith('x_');
    const mirrorPenalty = isMirror ? 0.02 : (ageHours < 1 ? 3.0 : ageHours < 2 ? 2.0 : 1.0);
    
    // 閲覧済みペナルティ
    const seenPenalty = seenPostIds.has(post.id) ? 0.3 : 1.0;
    
    const score = (engagement + 1) * timeDecay * mirrorPenalty * seenPenalty;
    
    return {
      ...post,
      score,
      rankingMetadata: {
        isViral: engagement > 50,
        isTrending: engagement / ageHours > 5,
        isExploration: false,
        engagementVelocity: engagement / ageHours,
        predictedEngagement: engagement,
      },
    };
  });
  
  rankedPosts.sort((a, b) => b.score - a.score);
  return rankedPosts;
}

// 高速版トレンド
function getTrendingPostsFast(posts: PostWithUser[], limit: number): RankedPost[] {
  const now = Date.now();
  const cutoff = now - 24 * 60 * 60 * 1000;
  
  const recentPosts = posts.filter(p => 
    parseDbDate(p.created_at).getTime() > cutoff && 
    !p.username?.startsWith('x_')
  );
  
  const scored = recentPosts.map(post => {
    const ageHours = Math.max((now - parseDbDate(post.created_at).getTime()) / (1000 * 60 * 60), 0.1);
    const engagement = (post.likes_count || 0) + (post.comments_count || 0) * 2;
    const velocity = engagement / ageHours;
    
    return {
      ...post,
      score: velocity,
      rankingMetadata: { isViral: velocity > 10, isTrending: true, isExploration: false, engagementVelocity: velocity, predictedEngagement: engagement },
    } as RankedPost;
  });
  
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// 高速版急上昇
function detectRisingPostsFast(posts: PostWithUser[], limit: number): RankedPost[] {
  const now = Date.now();
  const cutoff = now - 2 * 60 * 60 * 1000; // 2時間以内
  
  const recentPosts = posts.filter(p => 
    parseDbDate(p.created_at).getTime() > cutoff &&
    !p.username?.startsWith('x_')
  );
  
  const scored = recentPosts.map(post => {
    const ageMinutes = Math.max((now - parseDbDate(post.created_at).getTime()) / (1000 * 60), 1);
    const engagement = (post.likes_count || 0) + (post.comments_count || 0) * 2;
    const velocity = engagement / (ageMinutes / 60);
    
    return {
      ...post,
      score: velocity,
      rankingMetadata: { isViral: velocity > 5, isTrending: true, isExploration: false, engagementVelocity: velocity, predictedEngagement: engagement },
    } as RankedPost;
  }).filter(p => p.score >= 1);
  
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// メイン：投稿ランキング
export async function rankPosts(
  posts: PostWithUser[],
  currentUserId?: number,
  options: RankPostsOptions = {}
): Promise<RankedPost[]> {
  const { 
    includeBreakdown = false, 
    diversityEnabled = true, 
    seenPostIds = new Set(),
  } = options;
  
  if (posts.length === 0) return [];
  
  let relationshipScores = new Map<number, number>();
  let interactedPostIds = new Set<number>();
  let userProfile: UserProfile | null = null;
  
  if (currentUserId) {
    const [profile, relations, interacted] = await Promise.all([
      buildUserProfile(currentUserId),
      calculateRelationshipScores(currentUserId, posts),
      getInteractedPostIds(currentUserId, posts.map(p => p.id)),
    ]);
    userProfile = profile;
    relationshipScores = relations;
    interactedPostIds = interacted;
  }
  
  const db = await getDb();
  const userIds = [...new Set(posts.map(p => p.user_id))];
  const userCreatedAtMap = new Map<number, string>();
  const newUserIds = new Set<number>();
  
  if (userIds.length > 0) {
    const placeholders = userIds.map(() => '?').join(',');
    const userResult = db.exec(
      `SELECT id, created_at FROM users WHERE id IN (${placeholders})`,
      userIds
    );
    if (userResult.length > 0) {
      const now = Date.now();
      userResult[0].values.forEach(row => {
        const id = row[0] as number;
        const createdAt = row[1] as string;
        userCreatedAtMap.set(id, createdAt);
        if (now - parseDbDate(createdAt).getTime() < 7 * 24 * 60 * 60 * 1000) {
          newUserIds.add(id);
        }
      });
    }
  }

  // 投票データをバッチ取得
  const postIds = posts.map(p => p.id);
  const pollPostIds = new Set<number>();
  if (postIds.length > 0) {
    const placeholders = postIds.map(() => '?').join(',');
    const pollResult = db.exec(
      `SELECT post_id FROM polls WHERE post_id IN (${placeholders})`,
      postIds
    );
    if (pollResult.length > 0) {
      pollResult[0].values.forEach(row => {
        pollPostIds.add(row[0] as number);
      });
    }
  }

  // コンテンツクラスタリング（高度な機能）
  const clusters = clusterPosts(posts, 0.25);
  
  // 各投稿のスコアを計算
  const rankedPosts: RankedPost[] = await Promise.all(posts.map(async post => {
    const engagement = calculateEngagementScore(post);
    const timeDecay = calculateTimeDecay(post);
    const relationship = relationshipScores.get(post.user_id) || 1.0;
    const content = calculateContentScore(post);
    const trust = calculateTrustScore(post, userCreatedAtMap.get(post.user_id), undefined);
    const viral = calculateViralScore(post);
    const exploration = calculateExplorationScore(post, newUserIds.has(post.user_id));
    const contextScore = calculateContextScore(post);
    const topicSimilarity = userProfile ? calculateTopicSimilarity(post, userProfile) : 1.0;
    const quality = calculateQualityScore(post);
    
    // 高度な機能
    const sentimentBoost = calculateSentimentBoost(post.content || '');
    const influenceBoost = await calculateInfluenceBoost(post.user_id);
    const clusterBoost = calculateClusterBoost(post, clusters);
    const segmentBoost = currentUserId ? await getSegmentBasedBoosts(currentUserId, post) : 1.0;
    
    let pollBoost = pollPostIds.has(post.id) ? ALGORITHM_CONFIG.CONTENT.HAS_POLL : 1.0;
    
    // 閲覧済みペナルティ（スマート減衰）
    let seenPenalty = 1.0;
    if (interactedPostIds.has(post.id)) {
      seenPenalty = ALGORITHM_CONFIG.SEEN.INTERACTED_PENALTY;
    } else if (seenPostIds.has(post.id)) {
      // バイラル投稿は例外的に見せる
      if (viral > ALGORITHM_CONFIG.VIRAL.BOOST_MULTIPLIER * 1.5) {
        seenPenalty = ALGORITHM_CONFIG.SEEN.VIRAL_SEEN_EXCEPTION;
      } else {
        seenPenalty = ALGORITHM_CONFIG.SEEN.PENALTY;
      }
    }
    
    // ミラー投稿ペナルティ / オリジナル投稿ブースト
    let mirrorPenalty = 1.0;
    const isMirrorPost = post.username?.startsWith('x_');
    
    if (isMirrorPost) {
      // ミラー（転載）投稿は大幅ペナルティ
      mirrorPenalty = ALGORITHM_CONFIG.MIRROR.PENALTY;
      // 高エンゲージメントでも控えめに
      if ((post.likes_count || 0) > 20) {
        mirrorPenalty = ALGORITHM_CONFIG.MIRROR.QUALITY_MIRROR_BOOST;
      }
      if (post.is_verified) {
        mirrorPenalty = ALGORITHM_CONFIG.MIRROR.VERIFIED_MIRROR_BOOST;
      }
    } else {
      // オリジナル投稿は新鮮さに応じてブースト
      const ageMinutes = (Date.now() - parseDbDate(post.created_at).getTime()) / (1000 * 60);
      if (ageMinutes < 30) {
        // 30分以内の新鮮なオリジナル投稿を大幅ブースト
        mirrorPenalty = ALGORITHM_CONFIG.MIRROR.FRESH_ORIGINAL_BOOST;
      } else if (ageMinutes < 60) {
        // 1時間以内も軽くブースト
        mirrorPenalty = 2.0;
      } else if (ageMinutes < 120) {
        // 2時間以内も少しブースト
        mirrorPenalty = 1.5;
      }
    }
    
    // 会話ブースト（段階的）
    let conversationBoost = 1.0;
    const commentsCount = post.comments_count || 0;
    if (commentsCount >= 20) conversationBoost = 1.8;
    else if (commentsCount >= 10) conversationBoost = 1.5;
    else if (commentsCount >= 5) conversationBoost = 1.3;
    else if (commentsCount >= 3) conversationBoost = 1.15;
    else if (commentsCount >= 1) conversationBoost = 1.05;
    
    // リツイート率ブースト
    let retweetBoost = 1.0;
    const retweetsCount = post.retweets_count || 0;
    const likesCount = post.likes_count || 1;
    const retweetRatio = retweetsCount / likesCount;
    if (retweetRatio > 0.3 && retweetsCount >= 3) {
      retweetBoost = 1 + Math.min(retweetRatio, 1) * 0.3;
    }
    
    // 高度な機能を統合したスコア
    const advancedBoost = sentimentBoost * influenceBoost * clusterBoost * segmentBoost;
    
    // 最終スコア計算（品質スコアを追加）
    const score = engagement * timeDecay * relationship * content * trust * viral * 
      exploration * contextScore * topicSimilarity * quality * pollBoost * 
      seenPenalty * mirrorPenalty * conversationBoost * retweetBoost * advancedBoost;
    
    const ageHours = Math.max((Date.now() - parseDbDate(post.created_at).getTime()) / (1000 * 60 * 60), 0.1);
    const engagementVelocity = ((post.likes_count || 0) + (post.comments_count || 0) * 2) / ageHours;
    
    const rankedPost: RankedPost = {
      ...post,
      score,
      rankingMetadata: {
        isViral: viral > ALGORITHM_CONFIG.VIRAL.BOOST_MULTIPLIER,
        isTrending: engagementVelocity > ALGORITHM_CONFIG.VIRAL.VELOCITY_THRESHOLD,
        isExploration: exploration > 1.1,
        engagementVelocity,
        predictedEngagement: engagement * timeDecay,
      },
    };
    
    if (includeBreakdown) {
      rankedPost.scoreBreakdown = {
        engagement, timeDecay, relationship, content: content * pollBoost,
        trust, diversity: 1.0, viral, exploration, context: contextScore * advancedBoost,
      };
    }
    
    return rankedPost;
  }));
  
  rankedPosts.sort((a, b) => b.score - a.score);
  
  if (diversityEnabled && rankedPosts.length > 1) {
    return applyMMRDiversity(rankedPosts);
  }
  
  return rankedPosts;
}


// パーソナライズドフィード生成
export async function generatePersonalizedFeed(
  posts: PostWithUser[],
  currentUserId: number,
  options: { limit?: number; offset?: number; includeBreakdown?: boolean } = {}
): Promise<RankedPost[]> {
  const { limit = 20, offset = 0, includeBreakdown = false } = options;
  const rankedPosts = await rankPosts(posts, currentUserId, { includeBreakdown, diversityEnabled: true });
  return rankedPosts.slice(offset, offset + limit);
}

// トレンド投稿取得
export async function getTrendingPosts(
  posts: PostWithUser[],
  options: { limit?: number; timeWindowHours?: number } = {}
): Promise<RankedPost[]> {
  const { limit = 10, timeWindowHours = 24 } = options;
  const now = Date.now();
  const cutoff = now - timeWindowHours * 60 * 60 * 1000;
  
  // ミラー投稿を除外してトレンドを取得
  const recentPosts = posts.filter(p => 
    parseDbDate(p.created_at).getTime() > cutoff && 
    !p.username?.startsWith('x_')
  );
  
  const scoredPosts: RankedPost[] = recentPosts.map(post => {
    const engagement = calculateEngagementScore(post);
    const viral = calculateViralScore(post);
    const content = calculateContentScore(post);
    const ageHours = (now - parseDbDate(post.created_at).getTime()) / (1000 * 60 * 60);
    const timeDecay = Math.pow(0.5, ageHours / 36);
    const velocity = ((post.likes_count || 0) + (post.comments_count || 0) * 2) / Math.max(ageHours, 0.1);
    const velocityBoost = 1 + Math.log1p(velocity) * 0.3;
    const score = engagement * viral * content * timeDecay * velocityBoost;
    
    return { 
      ...post, score,
      rankingMetadata: { isViral: viral > 1.5, isTrending: true, isExploration: false, engagementVelocity: velocity, predictedEngagement: engagement },
    };
  });
  
  scoredPosts.sort((a, b) => b.score - a.score);
  return scoredPosts.slice(0, limit);
}

// おすすめ投稿取得
export async function getRecommendedPosts(
  posts: PostWithUser[],
  currentUserId: number,
  options: { limit?: number } = {}
): Promise<RankedPost[]> {
  const { limit = 10 } = options;
  const db = await getDb();
  
  const followingResult = db.exec('SELECT following_id FROM follows WHERE follower_id = ?', [currentUserId]);
  const followingIds = new Set(followingResult.length > 0 ? followingResult[0].values.map(v => v[0] as number) : []);
  followingIds.add(currentUserId);
  
  const unfollowedPosts = posts.filter(p => !followingIds.has(p.user_id));
  const rankedPosts = await rankPosts(unfollowedPosts, currentUserId, { diversityEnabled: true });
  
  return rankedPosts.map(post => ({
    ...post,
    score: post.score * ALGORITHM_CONFIG.EXPLORATION.NEW_USER_BOOST,
    rankingMetadata: { ...post.rankingMetadata!, isExploration: true },
  })).slice(0, limit);
}

// 類似ユーザーの投稿取得
export async function getSimilarUsersPosts(
  posts: PostWithUser[],
  currentUserId: number,
  options: { limit?: number } = {}
): Promise<RankedPost[]> {
  const { limit = 10 } = options;
  const db = await getDb();
  
  const likedPostsResult = db.exec('SELECT post_id FROM likes WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', [currentUserId]);
  const likedPostIds = likedPostsResult.length > 0 ? likedPostsResult[0].values.map(v => v[0] as number) : [];
  
  if (likedPostIds.length === 0) return [];
  
  const placeholders = likedPostIds.map(() => '?').join(',');
  const similarUsersResult = db.exec(`
    SELECT user_id, COUNT(*) as overlap FROM likes
    WHERE post_id IN (${placeholders}) AND user_id != ?
    GROUP BY user_id HAVING overlap >= 3 ORDER BY overlap DESC LIMIT 30
  `, [...likedPostIds, currentUserId]);
  
  const similarUserIds = similarUsersResult.length > 0 ? similarUsersResult[0].values.map(v => v[0] as number) : [];
  if (similarUserIds.length === 0) return [];
  
  const similarUserPlaceholders = similarUserIds.map(() => '?').join(',');
  const likedPlaceholders = likedPostIds.map(() => '?').join(',');
  
  const recommendedPostsResult = db.exec(`
    SELECT DISTINCT l.post_id, COUNT(*) as like_count FROM likes l
    WHERE l.user_id IN (${similarUserPlaceholders})
    AND l.post_id NOT IN (${likedPlaceholders})
    AND l.post_id NOT IN (SELECT id FROM posts WHERE user_id = ?)
    GROUP BY l.post_id ORDER BY like_count DESC LIMIT ?
  `, [...similarUserIds, ...likedPostIds, currentUserId, limit * 3]);
  
  const recommendedPostIds = new Set(recommendedPostsResult.length > 0 ? recommendedPostsResult[0].values.map(v => v[0] as number) : []);
  const filteredPosts = posts.filter(p => recommendedPostIds.has(p.id));
  const rankedPosts = await rankPosts(filteredPosts, currentUserId);
  
  return rankedPosts.slice(0, limit);
}


// For Youフィード（ハイブリッド）
export async function getForYouFeed(
  posts: PostWithUser[],
  currentUserId: number,
  options: { limit?: number; page?: number } = {}
): Promise<RankedPost[]> {
  const { limit = 20, page = 1 } = options;
  const offset = (page - 1) * limit;
  
  const [ranked, trending, recommended, similar] = await Promise.all([
    rankPosts(posts, currentUserId, { diversityEnabled: true }),
    getTrendingPosts(posts, { limit: 5 }),
    getRecommendedPosts(posts, currentUserId, { limit: 5 }),
    getSimilarUsersPosts(posts, currentUserId, { limit: 5 }),
  ]);
  
  const seenIds = new Set<number>();
  const merged: RankedPost[] = [];
  
  const mainCount = Math.floor(limit * 0.7);
  for (const post of ranked) {
    if (!seenIds.has(post.id) && merged.length < mainCount) {
      seenIds.add(post.id);
      merged.push(post);
    }
  }
  
  const trendingCount = Math.floor(limit * 0.1);
  for (const post of trending) {
    if (!seenIds.has(post.id) && merged.filter(p => p.rankingMetadata?.isTrending).length < trendingCount) {
      seenIds.add(post.id);
      merged.push({ ...post, rankingMetadata: { ...post.rankingMetadata!, isTrending: true } });
    }
  }
  
  const recommendedCount = Math.floor(limit * 0.1);
  for (const post of recommended) {
    if (!seenIds.has(post.id) && merged.filter(p => p.rankingMetadata?.isExploration).length < recommendedCount) {
      seenIds.add(post.id);
      merged.push(post);
    }
  }
  
  for (const post of similar) {
    if (!seenIds.has(post.id) && merged.length < limit) {
      seenIds.add(post.id);
      merged.push(post);
    }
  }
  
  for (const post of ranked) {
    if (!seenIds.has(post.id) && merged.length < limit) {
      seenIds.add(post.id);
      merged.push(post);
    }
  }
  
  merged.sort((a, b) => b.score - a.score);
  return applyMMRDiversity(merged).slice(offset, offset + limit);
}


// ========================================
// 統合アルゴリズム（Ultimate Feed）
// すべてのアルゴリズムをスマートに統合
// ========================================
export interface UnifiedFeedOptions {
  limit?: number;
  page?: number;
  seenPostIds?: Set<number>;
  // 各ソースの重み（0-1、合計1.0）
  weights?: {
    smart?: number;      // パーソナライズ
    trending?: number;   // トレンド
    rising?: number;     // 急上昇
    recommended?: number; // おすすめ（未フォロー）
    similar?: number;    // 類似ユーザー
  };
  // 時間帯による自動調整
  autoAdjust?: boolean;
}

const DEFAULT_WEIGHTS = {
  smart: 0.45,      // メインのパーソナライズ
  trending: 0.18,   // トレンド
  rising: 0.17,     // 急上昇
  recommended: 0.12, // 新規発見
  similar: 0.08,    // 類似ユーザー
};

// 時間帯に応じた重み調整（超高度版）
function getTimeAdjustedWeights(baseWeights: typeof DEFAULT_WEIGHTS): typeof DEFAULT_WEIGHTS {
  const now = new Date();
  const hour = now.getHours();
  const dayOfWeek = now.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const isFriday = dayOfWeek === 5;
  const isMonday = dayOfWeek === 1;
  
  // 早朝（5-7時）: 静かなコンテンツ、パーソナライズ重視
  if (hour >= 5 && hour < 7) {
    return {
      smart: 0.55,
      trending: 0.15,
      rising: 0.10,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  // 朝のラッシュ（7-9時）: トレンドキャッチアップ
  if (hour >= 7 && hour < 9) {
    return {
      smart: 0.30,
      trending: 0.35,
      rising: 0.15,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  // 午前中（9-12時）: バランス型
  if (hour >= 9 && hour < 12) {
    return {
      smart: 0.45,
      trending: 0.20,
      rising: 0.15,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  // ランチタイム（12-14時）: 急上昇・リアルタイム重視
  if (hour >= 12 && hour < 14) {
    return {
      smart: 0.35,
      trending: 0.18,
      rising: 0.27,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  // 午後（14-18時）: パーソナライズ重視
  if (hour >= 14 && hour < 18) {
    return {
      smart: 0.50,
      trending: 0.15,
      rising: 0.15,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  // 夕方のラッシュ（18-20時）: トレンド+急上昇
  if (hour >= 18 && hour < 20) {
    return {
      smart: 0.35,
      trending: 0.25,
      rising: 0.20,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  // プライムタイム（20-23時）: 探索重視、新しい発見
  if (hour >= 20 && hour < 23) {
    return {
      smart: 0.38,
      trending: 0.15,
      rising: 0.17,
      recommended: 0.18,
      similar: 0.12,
    };
  }
  
  // 深夜（23-1時）: 探索とニッチコンテンツ
  if (hour >= 23 || hour < 1) {
    return {
      smart: 0.35,
      trending: 0.12,
      rising: 0.13,
      recommended: 0.22,
      similar: 0.18,
    };
  }
  
  // 深夜（1-5時）: パーソナライズ重視
  if (hour >= 1 && hour < 5) {
    return {
      smart: 0.55,
      trending: 0.10,
      rising: 0.10,
      recommended: 0.15,
      similar: 0.10,
    };
  }
  
  // 曜日による追加調整
  if (isWeekend) {
    return {
      smart: 0.35,
      trending: 0.15,
      rising: 0.15,
      recommended: 0.22,
      similar: 0.13,
    };
  }
  
  if (isFriday && hour >= 17) {
    // 金曜夜は探索モード
    return {
      smart: 0.35,
      trending: 0.18,
      rising: 0.17,
      recommended: 0.18,
      similar: 0.12,
    };
  }
  
  if (isMonday && hour < 12) {
    // 月曜午前はトレンドキャッチアップ
    return {
      smart: 0.30,
      trending: 0.35,
      rising: 0.15,
      recommended: 0.12,
      similar: 0.08,
    };
  }
  
  return baseWeights;
}

export async function getUnifiedFeed(
  posts: PostWithUser[],
  currentUserId: number,
  options: UnifiedFeedOptions = {}
): Promise<RankedPost[]> {
  const { 
    limit = 20, 
    page = 1, 
    seenPostIds = new Set(),
    weights: customWeights,
    autoAdjust = true,
  } = options;
  
  const offset = (page - 1) * limit;
  
  // 高速モード: 投稿数が少ない場合はシンプルなランキングのみ
  if (posts.length <= limit * 2) {
    const ranked = await rankPostsFast(posts, currentUserId, seenPostIds);
    return ranked.slice(offset, offset + limit);
  }
  
  // 重みを決定
  const baseWeights = customWeights ? { ...DEFAULT_WEIGHTS, ...customWeights } : DEFAULT_WEIGHTS;
  const weights = autoAdjust ? getTimeAdjustedWeights(baseWeights) : baseWeights;
  
  // 各ソースから投稿を取得（並列実行、軽量版を使用）
  const fetchLimit = Math.ceil(limit * 1.5);
  
  const [smartPosts, trendingPosts, risingPosts] = await Promise.all([
    rankPostsFast(posts, currentUserId, seenPostIds),
    getTrendingPostsFast(posts, fetchLimit),
    detectRisingPostsFast(posts, fetchLimit),
  ]);
  
  // 各ソースにタグを付与
  const taggedSmart = smartPosts.map(p => ({ ...p, _source: 'smart' as const }));
  const taggedTrending = trendingPosts.map(p => ({ ...p, _source: 'trending' as const }));
  const taggedRising = risingPosts.map(p => ({ ...p, _source: 'rising' as const }));
  
  // 重み付きマージ（簡略化）
  const seenIds = new Set<number>();
  const merged: (RankedPost & { _source: string })[] = [];
  
  // 各ソースの目標数を計算
  const targetCounts = {
    smart: Math.ceil(limit * weights.smart),
    trending: Math.ceil(limit * weights.trending),
    rising: Math.ceil(limit * weights.rising),
  };
  
  const currentCounts = { smart: 0, trending: 0, rising: 0 };
  
  // ラウンドロビン方式でマージ
  const sources = [
    { posts: taggedSmart, key: 'smart' as const },
    { posts: taggedTrending, key: 'trending' as const },
    { posts: taggedRising, key: 'rising' as const },
  ];
  
  let round = 0;
  const maxRounds = fetchLimit;
  
  while (merged.length < limit * 1.2 && round < maxRounds) {
    for (const source of sources) {
      if (currentCounts[source.key] >= targetCounts[source.key]) continue;
      
      const post = source.posts[currentCounts[source.key]];
      if (post && !seenIds.has(post.id)) {
        seenIds.add(post.id);
        merged.push(post);
        currentCounts[source.key]++;
      } else if (post) {
        currentCounts[source.key]++;
      }
    }
    round++;
  }
  
  // 残りをスマートから補充
  for (const post of taggedSmart) {
    if (!seenIds.has(post.id) && merged.length < limit * 1.5) {
      seenIds.add(post.id);
      merged.push(post);
    }
  }
  
  // スコアで再ソート（ミラー投稿にペナルティ、オリジナルにブースト）
  merged.sort((a, b) => {
    const now = Date.now();
    
    // ミラー投稿かどうか
    const aIsMirror = a.username?.startsWith('x_');
    const bIsMirror = b.username?.startsWith('x_');
    
    // オリジナル投稿の新鮮さブースト
    const aAgeMinutes = (now - parseDbDate(a.created_at).getTime()) / (1000 * 60);
    const bAgeMinutes = (now - parseDbDate(b.created_at).getTime()) / (1000 * 60);
    
    let aMultiplier = 1.0;
    let bMultiplier = 1.0;
    
    // ミラー投稿は大幅ペナルティ
    if (aIsMirror) aMultiplier = 0.02;
    else if (aAgeMinutes < 30) aMultiplier = 5.0; // 30分以内のオリジナルは5倍
    else if (aAgeMinutes < 60) aMultiplier = 3.0; // 1時間以内は3倍
    else if (aAgeMinutes < 120) aMultiplier = 2.0; // 2時間以内は2倍
    
    if (bIsMirror) bMultiplier = 0.02;
    else if (bAgeMinutes < 30) bMultiplier = 5.0;
    else if (bAgeMinutes < 60) bMultiplier = 3.0;
    else if (bAgeMinutes < 120) bMultiplier = 2.0;
    
    return (b.score * bMultiplier) - (a.score * aMultiplier);
  });
  
  // _sourceを除去してRankedPostに戻す
  const result = merged.map(({ _source, ...post }) => post as RankedPost);
  
  // MMR多様性を適用
  const diversified = applyMMRDiversity(result);
  
  return diversified.slice(offset, offset + limit);
}

// リアルタイム急上昇検出
export async function detectRisingPosts(
  posts: PostWithUser[],
  options: { windowMinutes?: number; minVelocity?: number; limit?: number } = {}
): Promise<RankedPost[]> {
  const { windowMinutes = 60, minVelocity = 2, limit = 10 } = options;
  const now = Date.now();
  const cutoff = now - windowMinutes * 60 * 1000;
  
  // ミラー投稿を除外して急上昇を検出
  const recentPosts = posts.filter(p => 
    parseDbDate(p.created_at).getTime() > cutoff &&
    !p.username?.startsWith('x_')
  );
  
  const risingPosts = recentPosts.map(post => {
    const ageMinutes = Math.max((now - parseDbDate(post.created_at).getTime()) / (1000 * 60), 1);
    const totalEngagement = (post.likes_count || 0) + (post.comments_count || 0) * 2 + (post.retweets_count || 0) * 1.5;
    const velocity = totalEngagement / (ageMinutes / 60);
    
    return {
      ...post, score: velocity,
      rankingMetadata: { isViral: velocity > minVelocity * 3, isTrending: true, isExploration: false, engagementVelocity: velocity, predictedEngagement: totalEngagement * 2 },
    } as RankedPost;
  }).filter(p => p.rankingMetadata!.engagementVelocity >= minVelocity);
  
  risingPosts.sort((a, b) => b.score - a.score);
  return risingPosts.slice(0, limit);
}

// ホットトピック検出
export async function detectHotTopics(
  posts: PostWithUser[],
  options: { windowHours?: number; minCount?: number; limit?: number } = {}
): Promise<{ topic: string; count: number; velocity: number; posts: PostWithUser[] }[]> {
  const { windowHours = 6, minCount = 3, limit = 10 } = options;
  const now = Date.now();
  const cutoff = now - windowHours * 60 * 60 * 1000;
  
  const topicMap = new Map<string, { count: number; posts: PostWithUser[]; totalEngagement: number }>();
  
  posts.forEach(post => {
    if (parseDbDate(post.created_at).getTime() < cutoff) return;
    const hashtags = (post.content || '').match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
    const engagement = (post.likes_count || 0) + (post.comments_count || 0) * 2;
    
    hashtags.forEach(tag => {
      const existing = topicMap.get(tag) || { count: 0, posts: [], totalEngagement: 0 };
      existing.count++;
      existing.posts.push(post);
      existing.totalEngagement += engagement;
      topicMap.set(tag, existing);
    });
  });
  
  return Array.from(topicMap.entries())
    .filter(([, data]) => data.count >= minCount)
    .map(([topic, data]) => ({ topic, count: data.count, velocity: data.totalEngagement / windowHours, posts: data.posts.slice(0, 5) }))
    .sort((a, b) => b.velocity - a.velocity)
    .slice(0, limit);
}

// キャッシュクリア
export function clearAlgorithmCache(): void {
  clearProfileCache();
  clearAdvancedCaches();
}
