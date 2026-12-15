import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

import { getTrendsCache, setTrendsCache } from '@/lib/trendsCache';
import { parseBoundedInt } from '@/lib/queryParams';

// トレンドキャッシュ（10分間有効）は src/lib/trendsCache.ts が保持する。
// 投稿の作成・削除時は invalidateTrendsCache() で明示的に破棄される。

export async function GET(request?: NextRequest) {
  try {
    // トレンドは最大10件の集計結果。limit/offset はその範囲内のスライス。
    const sp = request ? new URL(request.url).searchParams : null;
    const sliceTrends = (items: unknown[]): unknown[] => {
      if (!sp || (!sp.has('limit') && !sp.has('offset'))) return items;
      const limit = parseBoundedInt(sp.get('limit'), 10, 1, 10);
      const offset = parseBoundedInt(sp.get('offset'), 0, 0, 1000000);
      return items.slice(offset, offset + limit);
    };
    // キャッシュが有効ならそれを返す
    const cached = getTrendsCache();
    if (cached) {
      return NextResponse.json(sliceTrends(cached), {
        headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
      });
    }
    
    const db = await getDb();
    
    // 直近24時間の投稿を取得（または全投稿が少ない場合は全て）
    const result = db.exec(`
      SELECT p.content FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.created_at >= datetime('now', '-24 hours')
      AND (p.is_published = 1 OR p.is_published IS NULL)
      AND COALESCE(u.is_private, 0) = 0
      AND COALESCE(u.is_suspended, 0) = 0
      ORDER BY p.created_at DESC
      LIMIT 500
    `);

    if (result.length === 0 || result[0].values.length === 0) {
      // 直近24時間に投稿が無い場合は空のトレンド（過去の投稿をトレンド扱いしない）
      return NextResponse.json(sliceTrends(extractTrends([])), {
        headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
      });
    }

    const contents = result[0].values.map(v => v[0] as string);
    const trends = extractTrends(contents);
    
    // キャッシュを更新（空の場合はキャッシュしない）
    setTrendsCache(trends);
    
    return NextResponse.json(sliceTrends(trends), {
      headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
    });
  } catch (error) {
    console.error('Get trends error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function extractTrends(contents: string[]) {
  const wordCount: Record<string, number> = {};
  const hashtagCount: Record<string, number> = {};

  for (const content of contents) {
    // ハッシュタグを抽出
    const hashtags = content.match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+/g) || [];
    for (const tag of hashtags) {
      hashtagCount[tag] = (hashtagCount[tag] || 0) + 1;
    }

    // 単語を抽出（日本語対応）
    const words = content
      .replace(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+/g, '') // ハッシュタグ除去
      .replace(/https?:\/\/\S+/g, '') // URL除去
      .replace(/@\w+/g, '') // メンション除去
      .split(/[\s、。！？\n]+/)
      .filter(w => w.length >= 2 && w.length <= 20);

    for (const word of words) {
      wordCount[word] = (wordCount[word] || 0) + 1;
    }
  }

  // ハッシュタグトレンド
  const hashtagTrends = Object.entries(hashtagCount)
    .filter(([tag, count]) => count >= 1 && !shouldExcludeFromTrend(tag))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count]) => ({
      category: 'トレンド',
      title: tag,
      // 1件でも件数を出す（null だと UI 側に件数が出ず「?件」に見える）
      posts: `${count}件のポスト`,
    }));

  // 単語トレンド（2回以上出現）
  const wordTrends = Object.entries(wordCount)
    .filter(([word, count]) => count >= 2 && !isCommonWord(word) && !shouldExcludeFromTrend(word))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word, count]) => ({
      category: 'トレンド',
      title: word,
      posts: `${count}件のポスト`,
    }));

  // 結合して返す
  const trends = [...hashtagTrends, ...wordTrends].slice(0, 10);
  
  // トレンドがない場合はデフォルトメッセージ
  if (trends.length === 0) {
    return [{
      category: 'トレンド',
      title: 'まだトレンドがありません',
      posts: null,
    }];
  }

  return trends.map((t, idx) => ({ id: idx + 1, ...t }));
}

// よくある単語を除外
function isCommonWord(word: string): boolean {
  const commonWords = [
    'です', 'ます', 'した', 'ない', 'ある', 'いる', 'する', 'なる', 'れる', 'られる',
    'こと', 'もの', 'ところ', 'よう', 'ため', 'それ', 'これ', 'あれ', 'どれ',
    'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
    'and', 'but', 'or', 'so', 'if', 'then', 'that', 'this', 'what', 'which',
    // 除外する特殊文字・記号・フレーズ
    '🔗', '元ツイート', '元ツイート:', 'RT', 'rt',
  ];
  return commonWords.includes(word.toLowerCase()) || commonWords.includes(word);
}

// トレンドから除外すべき単語かチェック
function shouldExcludeFromTrend(word: string): boolean {
  // 絵文字のみの単語を除外
  const emojiOnlyRegex = /^[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]+$/u;
  if (emojiOnlyRegex.test(word)) return true;
  
  // 特定のフレーズを含む場合除外
  const excludePatterns = ['🔗', '元ツイート', 'http', 'https', 'www'];
  for (const pattern of excludePatterns) {
    if (word.includes(pattern)) return true;
  }
  
  return false;
}
