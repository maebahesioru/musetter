/**
 * 多様性最適化（MMR: Maximal Marginal Relevance）
 */

import { ALGORITHM_CONFIG } from './config';
import { RankedPost } from './types';

// MMR多様性適用
export function applyMMRDiversity(posts: RankedPost[]): RankedPost[] {
  const { DIVERSITY } = ALGORITHM_CONFIG;
  
  if (posts.length <= 1) return posts;
  
  const result: RankedPost[] = [];
  const remaining = [...posts];
  const userLastIndex = new Map<number, number>();
  const recentTopics = new Set<string>();
  
  // 最初の投稿は最高スコアのものを選択
  result.push(remaining.shift()!);
  userLastIndex.set(result[0].user_id, 0);
  
  // 残りの投稿をMMRで選択
  while (remaining.length > 0 && result.length < posts.length) {
    let bestIndex = 0;
    let bestMMRScore = -Infinity;
    
    for (let i = 0; i < remaining.length; i++) {
      const post = remaining[i];
      const relevance = post.score;
      
      // 多様性ペナルティ計算
      let diversityPenalty = 1.0;
      
      // 同じユーザーの連続投稿ペナルティ
      const lastIndex = userLastIndex.get(post.user_id);
      if (lastIndex !== undefined) {
        const distance = result.length - lastIndex;
        if (distance <= DIVERSITY.MAX_CONSECUTIVE) {
          diversityPenalty *= Math.pow(DIVERSITY.SAME_USER_PENALTY, DIVERSITY.MAX_CONSECUTIVE - distance + 1);
        }
      }
      
      // トピック多様性
      if (DIVERSITY.TOPIC_DIVERSITY) {
        const postHashtags = (post.content || '').match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
        const overlapCount = postHashtags.filter(tag => recentTopics.has(tag)).length;
        if (overlapCount > 0) {
          diversityPenalty *= Math.pow(0.8, overlapCount);
        }
      }
      
      const mmrScore = DIVERSITY.LAMBDA * relevance * diversityPenalty;
      
      if (mmrScore > bestMMRScore) {
        bestMMRScore = mmrScore;
        bestIndex = i;
      }
    }
    
    const selected = remaining.splice(bestIndex, 1)[0];
    result.push({
      ...selected,
      score: bestMMRScore,
    });
    
    userLastIndex.set(selected.user_id, result.length - 1);
    
    // 最近のトピックを更新
    const selectedHashtags = (selected.content || '').match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g) || [];
    selectedHashtags.forEach(tag => recentTopics.add(tag));
    if (recentTopics.size > 20) {
      const topicsArray = Array.from(recentTopics);
      for (let i = 0; i < 5 && i < topicsArray.length; i++) {
        recentTopics.delete(topicsArray[i]);
      }
    }
  }
  
  return result;
}
