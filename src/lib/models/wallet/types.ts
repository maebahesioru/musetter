/**
 * ウォレット型定義
 */

export interface Wallet {
  id: number;
  user_id: number;
  balance: number;
  locked_balance?: number; // 送金・チップ・ベット不可（自己発行分）。ショップ・広告では使用可
  total_earned: number;
  total_spent: number;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: number;
  user_id: number;
  type: string;
  amount: number;
  balance_after: number;
  description: string | null;
  related_user_id: number | null;
  related_post_id: number | null;
  created_at: string;
}

export interface Bet {
  id: number;
  user_id: number;
  post_id: number;
  amount: number;
  target_likes: number;
  multiplier: number;
  status: 'active' | 'won' | 'lost' | 'expired';
  payout: number;
  expires_at: string;
  settled_at: string | null;
  created_at: string;
}

export interface WalletRanking extends Wallet {
  username: string;
  display_name: string;
  avatar_url: string;
}

export interface BetWithDetails extends Bet {
  post_content: string | null;
  post_likes: number | null;
  username: string | null;
}
