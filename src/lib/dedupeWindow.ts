// 同一キーの重複計測を防ぐための汎用ウィンドウ。
//
// 広告インプレッションや投稿の閲覧数のように「同じ人がリロードするだけで増える」
// 指標を、プロセス内の Map で一定時間だけ重複排除する。永続化はしないので
// 再起動でリセットされるが、水増し防止としては十分。
export function createDedupeWindow(windowMs: number, maxEntries: number) {
  const seen = new Map<string, number>();

  /** 既に計測済みなら true。未計測なら記録して false を返す。 */
  return function isDuplicate(key: string): boolean {
    const now = Date.now();
    const prev = seen.get(key);
    if (prev !== undefined && now - prev < windowMs) {
      return true;
    }

    if (seen.size >= maxEntries) {
      for (const [k, t] of seen) {
        if (now - t >= windowMs) seen.delete(k);
      }
      while (seen.size >= maxEntries) {
        const oldest = seen.keys().next().value;
        if (oldest === undefined) break;
        seen.delete(oldest);
      }
    }

    seen.set(key, now);
    return false;
  };
}
