/**
 * スパム検出ユーティリティ
 */

export interface SpamCheckResult {
  isSpam: boolean;
  score: number; // 0-100, 高いほどスパムの可能性が高い
  reasons: string[];
}

// スパムチェック
export function checkSpam(content: string): SpamCheckResult {
  const reasons: string[] = [];
  let score = 0;

  // 1. 同じハッシュタグの繰り返しをチェック
  const hashtags = content.match(/#[^\s#]+/g) || [];
  const uniqueHashtags = new Set(hashtags);
  if (hashtags.length > 3 && uniqueHashtags.size < hashtags.length / 2) {
    const repeatCount = hashtags.length - uniqueHashtags.size;
    score += Math.min(repeatCount * 10, 50);
    reasons.push(`同じハッシュタグの繰り返し (${repeatCount}回)`);
  }

  // 2. ハッシュタグが多すぎる
  if (hashtags.length > 10) {
    score += (hashtags.length - 10) * 5;
    reasons.push(`ハッシュタグが多すぎる (${hashtags.length}個)`);
  }

  // 3. 同じ単語/フレーズの繰り返しをチェック
  const words = content.split(/\s+/).filter(w => w.length > 2);
  const wordCounts = new Map<string, number>();
  words.forEach(word => {
    const lower = word.toLowerCase();
    wordCounts.set(lower, (wordCounts.get(lower) || 0) + 1);
  });
  
  let maxRepeat = 0;
  wordCounts.forEach((count, word) => {
    if (count > 3 && count > maxRepeat) {
      maxRepeat = count;
    }
  });
  if (maxRepeat > 3) {
    score += Math.min(maxRepeat * 5, 30);
    reasons.push(`同じ単語の繰り返し (${maxRepeat}回)`);
  }

  // 4. 連続する同じ文字をチェック
  const repeatedChars = content.match(/(.)\1{9,}/g);
  if (repeatedChars) {
    score += repeatedChars.length * 10;
    reasons.push(`連続する同じ文字`);
  }

  // 5. 全体の文字数に対するハッシュタグの割合
  const hashtagChars = hashtags.join('').length;
  const contentLength = content.length;
  if (contentLength > 0 && hashtagChars / contentLength > 0.7) {
    score += 20;
    reasons.push(`ハッシュタグの割合が高すぎる`);
  }

  // 6. 同じ投稿内容のパターン検出（短い文字列の繰り返し）
  for (let len = 5; len <= 30; len++) {
    const pattern = content.slice(0, len);
    if (pattern.length >= 5) {
      const regex = new RegExp(escapeRegex(pattern), 'g');
      const matches = content.match(regex);
      if (matches && matches.length > 3) {
        score += Math.min(matches.length * 8, 40);
        reasons.push(`パターンの繰り返し`);
        break;
      }
    }
  }

  return {
    isSpam: score >= 50,
    score: Math.min(score, 100),
    reasons,
  };
}

// 正規表現のエスケープ
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// スパムスコアに基づいてTL表示の優先度を下げる
