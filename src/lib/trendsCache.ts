export type TrendItem = {
  category: string;
  title: string;
  posts: string | null;
};

type TrendsCache = { data: TrendItem[]; timestamp: number } | null;

let cache: TrendsCache = null;
const CACHE_TTL = 10 * 60 * 1000;

/** 有効なキャッシュがあれば返す */
export function getTrendsCache(): TrendItem[] | null {
  if (cache && Date.now() - cache.timestamp < CACHE_TTL) return cache.data;
  return null;
}

/**
 * キャッシュを更新する。
 * 「トレンドなし」の空結果は絶対にキャッシュしない（投稿直後に10分間ずっと
 * 空のトレンドが返り続けるバグの原因になるため）。
 */
export function setTrendsCache(data: TrendItem[]) {
  const isEmpty =
    !data.length ||
    data.every((d) => !d.posts || d.title === 'まだトレンドがありません');
  if (isEmpty) {
    cache = null;
    return;
  }
  cache = { data, timestamp: Date.now() };
}

/** 投稿の作成・削除などトレンドが変わる操作の後に呼ぶ */
export function invalidateTrendsCache() {
  cache = null;
}
