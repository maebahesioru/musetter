// 返信できる範囲の定義（PostModal / QuoteModal で共有）
export type ReplySetting = "everyone" | "following" | "mentioned";

export const REPLY_SETTING_VALUES: ReplySetting[] = ["everyone", "following", "mentioned"];

export const REPLY_SETTING_LABELS: Record<ReplySetting, string> = {
  everyone: "全員",
  following: "フォロー中",
  mentioned: "メンションしたユーザー",
};

export const REPLY_SETTING_OPTIONS: {
  value: ReplySetting;
  label: string;
  description: string;
}[] = [
  {
    value: "everyone",
    label: "全員",
    description: "すべてのユーザーが返信できます",
  },
  {
    value: "following",
    label: "フォロー中",
    description: "あなたがフォローしているユーザーだけが返信できます",
  },
  {
    value: "mentioned",
    label: "メンションしたユーザー",
    description: "この投稿でメンションしたユーザーだけが返信できます",
  },
];

