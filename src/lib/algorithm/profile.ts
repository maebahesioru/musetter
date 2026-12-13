/**
 * ユーザープロファイル構築・関係性スコア計算
 */

import { PostWithUser } from '../models/post';
import { getDb } from '../db';
import { ALGORITHM_CONFIG } from './config';
import { UserProfile } from './types';

// キャッシュ
const profileCache = new Map<number, { data: UserProfile; timestamp: number }>();
const CACHE_TTL = 300000; // 5分

// ユーザープロファイル構築
export async function buildUserProfile(userId: number): Promise<UserProfile> {
  const cached = profileCache.get(userId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }
  
  const db = await getDb();
  
  // フォロー関係
  const followingResult = db.exec(
    'SELECT following_id FROM follows WHERE follower_id = ?',
    [userId]
  );
  const followingIds = new Set(
    followingResult.length > 0 ? followingResult[0].values.map(v => v[0] as number) : []
  );
  
  // 相互フォロー
  const mutualResult = db.exec(`
    SELECT f1.following_id 
    FROM follows f1
    JOIN follows f2 ON f1.following_id = f2.follower_id AND f2.following_id = f1.follower_id
    WHERE f1.follower_id = ?
  `, [userId]);
  const mutualIds = new Set(
    mutualResult.length > 0 ? mutualResult[0].values.map(v => v[0] as number) : []
  );
  
  // インタラクション履歴
  const interactionResult = db.exec(`
    SELECT p.user_id, COUNT(*) as count
    FROM (
      SELECT post_id FROM likes WHERE user_id = ? AND created_at > datetime('now', '-30 days')
      UNION ALL
      SELECT post_id FROM comments WHERE user_id = ? AND created_at > datetime('now', '-30 days')
      UNION ALL
      SELECT post_id FROM retweets WHERE user_id = ? AND created_at > datetime('now', '-30 days')
    ) interactions
    JOIN posts p ON interactions.post_id = p.id
    WHERE p.user_id != ?
    GROUP BY p.user_id
  `, [userId, userId, userId, userId]);
  
  const interactionHistory = new Map<number, number>();
  if (interactionResult.length > 0) {
    interactionResult[0].values.forEach(row => {
      interactionHistory.set(row[0] as number, row[1] as number);
    });
  }

  // トピック嗜好
  const topicResult = db.exec(`
    SELECT content FROM posts p
    JOIN likes l ON p.id = l.post_id
    WHERE l.user_id = ? AND p.content LIKE '%#%'
    ORDER BY l.created_at DESC
    LIMIT 100
  `, [userId]);
  
  const topicPreferences = new Map<string, number>();
  if (topicResult.length > 0) {
    topicResult[0].values.forEach(row => {
      const content = row[0] as string;
      const hashtags = content.match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
      hashtags.forEach(tag => {
        topicPreferences.set(tag, (topicPreferences.get(tag) || 0) + 1);
      });
    });
  }
  
  const profile: UserProfile = {
    interactionHistory,
    topicPreferences,
    activeHours: [],
    avgEngagementRate: 0,
    followingIds,
    mutualIds,
  };
  
  profileCache.set(userId, { data: profile, timestamp: Date.now() });
  return profile;
}

// 関係性スコア計算
export async function calculateRelationshipScores(
  currentUserId: number,
  posts: PostWithUser[]
): Promise<Map<number, number>> {
  const profile = await buildUserProfile(currentUserId);
  const { RELATIONSHIP } = ALGORITHM_CONFIG;
  const scores = new Map<number, number>();
  
  const db = await getDb();
  
  // 2次つながり
  const secondDegreeResult = db.exec(`
    SELECT DISTINCT f2.following_id, COUNT(*) as connection_count
    FROM follows f1
    JOIN follows f2 ON f1.following_id = f2.follower_id
    WHERE f1.follower_id = ? 
    AND f2.following_id != ?
    AND f2.following_id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)
    GROUP BY f2.following_id
    HAVING connection_count >= 2
    LIMIT 100
  `, [currentUserId, currentUserId, currentUserId]);
  
  const secondDegreeIds = new Map<number, number>();
  if (secondDegreeResult.length > 0) {
    secondDegreeResult[0].values.forEach(row => {
      secondDegreeIds.set(row[0] as number, row[1] as number);
    });
  }
  
  // 返信してくれた人
  const repliedToMeResult = db.exec(`
    SELECT DISTINCT c.user_id, COUNT(*) as count
    FROM comments c
    JOIN posts p ON c.post_id = p.id
    WHERE p.user_id = ? AND c.user_id != ?
    GROUP BY c.user_id
  `, [currentUserId, currentUserId]);
  
  const repliedToMe = new Map<number, number>();
  if (repliedToMeResult.length > 0) {
    repliedToMeResult[0].values.forEach(row => {
      repliedToMe.set(row[0] as number, row[1] as number);
    });
  }
  
  // 各投稿者のスコアを計算
  const uniqueUserIds = [...new Set(posts.map(p => p.user_id))];
  
  for (const userId of uniqueUserIds) {
    let score = 1.0;
    
    if (profile.mutualIds.has(userId)) {
      score = RELATIONSHIP.MUTUAL_FOLLOW;
    } else if (profile.followingIds.has(userId)) {
      score = RELATIONSHIP.FOLLOWING;
    } else if (secondDegreeIds.has(userId)) {
      const connectionCount = secondDegreeIds.get(userId) || 0;
      score = RELATIONSHIP.SECOND_DEGREE * (1 + Math.min(connectionCount * 0.1, 0.5));
    }
    
    const interactionCount = profile.interactionHistory.get(userId) || 0;
    if (interactionCount >= 15) {
      score *= RELATIONSHIP.FREQUENT_INTERACT;
    } else if (interactionCount >= 5) {
      score *= RELATIONSHIP.INTERACTED;
    } else if (interactionCount >= 1) {
      score *= 1 + interactionCount * 0.1;
    }
    
    const replyCount = repliedToMe.get(userId) || 0;
    if (replyCount >= 3) {
      score *= RELATIONSHIP.REPLIED_TO_ME;
    } else if (replyCount >= 1) {
      score *= 1 + replyCount * 0.2;
    }
    
    scores.set(userId, score);
  }
  
  return scores;
}

// インタラクション済み投稿取得
export async function getInteractedPostIds(userId: number, postIds: number[]): Promise<Set<number>> {
  if (postIds.length === 0) return new Set();
  
  const db = await getDb();
  const placeholders = postIds.map(() => '?').join(',');
  
  const result = db.exec(`
    SELECT DISTINCT post_id FROM (
      SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})
      UNION
      SELECT post_id FROM comments WHERE user_id = ? AND post_id IN (${placeholders})
      UNION
      SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})
    )
  `, [userId, ...postIds, userId, ...postIds, userId, ...postIds]);
  
  if (result.length === 0) return new Set();
  return new Set(result[0].values.map(row => row[0] as number));
}

// トピック類似度計算
export function calculateTopicSimilarity(post: PostWithUser, userProfile: UserProfile): number {
  const postHashtags = (post.content || '').match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
  
  if (postHashtags.length === 0 || userProfile.topicPreferences.size === 0) {
    return 1.0;
  }
  
  let matchScore = 0;
  let totalWeight = 0;
  
  postHashtags.forEach(tag => {
    const preference = userProfile.topicPreferences.get(tag) || 0;
    if (preference > 0) {
      matchScore += Math.log1p(preference);
    }
    totalWeight += 1;
  });
  
  if (totalWeight === 0) return 1.0;
  return 1.0 + Math.min(matchScore / totalWeight, 1.0);
}

// キャッシュクリア
export function clearProfileCache(): void {
  profileCache.clear();
}
