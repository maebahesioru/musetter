import type { Poll } from "./models/poll";
import type { QuotedPost } from "./models/post";

export type OGPData = { url: string } & Record<
  "title" | "description" | "image" | "siteName" | "favicon",
  string | null
>;
export type Trend = { id?: number; category: string; title: string; posts: string | null };
export type Author = { username: string; display_name: string; avatar_url: string | null };
export type Post = Author &
  Record<"id" | "likes_count" | "comments_count" | "views_count" | "retweets_count", number> & {
    content: string;
    image_url: string | null;
    created_at: string;
    user_id?: number;
    image_alt?: string | null;
    poll?: Poll | null;
    quoted_post?: QuotedPost | null;
    is_verified?: number;
    is_pinned?: number;
    reposted_by_user_id?: number;
    reposted_by_display_name?: string;
  } & Partial<
    Record<
      "name_color" | "avatar_frame" | "badge_color" | "title" | "post_card" | "boosted_until",
      string | null
    >
  >;
