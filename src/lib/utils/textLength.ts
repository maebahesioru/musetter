/**
 * テキストの正確な文字数をカウント
 * 絵文字やサロゲートペアを正しくカウント
 */
export function getTextLength(text: string): number {
  // Intl.Segmenterを使用して正確にカウント（対応ブラウザのみ）
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
    return [...segmenter.segment(text)].length;
  }
  
  // フォールバック: スプレッド演算子を使用
  return [...text].length;
}

/**
 * テキストが最大文字数を超えているかチェック
 */

/**
 * 残り文字数を取得
 */

/**
 * テキストを最大文字数で切り詰め
 */
