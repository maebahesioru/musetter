/**
 * Feed型定義
 */

export interface PollOption {
    id: number;
    option_text: string;
    votes_count: number;
}

export interface Poll {
    id: number;
    post_id: number;
    duration_minutes: number;
    ends_at: string;
    options: PollOption[];
    total_votes: number;
    has_voted: boolean;
    user_vote_option_id?: number;
}

export interface QuotedPost {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    content: string;
    created_at: string;
}

export interface Post {
    id: number;
    user_id: number;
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
    content: string;
    image_url: string | null; image_alt?: string | null;
    poll?: Poll | null;
    quoted_post?: QuotedPost | null;
    created_at: string;
    likes_count: number;
    dislikes_count: number;
    comments_count: number;
    views_count: number;
    retweets_count: number;
    is_pinned?: number;
    isLiked?: boolean;
    isDisliked?: boolean;
    isBookmarked?: boolean;
    isRetweeted?: boolean;
    reposted_by_user_id?: number;
    reposted_by_username?: string;
    reposted_by_display_name?: string;
    reposted_at?: string;
}

export interface Ad {
    id: number;
    user_id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    content: string;
    image_url: string | null; image_alt?: string | null;
    link_url: string | null;
}

export type AlgorithmType = "unified" | "chronological";
export type TabType = "foryou" | "following";
