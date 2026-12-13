import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireCSRF, verifyAccessToken } from '@/lib/middleware/auth';
import { placeBet, getUserBets, settleBets } from '@/lib/models/wallet';
import { BET_CONFIG } from '@/lib/db/schema-economy';
import { canInteractWithPost } from '@/lib/privacy';
import { checkRateLimit } from '@/lib/rateLimit';

// ベットを作成
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // レート制限（1分あたり10回まで）
    const rateLimit = checkRateLimit(`bet:${auth.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'ベットの回数が多すぎます。しばらく待ってから再試行してください。' }, { status: 429 });
    }

    const body = await readJsonSafe(request);
    const { postId, amount, targetLikes, multiplier } = body;

    if (!postId || !amount || !targetLikes || !multiplier) {
      return NextResponse.json({ error: '必須パラメータが不足しています' }, { status: 400 });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: '有効な金額を入力してください' }, { status: 400 });
    }
    if (!Number.isInteger(numericAmount)) {
      return NextResponse.json({ error: 'ベット額は整数で指定してください' }, { status: 400 });
    }
    const parsedAmount = numericAmount;
    const numericPostId = Number(postId);
    if (!Number.isInteger(numericPostId) || numericPostId <= 0) {
      return NextResponse.json({ error: '投稿IDが不正です' }, { status: 400 });
    }

    if (!(await canInteractWithPost(auth.userId, numericPostId))) {
      return NextResponse.json({ error: '投稿が見つかりません' }, { status: 404 });
    }

    // ティアの検証
    const tier = BET_CONFIG.TIERS.find(t => t.likes === targetLikes && t.multiplier === multiplier);
    if (!tier) {
      return NextResponse.json({ error: '無効なベットティアです' }, { status: 400 });
    }

    const result = await placeBet(auth.userId, numericPostId, parsedAmount, targetLikes, multiplier);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ 
      message: `${parsedAmount}HMCをベットしました！目標: ${targetLikes}いいね`,
      bet: result.bet
    });
  } catch (error) {
    console.error('Bet error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// ベット履歴を取得
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || undefined;
    const action = searchParams.get('action');

    // 期限切れベットの自動精算（読み取り時にも走らせる）
    try {
      await settleBets();
    } catch (e) {
      console.error('Auto settle bets failed:', e);
    }

    // ベット精算（管理用）
    if (action === 'settle') {
      const { isAdmin } = await import('@/lib/admin');
      if (!(await isAdmin(auth.userId))) {
        return NextResponse.json({ error: '管理者権限が必要です' }, { status: 403 });
      }
      const result = await settleBets();
      return NextResponse.json({ 
        message: `${result.settled}件のベットを精算しました`,
        ...result
      });
    }

    // ベット設定を取得
    if (action === 'config') {
      return NextResponse.json({ config: BET_CONFIG });
    }

    const bets = await getUserBets(auth.userId, status);
    return NextResponse.json({ bets });
  } catch (error) {
    console.error('Get bets error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
