/**
 * タイムラインアルゴリズム型定義
 */

import { PostWithUser } from '../models/post';

export interface RankedPost extends PostWithUser {
  score: number;
  scoreBreakdown?: ScoreBreakdown;
  rankingMetadata?: RankingMetadata;
}

export interface ScoreBreakdown {
  engagement: number;
  timeDecay: number;
  relationship: number;
  content: number;
  trust: number;
  diversity: number;
  viral: number;
  exploration: number;
  context: number;
}

export interface RankingMetadata {
  isViral: boolean;
  isTrending: boolean;
  isExploration: boolean;
  engagementVelocity: number;
  predictedEngagement: number;
  topicCluster?: string;
}

export interface UserProfile {
  interactionHistory: Map<number, number>;
  topicPreferences: Map<string, number>;
  activeHours: number[];
  avgEngagementRate: number;
  followingIds: Set<number>;
  mutualIds: Set<number>;
}

export interface PostFeatures {
  engagement: number;
  timeDecay: number;
  content: number;
  trust: number;
  viral: number;
  velocity: number;
  acceleration: number;
}

export interface RankPostsOptions {
  includeBreakdown?: boolean;
  diversityEnabled?: boolean;
  seenPostIds?: Set<number>;
  context?: {
    isMobile?: boolean;
    isNightMode?: boolean;
  };
}
