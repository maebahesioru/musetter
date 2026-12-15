import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireCSRF, verifyAccessToken } from '@/lib/middleware/auth';
import { getOrCreateWallet, getTransactions, claimDailyBonus, getWalletRanking, hasDailyBonusClaimed } from '@/lib/models/wallet';
import { COIN_REWARDS } from '@/lib/db/schema-economy';
import { parseBoundedInt } from "@/lib/queryParams";
import { checkRateLimit } from '@/lib/rateLimit';

// ウォレット情報取得
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');

    if (action === 'ranking') {
      const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '10') || 10, 1), 100);
      const offset = parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000);
      const ranking = await getWalletRanking(limit, offset);
      return NextResponse.json({ ranking });
    }

    if (action === 'transactions') {
      const limit = parseBoundedInt(searchParams.get('limit'), 50, 1, 100);
      const offset = parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000);
      const transactions = await getTransactions(auth.userId, limit, offset);
      return NextResponse.json({ transactions });
    }

    const wallet = await getOrCreateWallet(auth.userId);
    const dailyBonusClaimed = await hasDailyBonusClaimed(auth.userId);
    return NextResponse.json({ 
      wallet,
      rewards: COIN_REWARDS,
      dailyBonusClaimed
    });
  } catch (error) {
    console.error('Wallet GET error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// デイリーボーナス取得
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // レート制限（1分あたり20回まで）
    const rateLimit = checkRateLimit(`wallet:${auth.userId}`, { windowMs: 60 * 1000, maxRequests: 20 });
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'ウォレット操作の回数が多すぎます。しばらく待ってから再試行してください。' }, { status: 429 });
    }

    const body = await readJsonSafe(request);
    const { action } = body;

    if (action === 'daily_bonus') {
      const result = await claimDailyBonus(auth.userId);
      if (!result.success) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ 
        message: 'デイリーボーナスを受け取りました',
        amount: result.amount,
        streak: result.streak
      });
    }

    return NextResponse.json({ error: '無効なアクション' }, { status: 400 });
  } catch (error) {
    console.error('Wallet POST error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
