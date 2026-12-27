export type Reaction = "like" | "dislike" | "retweet" | "bookmark";
export type DmSetting = "everyone" | "following" | "none";
export type ReplySetting = "everyone" | "following" | "mentioned" | "none";
export type BetStatus = "active" | "settling" | "won" | "lost" | "refunded" | "expired";
export type BountyStatus = "open" | "claimed" | "delivered" | "completed" | "cancelled" | "expired";
export type ListingStatus = "active" | "processing" | "sold" | "cancelled";
export type TransferKind = "tip" | "transfer";
export type NotificationType =
  | "like"
  | "retweet"
  | "comment"
  | "reply"
  | "follow"
  | "mention"
  | "quote"
  | "gift"
  | "comment_like"
  | "comment_retweet"
  | "handle_sale"
  | "dm"
  | "bet_result"
  | "poll_ended"
  | "bounty"
  | TransferKind;
export type TransactionType =
  | "signup_bonus"
  | "daily_bonus"
  | "weekly_streak_bonus"
  | "first_post_bonus"
  | "first_like_bonus"
  | "viral_post_bonus"
  | "viral_50_bonus"
  | "viral_100_bonus"
  | "invite_bonus"
  | "post_reward"
  | "like_reward"
  | "retweet_reward"
  | "comment_reward"
  | "follow_reward"
  | "following_reward"
  | "bookmark_reward"
  | "share_reward"
  | "poll_created_reward"
  | "poll_vote_reward"
  | "profile_complete"
  | `${TransferKind}_${"sent" | "received"}`
  | "bet_placed"
  | "bet_won"
  | "bet_lost"
  | "bet_refund"
  | "bounty_escrow"
  | "bounty_topup"
  | "bounty_payout"
  | "bounty_refund"
  | "handle_purchase"
  | "handle_sale"
  | "ad_purchase"
  | "post_boost"
  | "bounty_boost_purchase"
  | "super_like_sent"
  | "gift_sent"
  | "gacha_purchase"
  | "gacha_prize"
  | "decor_gacha_purchase"
  | "subscription_purchase"
  | "subscription_renew"
  | "username_change_pass"
  | "admin_grant"
  | "admin_confiscate";

export interface Tables {
  users: {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    header_url: string | null;
    bio: string | null;
    email: string;
    email_hash: string | null;
    email_encrypted: string | null;
    password: string;
    email_verified: number;
    verification_token: string | null;
    created_at: string;
    location: string | null;
    website: string | null;
    birth_date: string | null;
    is_private: number;
    dm_setting: DmSetting;
    show_read_receipts: number;
    filter_low_quality: number;
    reset_token: string | null;
    reset_token_expiry: string | null;
    verification_token_expiry: string | null;
    totp_secret: string | null;
    totp_enabled: number;
    totp_secret_temp: string | null;
    backup_codes: string | null;
    backup_codes_temp: string | null;
    totp_last_used_step: number | null;
    is_admin: number;
    is_suspended: number;
    is_verified: number;
    invite_code: string | null;
    invited_by: number | null;
    invited_count: number;
    account_number: string | null;
    login_key_hash: string | null;
    login_key_issued_at: string | null;
    username_changed_at: string | null;
    username_change_count: number;
    language: string;
    is_ai: number;
    risk_label: string | null;
    badge_label: string | null;
    username_changes: string | null;
  };
  sessions: {
    id: number;
    user_id: number;
    refresh_token: string;
    device_info: string | null;
    ip_address: string | null;
    user_agent: string | null;
    expires_at: string;
    created_at: string;
    last_used_at: string;
  };
  posts: {
    id: number;
    user_id: number;
    content: string;
    image_url: string | null;
    likes_count: number;
    comments_count: number;
    views_count: number;
    created_at: string;
    scheduled_at: string | null;
    is_published: number;
    quote_post_id: number | null;
    reply_setting: ReplySetting;
    is_pinned: number;
    image_alt: string | null;
    retweets_count: number;
    silent_quote: number;
    dislikes_count: number;
    boosted_until: string | null;
    spam_score: number;
  };
  likes: {
    id: number;
    user_id: number;
    post_id: number;
    created_at: string;
  };
  comments: {
    id: number;
    user_id: number;
    post_id: number;
    content: string;
    created_at: string;
    likes_count: number;
    retweets_count: number;
    views_count: number;
    dislikes_count: number;
    image_url: string | null;
  };
  comment_likes: {
    id: number;
    comment_id: number;
    user_id: number;
    created_at: string;
  };
  comment_retweets: {
    id: number;
    comment_id: number;
    user_id: number;
    created_at: string;
  };
  comment_bookmarks: {
    id: number;
    comment_id: number;
    user_id: number;
    created_at: string;
  };
  comment_replies: {
    id: number;
    comment_id: number;
    user_id: number;
    content: string;
    likes_count: number;
    created_at: string;
    image_url: string | null;
  };
  retweets: {
    id: number;
    user_id: number;
    post_id: number;
    created_at: string;
  };
  bookmarks: {
    id: number;
    user_id: number;
    post_id: number;
    created_at: string;
    folder_id: number | null;
  };
  dislikes: {
    id: number;
    user_id: number;
    post_id: number;
    created_at: string;
  };
  comment_dislikes: {
    id: number;
    comment_id: number;
    user_id: number;
    created_at: string;
  };
  push_subscriptions: {
    id: number;
    user_id: number;
    endpoint: string;
    p256dh: string;
    auth: string;
    created_at: string;
  };
  polls: {
    id: number;
    post_id: number;
    duration_minutes: number;
    ends_at: string;
    created_at: string;
    notified_at: string | null;
  };
  poll_options: {
    id: number;
    poll_id: number;
    option_text: string;
    votes_count: number;
    created_at: string;
  };
  poll_votes: {
    id: number;
    poll_id: number;
    option_id: number;
    user_id: number;
    created_at: string;
  };
  audit_logs: {
    id: number;
    action: string;
    user_id: number | null;
    target_user_id: number | null;
    ip_address: string | null;
    user_agent: string | null;
    details: string | null;
    created_at: string;
  };
  login_history: {
    id: number;
    user_id: number;
    ip_address: string | null;
    user_agent: string | null;
    device_info: string | null;
    location: string | null;
    success: number;
    created_at: string;
  };
  lists: {
    id: number;
    user_id: number;
    name: string;
    description: string | null;
    is_private: number;
    cover_image_url: string | null;
    created_at: string;
  };
  list_members: {
    id: number;
    list_id: number;
    user_id: number;
    created_at: string;
  };
  list_followers: {
    id: number;
    list_id: number;
    user_id: number;
    created_at: string;
  };
  list_pins: {
    id: number;
    list_id: number;
    user_id: number;
    created_at: string;
  };
  conversations: {
    id: number;
    is_group: number;
    group_name: string | null;
    group_avatar_url: string | null;
    created_at: string;
    updated_at: string;
  };
  conversation_participants: {
    id: number;
    conversation_id: number;
    user_id: number;
    created_at: string;
    last_read_message_id: number;
  };
  messages: {
    id: number;
    conversation_id: number;
    sender_id: number;
    content: string;
    is_read: number;
    created_at: string;
    image_url: string | null;
  };
  message_reactions: {
    id: number;
    message_id: number;
    user_id: number;
    emoji: string;
    created_at: string;
  };
  follows: {
    id: number;
    follower_id: number;
    following_id: number;
    created_at: string;
  };
  notifications: {
    id: number;
    user_id: number;
    type: NotificationType;
    actor_id: number;
    post_id: number | null;
    comment_id: number | null;
    is_read: number;
    created_at: string;
    data: string | null;
  };
  notification_settings: {
    id: number;
    user_id: number;
    likes: number;
    retweets: number;
    replies: number;
    follows: number;
    mentions: number;
    comment_likes: number;
    comment_retweets: number;
    tips: number;
    quotes: number;
    gifts: number;
    handle_sales: number;
    transfers: number;
    dms: number;
    bet_results: number;
    poll_ended: number;
    created_at: string;
    updated_at: string;
  };
  follow_requests: {
    id: number;
    requester_id: number;
    target_id: number;
    status: string;
    created_at: string;
  };
  drafts: {
    id: number;
    user_id: number;
    content: string;
    image_url: string | null;
    created_at: string;
    updated_at: string;
  };
  user_blocks: {
    id: number;
    user_id: number;
    blocked_user_id: number;
    created_at: string;
  };
  user_mutes: {
    id: number;
    user_id: number;
    muted_user_id: number;
    created_at: string;
  };
  contacts: {
    id: number;
    email: string;
    category: string;
    subject: string;
    message: string;
    status: string;
    created_at: string;
  };
  reports: {
    id: number;
    reporter_id: number;
    reported_user_id: number | null;
    reported_post_id: number | null;
    reason: string;
    description: string | null;
    status: string;
    created_at: string;
  };
  search_history: {
    id: number;
    user_id: number;
    query: string;
    created_at: string;
  };
  hashtag_follows: {
    id: number;
    user_id: number;
    hashtag: string;
    created_at: string;
  };
  post_edit_history: {
    id: number;
    post_id: number;
    content: string;
    edited_at: string;
  };
  oauth_accounts: {
    id: number;
    user_id: number;
    provider: string;
    provider_user_id: string;
    provider_email: string | null;
    created_at: string;
  };
  user_verifications: {
    id: number;
    user_id: number;
    verification_type: string;
    verified_at: string;
    expires_at: string | null;
  };
  bookmark_folders: {
    id: number;
    user_id: number;
    name: string;
    created_at: string;
  };
  profile_views: {
    id: number;
    profile_user_id: number;
    viewer_user_id: number;
    viewed_at: string;
  };
  post_views: {
    id: number;
    post_id: number;
    viewer_user_id: number;
    viewed_at: string;
  };
  wallets: {
    id: number;
    user_id: number;
    balance: number;
    locked_balance: number;
    total_earned: number;
    total_spent: number;
    created_at: string;
    updated_at: string;
  };
  transactions: {
    id: number;
    user_id: number;
    type: TransactionType;
    amount: number;
    balance_after: number;
    description: string | null;
    related_user_id: number | null;
    related_post_id: number | null;
    created_at: string;
  };
  transfers: {
    id: number;
    sender_id: number;
    receiver_id: number;
    amount: number;
    message: string | null;
    created_at: string;
    fee: number;
  };
  daily_bonuses: {
    id: number;
    user_id: number;
    claimed_at: string;
    claimed_date: string;
    streak: number;
    amount: number;
  };
  tips: {
    id: number;
    sender_id: number;
    receiver_id: number;
    post_id: number | null;
    amount: number;
    message: string | null;
    created_at: string;
    fee: number;
  };
  coin_transfer_idempotency: {
    sender_id: number;
    idempotency_key: string;
    kind: TransferKind;
    receiver_id: number;
    amount: number;
    related_post_id: number | null;
    message: string | null;
    created_at: string;
  };
  idempotency_keys: {
    user_id: number;
    scope: string;
    idempotency_key: string;
    request_hash: string;
    response_status: number;
    response_json: string;
    created_at: string;
  };
  bets: {
    id: number;
    user_id: number;
    post_id: number;
    amount: number;
    target_likes: number;
    multiplier: number;
    status: BetStatus;
    payout: number;
    expires_at: string;
    settled_at: string | null;
    created_at: string;
  };
  bounties: {
    id: number;
    poster_id: number;
    claimant_id: number | null;
    title: string;
    description: string;
    reward: number;
    fee: number;
    status: BountyStatus;
    delivery_note: string | null;
    expires_at: string;
    featured_until: string | null;
    claimed_at: string | null;
    delivered_at: string | null;
    completed_at: string | null;
    created_at: string;
  };
  ads: {
    id: number;
    user_id: number;
    content: string;
    image_url: string | null;
    link_url: string | null;
    cost: number;
    impressions: number;
    clicks: number;
    status: string;
    starts_at: string;
    ends_at: string;
    created_at: string;
  };
  ad_clicks: {
    ad_id: number;
    user_id: number;
    clicked_date: string;
    created_at: string;
  };
  subscriptions: {
    id: number;
    user_id: number;
    type: string;
    starts_at: string;
    expires_at: string;
    auto_renew: number;
    created_at: string;
  };
  super_likes: {
    id: number;
    sender_id: number;
    receiver_id: number;
    post_id: number;
    amount: number;
    created_at: string;
  };
  shop_gifts: {
    id: number;
    sender_id: number;
    receiver_id: number;
    item_id: string;
    price: number;
    created_at: string;
  };
  handle_listings: {
    id: number;
    seller_id: number;
    username: string;
    price: number;
    description: string | null;
    status: ListingStatus;
    buyer_id: number | null;
    sold_at: string | null;
    created_at: string;
    updated_at: string;
  };
  ai_tokens: {
    id: number;
    user_id: number;
    token_hash: string;
    label: string | null;
    created_at: string;
    last_used_at: string | null;
    expires_at: string | null;
    revoked_at: string | null;
  };
  ai_token_claims: {
    id: number;
    user_id: number;
    code_hash: string;
    created_at: string;
    expires_at: string;
    used_at: string | null;
  };
  upload_files: {
    path: string;
    user_id: number;
    bytes: number;
    created_at: string;
  };
}

export type Cols<T extends keyof Tables, K extends keyof Tables[T] = keyof Tables[T]> = Pick<
  Tables[T],
  K
>;

export type Table = keyof Tables;
export type ColumnOf<T extends Table> = keyof Tables[T] & string;
