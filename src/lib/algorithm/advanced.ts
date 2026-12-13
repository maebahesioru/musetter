/**
 * 超高度アルゴリズム機能
 * - 感情分析
 * - ネットワーク中心性
 * - エンゲージメント予測
 * - コンテンツクラスタリング
 * - ユーザーセグメンテーション
 */

import { PostWithUser } from '../models/post';
import { getDb } from '../db';
import { parseDbDate } from "@/lib/utils/date";

// ========================================
// 感情分析（簡易版センチメント）
// ========================================
const POSITIVE_PATTERNS = [
  /嬉しい|楽しい|最高|素晴らしい|ありがとう|感謝|幸せ|良い|好き|大好き|おめでとう|すごい|神|天才|かわいい|美しい|面白い|笑|www|ｗｗｗ|😊|😄|🎉|❤️|👍|✨|🙏/,
  /happy|great|awesome|amazing|love|thank|congrats|wonderful|beautiful|excellent|perfect|best/i,
];

const NEGATIVE_PATTERNS = [
  /悲しい|辛い|最悪|ひどい|嫌い|怒り|イライラ|ムカつく|死|殺|クソ|ゴミ|バカ|アホ|うざい|きもい|😢|😭|😡|💢/,
  /sad|hate|angry|terrible|awful|worst|bad|horrible|disgusting|annoying/i,
];

const CONTROVERSIAL_PATTERNS = [
  /政治|選挙|宗教|差別|批判|炎上|論争|議論|反対|賛成/,
  /politic|religion|controversy|debate|against/i,
];

export function analyzeSentiment(content: string): { 
  score: number; 
  isPositive: boolean; 
  isNegative: boolean; 
  isControversial: boolean;
  emotionalIntensity: number;
} {
  let positiveCount = 0;
  let negativeCount = 0;
  let controversialCount = 0;
  
  POSITIVE_PATTERNS.forEach(pattern => {
    const matches = content.match(pattern);
    if (matches) positiveCount += matches.length;
  });
  
  NEGATIVE_PATTERNS.forEach(pattern => {
    const matches = content.match(pattern);
    if (matches) negativeCount += matches.length;
  });
  
  CONTROVERSIAL_PATTERNS.forEach(pattern => {
    if (pattern.test(content)) controversialCount++;
  });
  
  const totalEmotional = positiveCount + negativeCount;
  const emotionalIntensity = Math.min(totalEmotional / 5, 1);
  
  // -1 (ネガティブ) ~ +1 (ポジティブ)
  const score = totalEmotional > 0 
    ? (positiveCount - negativeCount) / totalEmotional 
    : 0;
  
  return {
    score,
    isPositive: positiveCount > negativeCount && positiveCount >= 2,
    isNegative: negativeCount > positiveCount && negativeCount >= 2,
    isControversial: controversialCount > 0,
    emotionalIntensity,
  };
}

// 感情スコアをランキングに適用
export function calculateSentimentBoost(content: string): number {
  const sentiment = analyzeSentiment(content);
  let boost = 1.0;
  
  // ポジティブコンテンツは軽くブースト
  if (sentiment.isPositive) {
    boost *= 1.1 + sentiment.emotionalIntensity * 0.1;
  }
  
  // 強いネガティブはペナルティ（ただし議論を促すものは除く）
  if (sentiment.isNegative && !sentiment.isControversial) {
    boost *= 0.9;
  }
  
  // 論争的コンテンツは慎重に（エンゲージメントは高いが質は低い可能性）
  if (sentiment.isControversial) {
    boost *= 0.95;
  }
  
  return boost;
}


// ========================================
// ネットワーク中心性（PageRank風）
// ========================================
interface UserInfluence {
  userId: number;
  pageRank: number;
  inDegree: number;
  outDegree: number;
  betweenness: number;
}

const influenceCache = new Map<number, { data: UserInfluence; timestamp: number }>();
const INFLUENCE_CACHE_TTL = 600000; // 10分

export async function calculateUserInfluence(userId: number): Promise<UserInfluence> {
  const cached = influenceCache.get(userId);
  if (cached && Date.now() - cached.timestamp < INFLUENCE_CACHE_TTL) {
    return cached.data;
  }
  
  const db = await getDb();
  
  // フォロワー数（in-degree）
  const followersResult = db.exec(
    'SELECT COUNT(*) FROM follows WHERE following_id = ?',
    [userId]
  );
  const inDegree = followersResult.length > 0 ? followersResult[0].values[0][0] as number : 0;
  
  // フォロー数（out-degree）
  const followingResult = db.exec(
    'SELECT COUNT(*) FROM follows WHERE follower_id = ?',
    [userId]
  );
  const outDegree = followingResult.length > 0 ? followingResult[0].values[0][0] as number : 0;
  
  // 簡易PageRank（フォロワーの質を考慮）
  const qualityFollowersResult = db.exec(`
    SELECT COUNT(*) FROM follows f1
    JOIN follows f2 ON f1.follower_id = f2.following_id
    WHERE f1.following_id = ?
    GROUP BY f1.follower_id
    HAVING COUNT(*) >= 10
  `, [userId]);
  const qualityFollowers = qualityFollowersResult.length > 0 ? qualityFollowersResult[0].values.length : 0;
  
  // PageRank近似値
  const dampingFactor = 0.85;
  const baseRank = (1 - dampingFactor) / 1000; // 仮の総ユーザー数
  const pageRank = baseRank + dampingFactor * (inDegree * 0.01 + qualityFollowers * 0.05);
  
  // Betweenness近似（相互フォロー数で代用）
  const mutualResult = db.exec(`
    SELECT COUNT(*) FROM follows f1
    JOIN follows f2 ON f1.following_id = f2.follower_id AND f2.following_id = f1.follower_id
    WHERE f1.follower_id = ?
  `, [userId]);
  const betweenness = mutualResult.length > 0 ? (mutualResult[0].values[0][0] as number) * 0.1 : 0;
  
  const influence: UserInfluence = {
    userId,
    pageRank: Math.min(pageRank, 1),
    inDegree,
    outDegree,
    betweenness,
  };
  
  influenceCache.set(userId, { data: influence, timestamp: Date.now() });
  return influence;
}

// 影響力スコアをランキングに適用
export async function calculateInfluenceBoost(userId: number): Promise<number> {
  const influence = await calculateUserInfluence(userId);
  
  // PageRankベースのブースト（1.0 ~ 1.5）
  const pageRankBoost = 1 + influence.pageRank * 0.5;
  
  // フォロワー/フォロー比率ボーナス
  const ratio = influence.outDegree > 0 ? influence.inDegree / influence.outDegree : 1;
  const ratioBoost = ratio > 3 ? 1.1 : (ratio > 1.5 ? 1.05 : 1.0);
  
  return pageRankBoost * ratioBoost;
}


// ========================================
// エンゲージメント予測モデル
// ========================================
interface EngagementPrediction {
  predictedLikes: number;
  predictedComments: number;
  predictedRetweets: number;
  confidence: number;
  expectedVelocity: number;
}

export async function predictEngagement(post: PostWithUser): Promise<EngagementPrediction> {
  const db = await getDb();
  
  // ユーザーの過去の平均エンゲージメント
  const userStatsResult = db.exec(`
    SELECT 
      AVG(likes_count) as avg_likes,
      AVG(comments_count) as avg_comments,
      AVG(retweets_count) as avg_retweets,
      COUNT(*) as post_count
    FROM posts 
    WHERE user_id = ? AND created_at > datetime('now', '-30 days')
  `, [post.user_id]);
  
  let avgLikes = 5, avgComments = 1, avgRetweets = 1, postCount = 0;
  if (userStatsResult.length > 0 && userStatsResult[0].values.length > 0) {
    const row = userStatsResult[0].values[0];
    avgLikes = (row[0] as number) || 5;
    avgComments = (row[1] as number) || 1;
    avgRetweets = (row[2] as number) || 1;
    postCount = (row[3] as number) || 0;
  }
  
  // コンテンツ特徴量による調整
  const content = post.content || '';
  let contentMultiplier = 1.0;
  
  // メディアあり
  if (post.image_url) {
    contentMultiplier *= 1.5;
    if (/\.(mp4|webm|mov)$/i.test(post.image_url)) {
      contentMultiplier *= 1.3; // 動画はさらにブースト
    }
  }
  
  // 質問形式
  if (/[？?]/.test(content)) {
    contentMultiplier *= 1.2;
  }
  
  // 最適な長さ
  if (content.length >= 80 && content.length <= 200) {
    contentMultiplier *= 1.15;
  }
  
  // 時間帯による調整
  const hour = new Date().getHours();
  const peakHours = [7, 8, 12, 13, 18, 19, 20, 21, 22];
  const timeMultiplier = peakHours.includes(hour) ? 1.2 : 0.9;
  
  // 予測値計算
  const predictedLikes = Math.round(avgLikes * contentMultiplier * timeMultiplier);
  const predictedComments = Math.round(avgComments * contentMultiplier * timeMultiplier * 0.8);
  const predictedRetweets = Math.round(avgRetweets * contentMultiplier * timeMultiplier * 0.6);
  
  // 信頼度（投稿数が多いほど高い）
  const confidence = Math.min(postCount / 20, 1);
  
  // 期待速度（1時間あたり）
  const expectedVelocity = (predictedLikes + predictedComments * 2) / 4;
  
  return {
    predictedLikes,
    predictedComments,
    predictedRetweets,
    confidence,
    expectedVelocity,
  };
}

// 予測スコアをランキングに適用
export async function calculatePredictionBoost(post: PostWithUser): Promise<number> {
  const prediction = await predictEngagement(post);
  
  // 高い予測エンゲージメントはブースト
  const engagementBoost = 1 + Math.log1p(prediction.predictedLikes) * 0.05;
  
  // 信頼度で重み付け
  const confidenceWeight = 0.5 + prediction.confidence * 0.5;
  
  return 1 + (engagementBoost - 1) * confidenceWeight;
}


// ========================================
// コンテンツクラスタリング（TF-IDF風）
// ========================================
interface ContentCluster {
  clusterId: string;
  keywords: string[];
  postIds: number[];
  avgEngagement: number;
}

// 簡易トークナイザー
function tokenize(content: string): string[] {
  // 日本語と英語の単語を抽出
  const japaneseWords = content.match(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]{2,}/g) || [];
  const englishWords = content.toLowerCase().match(/[a-z]{3,}/g) || [];
  const hashtags = content.match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
  
  return [...japaneseWords, ...englishWords, ...hashtags];
}

// TF-IDF風のキーワード重要度計算
export function extractKeywords(content: string, topN = 5): string[] {
  const tokens = tokenize(content);
  const freq = new Map<string, number>();
  
  tokens.forEach(token => {
    freq.set(token, (freq.get(token) || 0) + 1);
  });
  
  // 頻度でソートして上位を返す
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word]) => word);
}

// コンテンツ類似度計算（Jaccard係数）
export function calculateContentSimilarity(content1: string, content2: string): number {
  const tokens1 = new Set(tokenize(content1));
  const tokens2 = new Set(tokenize(content2));
  
  if (tokens1.size === 0 || tokens2.size === 0) return 0;
  
  const intersection = new Set([...tokens1].filter(x => tokens2.has(x)));
  const union = new Set([...tokens1, ...tokens2]);
  
  return intersection.size / union.size;
}

// 投稿をクラスタリング
export function clusterPosts(posts: PostWithUser[], threshold = 0.3): ContentCluster[] {
  const clusters: ContentCluster[] = [];
  const assigned = new Set<number>();
  
  for (const post of posts) {
    if (assigned.has(post.id)) continue;
    
    const keywords = extractKeywords(post.content || '');
    const cluster: ContentCluster = {
      clusterId: `cluster_${post.id}`,
      keywords,
      postIds: [post.id],
      avgEngagement: (post.likes_count || 0) + (post.comments_count || 0) * 2,
    };
    
    assigned.add(post.id);
    
    // 類似投稿を同じクラスタに追加
    for (const otherPost of posts) {
      if (assigned.has(otherPost.id)) continue;
      
      const similarity = calculateContentSimilarity(post.content || '', otherPost.content || '');
      if (similarity >= threshold) {
        cluster.postIds.push(otherPost.id);
        cluster.avgEngagement += (otherPost.likes_count || 0) + (otherPost.comments_count || 0) * 2;
        assigned.add(otherPost.id);
      }
    }
    
    cluster.avgEngagement /= cluster.postIds.length;
    clusters.push(cluster);
  }
  
  return clusters;
}

// クラスタ内での相対スコア
export function calculateClusterBoost(post: PostWithUser, clusters: ContentCluster[]): number {
  const cluster = clusters.find(c => c.postIds.includes(post.id));
  if (!cluster || cluster.postIds.length <= 1) return 1.0;
  
  const postEngagement = (post.likes_count || 0) + (post.comments_count || 0) * 2;
  
  // クラスタ平均より高いエンゲージメントはブースト
  if (postEngagement > cluster.avgEngagement) {
    return 1 + Math.min((postEngagement / cluster.avgEngagement - 1) * 0.2, 0.3);
  }
  
  return 1.0;
}


// ========================================
// ユーザーセグメンテーション
// ========================================
export type UserSegment = 
  | 'power_user'      // ヘビーユーザー
  | 'creator'         // コンテンツクリエイター
  | 'engager'         // エンゲージャー（いいね・コメント多い）
  | 'lurker'          // 閲覧専門
  | 'new_user'        // 新規ユーザー
  | 'returning'       // 復帰ユーザー
  | 'casual';         // カジュアルユーザー

interface UserBehavior {
  segment: UserSegment;
  postsPerWeek: number;
  likesPerWeek: number;
  commentsPerWeek: number;
  avgSessionMinutes: number;
  preferredContentTypes: string[];
}

const behaviorCache = new Map<number, { data: UserBehavior; timestamp: number }>();
const BEHAVIOR_CACHE_TTL = 1800000; // 30分

export async function analyzeUserBehavior(userId: number): Promise<UserBehavior> {
  const cached = behaviorCache.get(userId);
  if (cached && Date.now() - cached.timestamp < BEHAVIOR_CACHE_TTL) {
    return cached.data;
  }
  
  const db = await getDb();
  
  // 過去7日間の活動
  const activityResult = db.exec(`
    SELECT 
      (SELECT COUNT(*) FROM posts WHERE user_id = ? AND created_at > datetime('now', '-7 days')) as posts,
      (SELECT COUNT(*) FROM likes WHERE user_id = ? AND created_at > datetime('now', '-7 days')) as likes,
      (SELECT COUNT(*) FROM comments WHERE user_id = ? AND created_at > datetime('now', '-7 days')) as comments
  `, [userId, userId, userId]);
  
  let postsPerWeek = 0, likesPerWeek = 0, commentsPerWeek = 0;
  if (activityResult.length > 0 && activityResult[0].values.length > 0) {
    const row = activityResult[0].values[0];
    postsPerWeek = (row[0] as number) || 0;
    likesPerWeek = (row[1] as number) || 0;
    commentsPerWeek = (row[2] as number) || 0;
  }
  
  // アカウント年齢
  const userResult = db.exec('SELECT created_at FROM users WHERE id = ?', [userId]);
  const accountAgeDays = userResult.length > 0 
    ? (Date.now() - parseDbDate(userResult[0].values[0][0] as string).getTime()) / (1000 * 60 * 60 * 24)
    : 0;
  
  // セグメント判定
  let segment: UserSegment;
  
  if (accountAgeDays < 7) {
    segment = 'new_user';
  } else if (postsPerWeek >= 10 && likesPerWeek >= 50) {
    segment = 'power_user';
  } else if (postsPerWeek >= 5) {
    segment = 'creator';
  } else if (likesPerWeek >= 30 || commentsPerWeek >= 10) {
    segment = 'engager';
  } else if (postsPerWeek === 0 && likesPerWeek < 5) {
    segment = 'lurker';
  } else {
    segment = 'casual';
  }
  
  // 好みのコンテンツタイプ
  const preferredResult = db.exec(`
    SELECT 
      CASE 
        WHEN p.image_url LIKE '%.mp4%' OR p.image_url LIKE '%.webm%' THEN 'video'
        WHEN p.image_url IS NOT NULL THEN 'image'
        WHEN LENGTH(p.content) > 200 THEN 'long_text'
        ELSE 'short_text'
      END as content_type,
      COUNT(*) as count
    FROM likes l
    JOIN posts p ON l.post_id = p.id
    WHERE l.user_id = ? AND l.created_at > datetime('now', '-30 days')
    GROUP BY content_type
    ORDER BY count DESC
    LIMIT 3
  `, [userId]);
  
  const preferredContentTypes = preferredResult.length > 0 
    ? preferredResult[0].values.map(row => row[0] as string)
    : ['short_text'];
  
  const behavior: UserBehavior = {
    segment,
    postsPerWeek,
    likesPerWeek,
    commentsPerWeek,
    avgSessionMinutes: 15, // デフォルト値
    preferredContentTypes,
  };
  
  behaviorCache.set(userId, { data: behavior, timestamp: Date.now() });
  return behavior;
}

// セグメントに基づくパーソナライズ
export async function getSegmentBasedBoosts(
  userId: number, 
  post: PostWithUser
): Promise<number> {
  const behavior = await analyzeUserBehavior(userId);
  let boost = 1.0;
  
  // コンテンツタイプマッチング
  const postType = post.image_url 
    ? (/\.(mp4|webm|mov)$/i.test(post.image_url) ? 'video' : 'image')
    : ((post.content?.length || 0) > 200 ? 'long_text' : 'short_text');
  
  if (behavior.preferredContentTypes.includes(postType)) {
    boost *= 1.15;
  }
  
  // セグメント別調整
  switch (behavior.segment) {
    case 'power_user':
      // パワーユーザーには多様なコンテンツを
      boost *= 1.0;
      break;
    case 'creator':
      // クリエイターには他のクリエイターの投稿を
      if ((post.likes_count || 0) > 10) {
        boost *= 1.1;
      }
      break;
    case 'engager':
      // エンゲージャーには会話が活発な投稿を
      if ((post.comments_count || 0) >= 3) {
        boost *= 1.2;
      }
      break;
    case 'lurker':
      // 閲覧専門には人気投稿を
      if ((post.likes_count || 0) >= 5) {
        boost *= 1.15;
      }
      break;
    case 'new_user':
      // 新規ユーザーには分かりやすいコンテンツを
      if (post.image_url) {
        boost *= 1.1;
      }
      break;
  }
  
  return boost;
}


// ========================================
// 統合スコアリング関数
// ========================================
export interface AdvancedScoreFactors {
  sentimentBoost: number;
  influenceBoost: number;
  predictionBoost: number;
  clusterBoost: number;
  segmentBoost: number;
  totalAdvancedBoost: number;
}

export async function calculateAdvancedBoosts(
  post: PostWithUser,
  currentUserId?: number,
  clusters?: ContentCluster[]
): Promise<AdvancedScoreFactors> {
  // 感情分析
  const sentimentBoost = calculateSentimentBoost(post.content || '');
  
  // 影響力スコア
  const influenceBoost = await calculateInfluenceBoost(post.user_id);
  
  // エンゲージメント予測
  const predictionBoost = await calculatePredictionBoost(post);
  
  // クラスタブースト
  const clusterBoost = clusters ? calculateClusterBoost(post, clusters) : 1.0;
  
  // セグメントブースト
  const segmentBoost = currentUserId 
    ? await getSegmentBasedBoosts(currentUserId, post)
    : 1.0;
  
  // 総合ブースト（各要素を重み付け）
  const totalAdvancedBoost = 
    sentimentBoost * 0.15 +
    influenceBoost * 0.25 +
    predictionBoost * 0.20 +
    clusterBoost * 0.15 +
    segmentBoost * 0.25;
  
  return {
    sentimentBoost,
    influenceBoost,
    predictionBoost,
    clusterBoost,
    segmentBoost,
    totalAdvancedBoost,
  };
}

// ========================================
// キャッシュクリア
// ========================================
export function clearAdvancedCaches(): void {
  influenceCache.clear();
  behaviorCache.clear();
}

// ========================================
// ユーティリティ：バッチ処理
// ========================================
export async function batchCalculateAdvancedBoosts(
  posts: PostWithUser[],
  currentUserId?: number
): Promise<Map<number, AdvancedScoreFactors>> {
  const clusters = clusterPosts(posts);
  const results = new Map<number, AdvancedScoreFactors>();
  
  // 並列処理（最大10件ずつ）
  const batchSize = 10;
  for (let i = 0; i < posts.length; i += batchSize) {
    const batch = posts.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(post => calculateAdvancedBoosts(post, currentUserId, clusters))
    );
    
    batch.forEach((post, index) => {
      results.set(post.id, batchResults[index]);
    });
  }
  
  return results;
}
