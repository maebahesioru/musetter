/**
 * タイムラインアルゴリズム - メインエクスポート
 */

// 設定
export { ALGORITHM_CONFIG, updateAlgorithmConfig } from './config';

// 型定義
export type { 
  RankedPost, 
  ScoreBreakdown, 
  RankingMetadata, 
  UserProfile, 
  PostFeatures,
  RankPostsOptions 
} from './types';

// スコア計算
export {
  calculateEngagementScore,
  calculateTimeDecay,
  calculateContentScore,
  calculateTrustScore,
  calculateViralScore,
  calculateExplorationScore,
  calculateContextScore,
  calculateQualityScore,
} from './scoring';

// プロファイル・関係性
export {
  buildUserProfile,
  calculateRelationshipScores,
  getInteractedPostIds,
  calculateTopicSimilarity,
  clearProfileCache,
} from './profile';

// 多様性
export { applyMMRDiversity } from './diversity';

// ランキング関数
export {
  rankPosts,
  generatePersonalizedFeed,
  getTrendingPosts,
  getRecommendedPosts,
  getSimilarUsersPosts,
  getForYouFeed,
  detectRisingPosts,
  detectHotTopics,
  clearAlgorithmCache,
  // 統合アルゴリズム
  getUnifiedFeed,
} from './ranking';

export type { UnifiedFeedOptions } from './ranking';

// 高度な機能
export {
  // 感情分析
  analyzeSentiment,
  calculateSentimentBoost,
  // ネットワーク中心性
  calculateUserInfluence,
  calculateInfluenceBoost,
  // エンゲージメント予測
  predictEngagement,
  calculatePredictionBoost,
  // コンテンツクラスタリング
  extractKeywords,
  calculateContentSimilarity,
  clusterPosts,
  calculateClusterBoost,
  // ユーザーセグメンテーション
  analyzeUserBehavior,
  getSegmentBasedBoosts,
  // 統合スコアリング
  calculateAdvancedBoosts,
  batchCalculateAdvancedBoosts,
  clearAdvancedCaches,
} from './advanced';

export type { UserSegment } from './advanced';
