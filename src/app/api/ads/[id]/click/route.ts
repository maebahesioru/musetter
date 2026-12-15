import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDbSoon } from '@/lib/db';
import { getClientIp } from '@/lib/middleware/auth';
import { checkRateLimit } from '@/lib/rateLimit';

// 広告クリックをカウントする。
//
// 以前は adId の NaN チェックだけして無条件に clicks を加算していたため、
// 同じ広告を連打するだけでいくらでも水増しできた（掲載主に請求する指標が信用できない）。
// 現在は「存在する広告」「掲載中（status='active' かつ期限内）」だけを対象にし、
// 同一 IP × 同一広告は 24 時間に 1 回しか数えない。

const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEDUPE_MAX_ENTRIES = 5000;
const clickSeen = new Map<string, number>();

/** 既に計測済みなら true。未計測なら記録して false を返す。 */
function isDuplicateClick(key: string): boolean {
  const now = Date.now();
  const prev = clickSeen.get(key);
  if (prev !== undefined && now - prev < DEDUPE_WINDOW_MS) {
    return true;
  }

  // 期限切れを捨てる。それでも溢れる場合は挿入順（=古い順）に間引く
  if (clickSeen.size >= DEDUPE_MAX_ENTRIES) {
    for (const [k, t] of clickSeen) {
      if (now - t >= DEDUPE_WINDOW_MS) clickSeen.delete(k);
    }
    while (clickSeen.size >= DEDUPE_MAX_ENTRIES) {
      const oldest = clickSeen.keys().next().value;
      if (oldest === undefined) break;
      clickSeen.delete(oldest);
    }
  }

  clickSeen.set(key, now);
  return false;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const adId = Number(id);

    if (!Number.isInteger(adId) || adId <= 0) {
      return NextResponse.json({ error: 'Invalid ad ID' }, { status: 400 });
    }

    const ip = getClientIp(request);
    const limited = checkRateLimit(`adclick:${ip}`, { windowMs: 60 * 1000, maxRequests: 60 });
    if (!limited.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const db = await getDb();

    // 実在し、かつ掲載中の広告だけを数える（終了済み・停止中の水増しを防ぐ）
    const found = db.exec(
      "SELECT id FROM ads WHERE id = ? AND status = 'active' AND (ends_at IS NULL OR datetime(ends_at) > datetime('now')) AND (starts_at IS NULL OR datetime(starts_at) <= datetime('now'))",
      [adId]
    );
    if (found.length === 0 || found[0].values.length === 0) {
      return NextResponse.json({ success: true, counted: false });
    }

    if (isDuplicateClick(`${adId}:${ip}`)) {
      // 重複でもクライアント側をエラーにしない（遷移はそのまま行う）
      return NextResponse.json({ success: true, counted: false });
    }

    db.run('UPDATE ads SET clicks = clicks + 1 WHERE id = ?', [adId]);
    void saveDbSoon();

    return NextResponse.json({ success: true, counted: true });
  } catch (error) {
    console.error('Error tracking ad click:', error);
    return NextResponse.json({ error: 'Failed to track click' }, { status: 500 });
  }
}

