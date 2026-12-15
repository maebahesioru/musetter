import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireCSRF, verifyAccessToken } from '@/lib/middleware/auth';
import { sendTip } from '@/lib/models/wallet';
import { getDb } from '@/lib/db';
import { createNotification } from '@/lib/models/notification';
import { isBlockedBetween, canInteractWithPost } from '@/lib/privacy';
import { checkRateLimit } from '@/lib/rateLimit';

// チップ（投げ銭）
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // レート制限（1分あたり10回まで）
    const rateLimit = checkRateLimit(`tip:${auth.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'チップの送信回数が多すぎます。しばらく待ってから再試行してください。' }, { status: 429 });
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
    const { postId, amount, message } = body;

    if (!postId || !amount) {
      return NextResponse.json({ error: '投稿IDと金額は必須です' }, { status: 400 });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: '有効な金額を入力してください' }, { status: 400 });
    }
    if (!Number.isInteger(numericAmount)) {
      return NextResponse.json({ error: 'チップは整数で指定してください' }, { status: 400 });
    }
    const parsedAmount = numericAmount;
    const numericPostId = Number(postId);
    if (!Number.isInteger(numericPostId) || numericPostId <= 0) {
      return NextResponse.json({ error: '投稿IDが不正です' }, { status: 400 });
    }
    if (message !== undefined && message !== null && typeof message !== 'string') {
      return NextResponse.json({ error: 'メッセージは文字列で指定してください' }, { status: 400 });
    }
    const tipMessage = typeof message === 'string' ? message.trim().slice(0, 200) : undefined;

    // 投稿の所有者を取得
    const db = await getDb();
    const postResult = db.exec(
      `SELECT user_id FROM posts WHERE id = ?`,
      [numericPostId]
    );

    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: '投稿が見つかりません' }, { status: 404 });
    }

    const receiverId = postResult[0].values[0][0] as number;

    if (!(await canInteractWithPost(auth.userId, numericPostId))) {
      return NextResponse.json({ error: '投稿が見つかりません' }, { status: 404 });
    }

    if (await isBlockedBetween(auth.userId, receiverId)) {
      return NextResponse.json({ error: 'このユーザーにはチップを送れません' }, { status: 403 });
    }

    const result = await sendTip(auth.userId, receiverId, numericPostId, parsedAmount, tipMessage, idempotencyKey);

    if (result.conflict) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    // 通知を作成（冪等な再送では二重通知しない）
    if (!result.duplicate) {
      await createNotification(receiverId, auth.userId, 'tip', numericPostId, undefined, { data: { amount: parsedAmount } });
    }

    return NextResponse.json({ 
      message: `${parsedAmount}ムセコインをチップしました`,
      amount: parsedAmount,
      duplicate: result.duplicate === true
    });
  } catch (error) {
    console.error('Tip error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
