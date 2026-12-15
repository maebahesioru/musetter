import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken, requireCSRF } from '@/lib/middleware/auth';
import { getOrCreateWallet, refundSpentCoins, spendCoins } from '@/lib/models/wallet';
import { SHOP_CONFIG, SHOP_TRANSACTION_TYPES } from '@/lib/db/schema-economy';
import { checkRateLimit } from '@/lib/rateLimit';
import { acquireKeyedLock } from '@/lib/locks';
import { expireStaleBlueBadges } from '@/lib/models/verification';
import { checkIdempotency, storeIdempotentResult } from '@/lib/idempotency';

// サブスクリプション状態を取得
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const db = await getDb();
    
    // アクティブなサブスクリプションを取得
    const result = db.exec(`
      SELECT * FROM subscriptions 
      WHERE user_id = ? AND datetime(expires_at) > datetime('now')
      ORDER BY expires_at DESC
    `, [auth.userId]);

    const subscriptions: Record<string, any> = {};
    
    if (result.length > 0 && result[0].values.length > 0) {
      const columns = result[0].columns;
      result[0].values.forEach((row: any) => {
        const sub: any = {};
        columns.forEach((col: string, idx: number) => {
          sub[col] = row[idx];
        });
        subscriptions[sub.type] = sub;
      });
    }

    // 期限切れの認証バッジは自動的に外す（管理者付与は対象外）。
    // 判定条件は expireStaleBlueBadges に集約し、常駐タイマーと同一にした。
    if (!subscriptions["blue_badge"]) {
      await expireStaleBlueBadges();
    }
    // ウォレット残高も取得
    const wallet = await getOrCreateWallet(auth.userId);

    return NextResponse.json({
      subscriptions,
      balance: wallet.balance,
      items: SHOP_CONFIG,
    });
  } catch (error) {
    console.error('Shop GET error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// サブスクリプション購入
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // レート制限（1分あたり10回まで）
    const rateLimit = checkRateLimit(`shop:${auth.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: '購入処理の回数が多すぎます。しばらく待ってから再試行してください。' }, { status: 429 });
    }

    const body = await readJsonSafe(request);
    const { itemId } = body;

    // アイテムの検証
    const item = Object.values(SHOP_CONFIG).find((i: any) => i.id === itemId);
    if (!item || (item.kind !== 'subscription' && item.kind !== 'bundle')) {
      return NextResponse.json({ error: '無効なアイテムです' }, { status: 400 });
    }

    const db = await getDb();

    // 同一ユーザーの購入処理を直列化する（同時購入による二重課金・二重付与を防ぐ）
    const releasePurchaseLock = await acquireKeyedLock(`purchase:${auth.userId}`);
    try {
    // 冪等キー（AI経路と同scope）: 同内容の再送は結果リプレイ、異内容は409。
    // 人間書き込みは proxy で403だが、経路自体にも配線しておく。
    const idem = await checkIdempotency(request, auth.userId, 'shop_purchase', body,
      (message, status, code) => NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status }));
    if (idem.kind === 'response') return idem.response;

    // 付与するサブスクリプション種別（期間違いは subscription_type、バンドルは grants）
    const subTypes: string[] = item.kind === 'bundle' ? ((item as any).grants ?? []) : [((item as any).subscription_type ?? itemId)];

    // 残高確認と消費
    const wallet = await getOrCreateWallet(auth.userId);
    if (wallet.balance < item.price) {
      return NextResponse.json({ 
        error: `残高が不足しています（必要: ${item.price}コイン、残高: ${wallet.balance}コイン）` 
      }, { status: 400 });
    }

    // コインを消費（残高チェックは上の wallet.balance だけに頼らず、
    // 条件付き UPDATE の結果も必ず確認する＝同時購入で二重付与されるのを防ぐ）
    const spendResult = await spendCoins(
      auth.userId, 
      item.price, 
      SHOP_TRANSACTION_TYPES.SUBSCRIPTION_PURCHASE,
      `${item.name}購入（${item.duration_days}日間）`
    );
    if (!spendResult.success) {
      return NextResponse.json({ error: spendResult.error || '残高が不足しています' }, { status: 400 });
    }

    // サブスクリプションを作成（失敗したらコインを返す）。有効中なら期限を延長する
    let expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + item.duration_days);

    try {
      for (const subType of subTypes) {
        const existingResult = db.exec(`
          SELECT expires_at FROM subscriptions
          WHERE user_id = ? AND type = ? AND datetime(expires_at) > datetime('now')
          ORDER BY expires_at DESC LIMIT 1
        `, [auth.userId, subType]);
        const existingExpiresAt = existingResult.length > 0 && existingResult[0].values.length > 0
          ? String(existingResult[0].values[0][0]) : null;
        const subExpiresAt = existingExpiresAt ? new Date(existingExpiresAt) : new Date();
        subExpiresAt.setDate(subExpiresAt.getDate() + item.duration_days);
        if (existingExpiresAt) {
          db.run('UPDATE subscriptions SET expires_at = ?, starts_at = strftime(\'%Y-%m-%d %H:%M:%f\', \'now\') WHERE user_id = ? AND type = ? AND datetime(expires_at) > datetime(\'now\')',
            [subExpiresAt.toISOString(), auth.userId, subType]);
        } else {
          db.run('INSERT INTO subscriptions (user_id, type, starts_at, expires_at) VALUES (?, ?, strftime(\'%Y-%m-%d %H:%M:%f\', \'now\'), ?)',
            [auth.userId, subType, subExpiresAt.toISOString()]);
        }
        expiresAt = subExpiresAt;
        // バッジ系／プレミアムの場合、ユーザーテーブルも更新
        if (['blue_badge', 'badge_gold', 'badge_gray', 'badge_purple', 'premium'].includes(subType)) {
          db.run('UPDATE users SET is_verified = 1 WHERE id = ?', [auth.userId]);
        }
      }

      await saveDb();
    } catch (insertError) {
      console.error('Shop POST insert error:', insertError);
      let refundSucceeded = false;
      try {
        await refundSpentCoins(auth.userId, item.price, 'refund', `${item.name}購入失敗の返金`, undefined, undefined, { lockedAmount: spendResult.lockedSpent });
        refundSucceeded = true;
      } catch (refundError) {
        console.error('Shop POST refund error:', refundError);
      }
      return NextResponse.json({
        error: refundSucceeded
          ? '購入処理に失敗しました。コインは返金されました'
          : '購入処理に失敗しました。返金処理にも失敗したため、管理者にお問い合わせください',
      }, { status: 500 });
    }

    return await storeIdempotentResult(idem, auth.userId, 'shop_purchase', 200, {
      success: true,
      message: `${item.name}を購入しました！`,
      expiresAt: expiresAt.toISOString(),
    });
    } finally {
      releasePurchaseLock();
    }
  } catch (error) {
    console.error('Shop POST error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
