/**
 * スコア計算関数
 */

import { PostWithUser } from '../models/post';
import { ALGORITHM_CONFIG } from './config';
import { parseDbDate } from "@/lib/utils/date";

// エンゲージメントスコア計算（Wilson Score + ベイズ推定）
export function calculateEngagementScore(post: PostWithUser): number {
  const { WEIGHTS } = ALGORITHM_CONFIG;
  
  const likes = (post.likes_count || 0) * WEIGHTS.LIKE;
  const comments = (post.comments_count || 0) * WEIGHTS.COMMENT;
  const retweets = (post.retweets_count || 0) * WEIGHTS.RETWEET;
  const views = Math.max(post.views_count || 1, 1);
  
  const weightedEngagement = likes + comments + retweets;
  const engagementRate = weightedEngagement / Math.sqrt(views);
  
  // Wilson Score（95%信頼区間の下限）
  const n = views;
  const p = Math.min(weightedEngagement / n, 1);
  const z = 1.96;
  const wilsonScore = n > 0 
    ? (p + z*z/(2*n) - z * Math.sqrt((p*(1-p) + z*z/(4*n))/n)) / (1 + z*z/n)
    : 0;
  
  // ベイズ推定
  const priorAlpha = 1;
  const priorBeta = 10;
  const bayesianScore = (weightedEngagement + priorAlpha) / (views + priorAlpha + priorBeta);
  
  const logEngagement = Math.log1p(weightedEngagement);
  return logEngagement * (1 + engagementRate * 0.5) * (1 + wilsonScore) * (1 + bayesianScore * 0.3);
}

// 時間減衰計算（動的調整版）
export function calculateTimeDecay(post: PostWithUser): number {
  const { TIME_DECAY, VIRAL } = ALGORITHM_CONFIG;
  
  const postTime = parseDbDate(post.created_at).getTime();
  const now = Date.now();
  const ageMinutes = (now - postTime) / (1000 * 60);
  const ageHours = ageMinutes / 60;
  
  // 超新鮮な投稿（指数関数的ブースト）
  if (ageMinutes <= TIME_DECAY.FRESH_BOOST_MINUTES) {
    const freshness = (TIME_DECAY.FRESH_BOOST_MINUTES - ageMinutes) / TIME_DECAY.FRESH_BOOST_MINUTES;
    return TIME_DECAY.FRESH_BOOST_MULTIPLIER * (1 + freshness * 0.8);
  }
  
  // ゴールデンアワー（最初の1時間）
  if (ageMinutes <= 60) {
    const goldenProgress = (60 - ageMinutes) / 60;
    return TIME_DECAY.GOLDEN_HOUR_BOOST * (0.8 + goldenProgress * 0.2);
  }
  
  // 基本減衰計算
  let decay = Math.pow(0.5, Math.pow(ageHours / TIME_DECAY.HALF_LIFE_HOURS, TIME_DECAY.RECENCY_EXPONENT));
  
  // バイラル投稿は減衰を遅くする
  const totalEngagement = (post.likes_count || 0) + (post.comments_count || 0) * 2;
  if (totalEngagement >= VIRAL.THRESHOLD_LIKES) {
    decay = Math.pow(decay, TIME_DECAY.VIRAL_DECAY_SLOWDOWN);
  }
  
  // 高品質投稿（コメント率が高い）も減衰を遅くする
  const commentRatio = (post.comments_count || 0) / Math.max(post.likes_count || 1, 1);
  if (commentRatio > 0.3) {
    decay = Math.pow(decay, TIME_DECAY.QUALITY_DECAY_SLOWDOWN);
  }
  
  // 古すぎる投稿
  if (ageHours > TIME_DECAY.MAX_AGE_HOURS) {
    return decay * 0.03;
  }
  
  return Math.max(decay, 0.005);
}


// コンテンツ品質スコア
export function calculateContentScore(post: PostWithUser): number {
  const { CONTENT, SPAM } = ALGORITHM_CONFIG;
  let score = 1.0;
  const content = post.content || '';
  const contentLength = content.length;
  
  if (post.image_url) {
    const isVideo = /\.(mp4|webm|mov|avi)$/i.test(post.image_url);
    const isGif = /\.gif$/i.test(post.image_url);
    score *= isVideo ? CONTENT.HAS_VIDEO : (isGif ? 1.5 : CONTENT.HAS_MEDIA);
  }
  
  if (post.quote_post_id || post.quoted_post) {
    score *= CONTENT.HAS_QUOTE;
  }
  
  if (contentLength >= 80 && contentLength <= 200) {
    score *= CONTENT.OPTIMAL_LENGTH;
  } else if (contentLength >= 100) {
    score *= CONTENT.LONG_TEXT;
  }
  
  if (/[？?]/.test(content) || /^(なぜ|どう|何|誰|いつ|どこ)/.test(content)) {
    score *= CONTENT.QUESTION_BOOST;
  }
  
  const emojiCount = (content.match(/[\u{1F300}-\u{1F9FF}]/gu) || []).length;
  if (emojiCount > 0 && emojiCount <= 5) {
    score *= CONTENT.HAS_EMOJI;
  }
  
  const hashtags = content.match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
  if (hashtags.length > 0 && hashtags.length <= 3) {
    score *= CONTENT.HAS_HASHTAG;
  } else if (hashtags.length > 5) {
    score *= SPAM.TOO_MANY_HASHTAGS;
  }
  
  const mentionCount = (content.match(/@[\w]+/g) || []).length;
  if (mentionCount > 5) {
    score *= SPAM.TOO_MANY_MENTIONS;
  }
  
  const linkCount = (content.match(/https?:\/\//g) || []).length;
  if (linkCount === 1) {
    score *= CONTENT.HAS_LINK;
  } else if (linkCount > 2) {
    score *= SPAM.LINK_SPAM_PENALTY;
  }
  
  const upperRatio = (content.match(/[A-Z]/g) || []).length / Math.max(contentLength, 1);
  if (upperRatio > 0.7 && contentLength > 20) {
    score *= SPAM.ALL_CAPS_PENALTY;
  }
  
  if (/(.)\1{4,}/.test(content)) {
    score *= SPAM.REPETITIVE_PENALTY;
  }
  
  return score;
}

// ユーザー信頼度スコア
export function calculateTrustScore(
  post: PostWithUser, 
  userCreatedAt?: string,
  userStats?: { followers_count: number; following_count: number }
): number {
  const { TRUST } = ALGORITHM_CONFIG;
  let score = 1.0;
  
  if (post.is_verified) {
    score *= TRUST.VERIFIED;
  }
  
  if (userCreatedAt) {
    const accountAgeDays = (Date.now() - parseDbDate(userCreatedAt).getTime()) / (1000 * 60 * 60 * 24);
    const ageBonus = Math.min(accountAgeDays * TRUST.ACCOUNT_AGE_DAYS, TRUST.MAX_AGE_BONUS);
    score += ageBonus;
    
    if (accountAgeDays < 7) {
      score *= 0.7;
    } else if (accountAgeDays < 30) {
      score *= 0.9;
    }
  }
  
  if (userStats) {
    const followers = userStats.followers_count || 0;
    const following = userStats.following_count || 1;
    const ratio = followers / following;
    if (ratio > 2 && followers > 100) {
      score *= TRUST.HIGH_FOLLOWER_RATIO;
    }
  }
  
  return score;
}

// バイラルスコア（リアルタイム検出強化版）
export function calculateViralScore(post: PostWithUser): number {
  const { VIRAL } = ALGORITHM_CONFIG;
  let score = 1.0;
  
  const likesCount = post.likes_count || 0;
  const commentsCount = post.comments_count || 0;
  const retweetsCount = post.retweets_count || 0;
  const viewsCount = post.views_count || 1;
  
  // 重み付きエンゲージメント
  const totalEngagement = likesCount + commentsCount * 2.5 + retweetsCount * 2;
  
  const postTime = parseDbDate(post.created_at).getTime();
  const now = Date.now();
  const ageMinutes = Math.max((now - postTime) / (1000 * 60), 0.5);
  const ageHours = ageMinutes / 60;
  
  // 速度（エンゲージメント/時間）
  const velocity = totalEngagement / Math.max(ageHours, 0.1);
  
  // 加速度（速度の変化率）
  const acceleration = ageMinutes < 60 
    ? velocity / Math.max(ageMinutes, 1) * 15 
    : velocity / Math.max(ageHours, 0.5);
  
  // 加加速度（ジャーク）- 急激な伸びを検出
  const jerk = ageMinutes < 30 ? acceleration / Math.max(ageMinutes, 1) * 5 : 0;
  
  // エンゲージメント率
  const engagementRate = totalEngagement / Math.max(viewsCount, 1);
  
  // 早期バイラル検出（10分以内）
  if (ageMinutes <= VIRAL.EARLY_VIRAL_WINDOW_MINUTES && totalEngagement >= 3) {
    score *= VIRAL.EARLY_VIRAL_BOOST;
  }
  
  // マイクロバイラル
  if (likesCount >= VIRAL.MICRO_VIRAL_THRESHOLD) {
    score *= VIRAL.MICRO_VIRAL_BOOST;
  }
  
  // 基本バイラル閾値
  if (likesCount >= VIRAL.THRESHOLD_LIKES) {
    score *= VIRAL.BOOST_MULTIPLIER;
  }
  
  // 速度ブースト
  if (velocity >= VIRAL.VELOCITY_THRESHOLD && ageMinutes <= VIRAL.VELOCITY_WINDOW_MINUTES * 3) {
    const velocityBoost = Math.min(1 + Math.log1p(velocity) * 0.4, VIRAL.VELOCITY_BOOST);
    score *= velocityBoost;
  }
  
  // 加速度ブースト
  if (acceleration > 0.5 && ageMinutes <= 120) {
    const accBoost = Math.min(1 + acceleration * 0.25, VIRAL.ACCELERATION_BOOST);
    score *= accBoost;
  }
  
  // ジャーク検出（急激な伸び）
  if (VIRAL.JERK_DETECTION && jerk > 1 && ageMinutes <= 30) {
    score *= Math.min(1 + jerk * 0.3, VIRAL.JERK_BOOST);
  }
  
  // エンゲージメント率ボーナス
  if (engagementRate > 0.1) {
    score *= 1 + Math.min(engagementRate, 0.5) * 0.5;
  }
  
  // 段階的バイラルブースト
  if (likesCount >= VIRAL.MEGA_VIRAL_THRESHOLD) {
    score *= VIRAL.MEGA_VIRAL_BOOST;
  } else if (likesCount >= VIRAL.SUPER_VIRAL_THRESHOLD) {
    score *= VIRAL.SUPER_VIRAL_BOOST;
  }
  
  return score;
}

// 探索スコア
export function calculateExplorationScore(post: PostWithUser, isNewUser: boolean): number {
  const { EXPLORATION } = ALGORITHM_CONFIG;
  let score = 1.0;
  
  if (isNewUser) {
    score *= EXPLORATION.NEW_USER_BOOST;
  }
  
  if (Math.random() < EXPLORATION.EPSILON) {
    score *= 1 + Math.random() * EXPLORATION.SERENDIPITY_FACTOR;
  }
  
  const totalEngagement = (post.likes_count || 0) + (post.comments_count || 0) + (post.retweets_count || 0);
  if (totalEngagement < 3) {
    const postAge = (Date.now() - parseDbDate(post.created_at).getTime()) / (1000 * 60);
    if (postAge < 60) {
      score *= EXPLORATION.COLD_START_BOOST;
    }
  }
  
  return score;
}

// コンテキストスコア（拡張版）
export function calculateContextScore(post: PostWithUser): number {
  const { TIME_OF_DAY, CONTEXT } = ALGORITHM_CONFIG;
  let score = 1.0;
  
  const now = new Date();
  const currentHour = now.getHours();
  const dayOfWeek = now.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const isFriday = dayOfWeek === 5;
  const isMonday = dayOfWeek === 1;
  
  // 朝のラッシュアワー
  if (TIME_OF_DAY.MORNING_RUSH.includes(currentHour)) {
    score *= TIME_OF_DAY.MORNING_RUSH_BOOST;
  }
  
  // ランチタイム
  if (TIME_OF_DAY.LUNCH_BREAK.includes(currentHour)) {
    score *= TIME_OF_DAY.LUNCH_BREAK_BOOST;
  }
  
  // 夜のプライムタイム
  if (TIME_OF_DAY.EVENING_PRIME.includes(currentHour)) {
    score *= TIME_OF_DAY.EVENING_PRIME_BOOST;
  }
  
  // 一般的なピーク時間
  if (TIME_OF_DAY.PEAK_HOURS.includes(currentHour)) {
    score *= TIME_OF_DAY.PEAK_BOOST;
  }
  
  // 深夜ペナルティ
  if (currentHour >= 0 && currentHour < 5) {
    score *= TIME_OF_DAY.LATE_NIGHT_PENALTY;
  }
  
  // 曜日による調整
  if (isWeekend) {
    score *= TIME_OF_DAY.WEEKEND_BOOST;
    score *= CONTEXT.WEEKEND_CASUAL;
  }
  if (isFriday) {
    score *= TIME_OF_DAY.FRIDAY_BOOST;
  }
  if (isMonday) {
    score *= TIME_OF_DAY.MONDAY_PENALTY;
  }
  
  // コンテンツタイプによる調整
  if (post.image_url) {
    const isVideo = /\.(mp4|webm|mov)$/i.test(post.image_url);
    if (isVideo) {
      // 夜はビデオが好まれる
      if (currentHour >= 19 || currentHour < 7) {
        score *= 1.15;
      }
    } else {
      // 画像は通勤時間に好まれる
      if (TIME_OF_DAY.MORNING_RUSH.includes(currentHour)) {
        score *= CONTEXT.COMMUTE_TIME_SHORT;
      }
    }
  }
  
  // 長文は仕事時間外に好まれる
  const contentLength = (post.content || '').length;
  if (contentLength > 200) {
    if (isWeekend || currentHour >= 19 || currentHour < 9) {
      score *= CONTEXT.DESKTOP_LONG_BOOST;
    }
  }
  
  // 季節調整（月による）
  if (CONTEXT.SEASONAL_ADJUST) {
    const month = now.getMonth();
    // 年末年始（12月、1月）
    if (month === 11 || month === 0) {
      score *= CONTEXT.HOLIDAY_BOOST;
    }
  }
  
  return score;
}

// 品質スコア計算（新規追加）
export function calculateQualityScore(post: PostWithUser): number {
  const { QUALITY, CONTENT } = ALGORITHM_CONFIG;
  let score = 1.0;
  
  const content = post.content || '';
  const likesCount = post.likes_count || 0;
  const commentsCount = post.comments_count || 0;
  const viewsCount = Math.max(post.views_count || 1, 1);
  
  // オリジナリティ（引用でない、リツイートでない）
  if (!post.quote_post_id && !post.quoted_post) {
    score *= 1 + QUALITY.ORIGINALITY_WEIGHT * 0.5;
  }
  
  // 深さ（コンテンツの長さと構造）
  if (content.length >= 100) {
    const depthBonus = Math.min(content.length / 280, 1) * QUALITY.DEPTH_WEIGHT;
    score *= 1 + depthBonus;
  }
  
  // エンゲージメント品質（コメント率）
  const commentRatio = commentsCount / Math.max(likesCount, 1);
  if (commentRatio > 0.2) {
    score *= 1 + Math.min(commentRatio, 1) * QUALITY.ENGAGEMENT_QUALITY_WEIGHT;
  }
  
  // プレゼンテーション（メディア、フォーマット）
  if (post.image_url) {
    score *= 1 + QUALITY.PRESENTATION_WEIGHT * 0.3;
  }
  
  // 教育的コンテンツの検出
  if (/解説|方法|やり方|コツ|ポイント|まとめ|how to|tips|guide/i.test(content)) {
    score *= CONTENT.EDUCATIONAL;
  }
  
  // ストーリー性の検出
  if (/実は|ついに|結局|最終的に|〜した話|〜だった/i.test(content)) {
    score *= CONTENT.STORYTELLING;
  }
  
  // ユーモアの検出
  if (/笑|www|ｗｗｗ|😂|🤣|草/i.test(content) && commentsCount > 0) {
    score *= CONTENT.HUMOR;
  }
  
  // 速報性の検出
  if (/速報|breaking|緊急|最新|今|たった今/i.test(content)) {
    const ageMinutes = (Date.now() - parseDbDate(post.created_at).getTime()) / (1000 * 60);
    if (ageMinutes < 60) {
      score *= CONTENT.BREAKING_NEWS;
    }
  }
  
  // 最低品質閾値
  const engagementRate = (likesCount + commentsCount * 2) / viewsCount;
  if (engagementRate < QUALITY.MIN_QUALITY_THRESHOLD * 0.01 && viewsCount > 100) {
    score *= 0.7; // 低品質ペナルティ
  }
  
  // 高品質ブースト
  if (engagementRate > 0.15 && likesCount >= 5) {
    score *= QUALITY.HIGH_QUALITY_BOOST;
  }
  
  return score;
}
