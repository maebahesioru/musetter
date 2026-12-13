/**
 * タイムラインアルゴリズム設定（Ultra Advanced Edition）
 */

// アルゴリズム設定（超高度版 v2）
export const ALGORITHM_CONFIG = {
  // エンゲージメント重み（精密調整済み）
  WEIGHTS: {
    LIKE: 1.0,
    COMMENT: 5.0,        // コメントの価値を上げる
    RETWEET: 3.5,
    VIEW: 0.003,
    BOOKMARK: 4.0,       // ブックマークは高品質の指標
    REPLY: 4.5,          // 返信は深いエンゲージメント
    QUOTE: 3.0,
    DWELL_TIME: 0.15,
    // 新規追加
    SHARE: 4.0,
    CLICK_THROUGH: 2.0,
    PROFILE_VISIT: 1.5,
  },
  
  // 時間減衰パラメータ（動的調整対応）
  TIME_DECAY: {
    HALF_LIFE_HOURS: 3,  // より短く（新鮮さ重視）
    MAX_AGE_HOURS: 48,   // 古い投稿は早めにフェードアウト
    FRESH_BOOST_MINUTES: 20,
    FRESH_BOOST_MULTIPLIER: 2.5,
    GOLDEN_HOUR_BOOST: 2.0,
    RECENCY_EXPONENT: 1.8,
    // 新規追加
    VIRAL_DECAY_SLOWDOWN: 0.5, // バイラル投稿は減衰を遅く
    QUALITY_DECAY_SLOWDOWN: 0.7, // 高品質投稿も減衰を遅く
  },
  
  // ユーザー関係性（ソーシャルグラフ深層分析）
  RELATIONSHIP: {
    FOLLOWING: 3.0,
    MUTUAL_FOLLOW: 5.0,      // 相互フォローを強化
    INTERACTED: 2.5,
    FREQUENT_INTERACT: 5.0,  // 頻繁なやり取りを重視
    REPLIED_TO_ME: 4.0,
    I_REPLIED_TO: 3.0,
    MENTIONED_ME: 3.5,
    SAME_COMMUNITY: 2.5,
    SECOND_DEGREE: 1.8,      // 2次つながりを強化
    INFLUENCE_SCORE: 0.8,
    // 新規追加
    THIRD_DEGREE: 1.2,       // 3次つながり
    SHARED_INTERESTS: 2.0,   // 共通の興味
    CONVERSATION_DEPTH: 1.5, // 会話の深さ
    RECENT_INTERACTION_BOOST: 1.3, // 最近のやり取り
  },

  // コンテンツ品質（深層分析）
  CONTENT: {
    HAS_MEDIA: 1.5,
    HAS_VIDEO: 2.0,          // 動画をさらに重視
    HAS_POLL: 1.8,           // 投票は参加型
    HAS_QUOTE: 1.4,
    LONG_TEXT: 1.2,
    OPTIMAL_LENGTH: 1.35,    // 最適な長さをさらに重視
    HAS_HASHTAG: 1.08,
    HAS_LINK: 0.9,           // リンクのペナルティを軽減
    HAS_EMOJI: 1.08,
    QUESTION_BOOST: 1.5,     // 質問を強化
    THREAD_BOOST: 1.6,       // スレッドを強化
    ORIGINAL_CONTENT: 1.3,
    // 新規追加
    HAS_MULTIPLE_MEDIA: 1.7, // 複数メディア
    STORYTELLING: 1.4,       // ストーリー性
    EDUCATIONAL: 1.3,        // 教育的コンテンツ
    HUMOR: 1.25,             // ユーモア
    BREAKING_NEWS: 2.0,      // 速報性
    EXCLUSIVE: 1.5,          // 独占情報
  },

  // ユーザー信頼度（多層評価）
  TRUST: {
    VERIFIED: 1.8,
    ACCOUNT_AGE_DAYS: 0.02,
    MAX_AGE_BONUS: 1.0,
    HIGH_FOLLOWER_RATIO: 1.4,
    ACTIVE_USER: 1.5,
    QUALITY_POSTER: 1.8,     // 高品質投稿者を強化
    LOW_SPAM_SCORE: 1.3,
    ENGAGEMENT_RATE_BONUS: 0.4,
    // 新規追加
    CONSISTENT_POSTER: 1.2,  // 継続的な投稿者
    COMMUNITY_LEADER: 1.6,   // コミュニティリーダー
    EXPERT_IN_TOPIC: 1.5,    // トピックの専門家
    POSITIVE_HISTORY: 1.2,   // ポジティブな履歴
  },
  
  // 多様性制御（高度なMMR）
  DIVERSITY: {
    SAME_USER_PENALTY: 0.3,  // より強いペナルティ
    MAX_CONSECUTIVE: 2,
    TOPIC_DIVERSITY: true,
    LAMBDA: 0.65,            // 多様性をより重視
    MIN_TOPIC_DISTANCE: 0.35,
    USER_VARIETY_BONUS: 1.3,
    // 新規追加
    CONTENT_TYPE_DIVERSITY: true,
    SENTIMENT_DIVERSITY: true,
    SOURCE_DIVERSITY: true,
    MAX_SAME_TOPIC: 3,
    FRESHNESS_DIVERSITY: true,
  },
  
  // バイラル検出（リアルタイム分析）
  VIRAL: {
    THRESHOLD_LIKES: 5,      // より低い閾値で早期検出
    BOOST_MULTIPLIER: 2.0,
    VELOCITY_WINDOW_MINUTES: 20, // より短いウィンドウ
    VELOCITY_THRESHOLD: 2,
    VELOCITY_BOOST: 3.0,
    ACCELERATION_BOOST: 4.0,  // 加速度をより重視
    SUPER_VIRAL_THRESHOLD: 30,
    SUPER_VIRAL_BOOST: 3.5,
    MEGA_VIRAL_THRESHOLD: 100,
    MEGA_VIRAL_BOOST: 5.0,
    // 新規追加
    MICRO_VIRAL_THRESHOLD: 10,
    MICRO_VIRAL_BOOST: 1.5,
    JERK_DETECTION: true,     // 加加速度検出
    JERK_BOOST: 2.0,
    EARLY_VIRAL_WINDOW_MINUTES: 10,
    EARLY_VIRAL_BOOST: 2.5,
  },
  
  // 閲覧済みペナルティ（スマート減衰）
  SEEN: {
    PENALTY: 0.15,           // より強いペナルティ
    INTERACTED_PENALTY: 0.03,
    PARTIAL_VIEW_PENALTY: 0.3,
    SCROLL_PAST_PENALTY: 0.1,
    TIME_DECAY_SEEN: 0.15,
    // 新規追加
    HOURS_UNTIL_RECOVERY: 24, // 24時間後に回復開始
    RECOVERY_RATE: 0.1,       // 回復率
    VIRAL_SEEN_EXCEPTION: 0.5, // バイラルは例外
  },
  
  // ミラー投稿（転載は大幅にペナルティ）
  MIRROR: {
    PENALTY: 0.03,           // 転載は大幅ペナルティ（3%）
    QUALITY_MIRROR_BOOST: 0.15, // 高品質でも15%
    VERIFIED_MIRROR_BOOST: 0.25, // 認証済みでも25%
    FRESH_ORIGINAL_BOOST: 3.0,  // 新鮮なオリジナル投稿を大幅ブースト
  },
  
  // スパム検出（高精度）
  SPAM: {
    TOO_MANY_HASHTAGS: 0.2,
    TOO_MANY_MENTIONS: 0.3,
    ALL_CAPS_PENALTY: 0.5,
    REPETITIVE_PENALTY: 0.15,
    LINK_SPAM_PENALTY: 0.2,
    BOT_LIKE_PENALTY: 0.3,
    // 新規追加
    SUSPICIOUS_PATTERN_PENALTY: 0.4,
    RAPID_POSTING_PENALTY: 0.5,
    DUPLICATE_CONTENT_PENALTY: 0.1,
    LOW_QUALITY_MEDIA_PENALTY: 0.7,
  },
  
  // 時間帯最適化（詳細）
  TIME_OF_DAY: {
    PEAK_HOURS: [7, 8, 12, 13, 18, 19, 20, 21, 22, 23],
    PEAK_BOOST: 1.2,
    LATE_NIGHT_PENALTY: 0.85,
    WEEKEND_BOOST: 1.15,
    // 新規追加
    MORNING_RUSH: [7, 8, 9],
    MORNING_RUSH_BOOST: 1.25,
    LUNCH_BREAK: [12, 13],
    LUNCH_BREAK_BOOST: 1.3,
    EVENING_PRIME: [19, 20, 21, 22],
    EVENING_PRIME_BOOST: 1.35,
    MONDAY_PENALTY: 0.95,
    FRIDAY_BOOST: 1.1,
  },
  
  // 探索と活用（強化学習風）
  EXPLORATION: {
    EPSILON: 0.12,           // 探索率を上げる
    NEW_USER_BOOST: 1.8,
    COLD_START_BOOST: 1.5,
    SERENDIPITY_FACTOR: 0.2,
    // 新規追加
    DECAY_EPSILON: 0.98,     // 探索率の減衰
    MIN_EPSILON: 0.05,
    UCB_CONSTANT: 1.5,       // UCB探索定数
    THOMPSON_SAMPLING: true,
    NOVELTY_BONUS: 1.3,
    SURPRISE_FACTOR: 1.2,
  },
  
  // コンテキスト認識（拡張）
  CONTEXT: {
    MOBILE_MEDIA_BOOST: 1.25,
    DESKTOP_LONG_BOOST: 1.15,
    NIGHT_MODE_CALM: 0.85,
    // 新規追加
    COMMUTE_TIME_SHORT: 1.2,
    WORK_HOURS_PROFESSIONAL: 1.1,
    WEEKEND_CASUAL: 1.15,
    HOLIDAY_BOOST: 1.2,
    WEATHER_AWARE: true,
    SEASONAL_ADJUST: true,
  },
  
  // 新規：リアルタイム学習
  LEARNING: {
    ENABLED: true,
    LEARNING_RATE: 0.01,
    MOMENTUM: 0.9,
    FEEDBACK_WEIGHT: 0.3,
    IMPLICIT_SIGNAL_WEIGHT: 0.2,
    EXPLICIT_SIGNAL_WEIGHT: 0.5,
    DECAY_FACTOR: 0.99,
    MIN_SAMPLES: 10,
  },
  
  // 新規：エンゲージメント予測
  PREDICTION: {
    ENABLED: true,
    CONFIDENCE_THRESHOLD: 0.6,
    HIGH_CONFIDENCE_BOOST: 1.3,
    LOW_CONFIDENCE_PENALTY: 0.9,
    PREDICTION_HORIZON_HOURS: 4,
    FEATURE_IMPORTANCE: {
      USER_HISTORY: 0.3,
      CONTENT_FEATURES: 0.25,
      TEMPORAL: 0.15,
      SOCIAL: 0.2,
      CONTEXTUAL: 0.1,
    },
  },
  
  // 新規：品質スコア
  QUALITY: {
    MIN_QUALITY_THRESHOLD: 0.3,
    HIGH_QUALITY_BOOST: 1.5,
    PREMIUM_CONTENT_BOOST: 1.8,
    ORIGINALITY_WEIGHT: 0.3,
    DEPTH_WEIGHT: 0.25,
    ENGAGEMENT_QUALITY_WEIGHT: 0.25,
    PRESENTATION_WEIGHT: 0.2,
  },
};

export function updateAlgorithmConfig(updates: Partial<typeof ALGORITHM_CONFIG>): void {
  Object.assign(ALGORITHM_CONFIG, updates);
}
