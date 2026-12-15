import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireCSRF, verifyAccessToken } from '@/lib/middleware/auth';
import { transferCoins } from '@/lib/models/wallet';
import { getDb } from '@/lib/db';
import { isBlockedBetween } from '@/lib/privacy';
import { checkRateLimit } from '@/lib/rateLimit';

// 送金
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // レート制限（1分あたり10回まで）
    const rateLimit = checkRateLimit(`transfer:${auth.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: '送金の回数が多すぎます。しばらく待ってから再試行してください。' }, { status: 429 });
    }

    const rawIdempotencyKey = request.headers.get('idempotency-key');
    let idempotencyKey: string | undefined;
    if (rawIdempotencyKey !== null) {
      const trimmedKey = rawIdempotencyKey.trim();
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(trimmedKey)) {
        return NextResponse.json({ error: 'Idempotency-Key は8〜128文字の英数字・ハイフン・アンダースコアで指定してください' }, { status: 400 });
      }
      idempotencyKey = trimmedKey;
    }

    const body = await readJsonSafe(request);
    const { receiverUsername, amount, message } = body;

    if (!receiverUsername || !amount) {
      return NextResponse.json({ error: '送金先と金額は必須です' }, { status: 400 });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: '有効な金額を入力してください' }, { status: 400 });
    }
    if (!Number.isInteger(numericAmount)) {
      return NextResponse.json({ error: '金額は整数で指定してください' }, { status: 400 });
    }
    const parsedAmount = numericAmount;
    if (typeof receiverUsername !== 'string' || !receiverUsername.trim()) {
      return NextResponse.json({ error: '送金先が不正です' }, { status: 400 });
    }
    const targetUsername = receiverUsername.trim().replace(/^@+/, '').slice(0, 50);
    if (!targetUsername) {
      return NextResponse.json({ error: '送金先が不正です' }, { status: 400 });
    }
    if (message !== undefined && message !== null && typeof message !== 'string') {
      return NextResponse.json({ error: 'メッセージは文字列で指定してください' }, { status: 400 });
    }
    const transferMessage = typeof message === 'string' ? message.trim().slice(0, 200) : undefined;

    // 受取人のユーザーIDを取得
    const db = await getDb();
    const receiverResult = db.exec(
      `SELECT id FROM users WHERE username = ?`,
      [targetUsername]
    );

    if (receiverResult.length === 0 || receiverResult[0].values.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }

    const receiverId = receiverResult[0].values[0][0] as number;

    if (await isBlockedBetween(auth.userId, receiverId)) {
      return NextResponse.json({ error: 'このユーザーには送金できません' }, { status: 403 });
    }

    const result = await transferCoins(auth.userId, receiverId, parsedAmount, transferMessage, idempotencyKey);

    if (result.conflict) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    if (!result.duplicate) {
      const { createNotification } = await import('@/lib/models/notification');
      await createNotification(receiverId, auth.userId, 'transfer', undefined, undefined,
        { data: { amount: parsedAmount, message: transferMessage ?? null } });
    }

    return NextResponse.json({ 
      message: `${parsedAmount}ムセコインを送金しました`,
      amount: parsedAmount,
      duplicate: result.duplicate === true
    });
  } catch (error) {
    console.error('Transfer error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
