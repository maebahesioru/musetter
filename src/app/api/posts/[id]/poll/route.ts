import { acquireKeyedLock, rewardLockKey } from '@/lib/locks';
import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { parseStrictId } from "@/lib/queryParams";
import { parseDbDate } from "@/lib/utils/date";
import { getPollByPostId } from "@/lib/models/poll";

// 投票を行う
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    { const csrfError = requireCSRF(request); if (csrfError) return csrfError; }
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { optionId } = await readJsonSafe(request);

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;
    // ブロック関係・非公開アカウントの投稿には反応できない
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    if (typeof optionId !== "number" || !Number.isInteger(optionId) || optionId <= 0) {
      return NextResponse.json({ error: "optionId が不正です" }, { status: 400 });
    }

    const db = await getDb();

    // 投票が存在するか確認
    const pollResult = db.exec(
      'SELECT id, ends_at FROM polls WHERE post_id = ?',
      [postId]
    );

    if (pollResult.length === 0 || pollResult[0].values.length === 0) {
      return NextResponse.json({ error: 'Poll not found' }, { status: 404 });
    }

    const pollId = pollResult[0].values[0][0] as number;
    // DB の ends_at は UTC naive なので UTC として解釈する
    const endsAt = parseDbDate(pollResult[0].values[0][1] as string);

    // 投票期限チェック
    if (new Date() > endsAt) {
      return NextResponse.json({ error: 'Poll has ended' }, { status: 400 });
    }

    // 選択肢が有効か確認
    const optionResult = db.exec(
      'SELECT id FROM poll_options WHERE id = ? AND poll_id = ?',
      [optionId, pollId]
    );

    if (optionResult.length === 0 || optionResult[0].values.length === 0) {
      return NextResponse.json({ error: 'Invalid option' }, { status: 400 });
    }

    const releasePollVoteLock = await acquireKeyedLock('poll-vote:' + pollId + ':' + userId);
    try {
      // 投票を記録（UNIQUE(poll_id, user_id) で二重投票を防止）
      const insertedVote = db.exec(
        'INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?) ON CONFLICT(poll_id, user_id) DO NOTHING RETURNING id',
        [pollId, optionId, userId]
      );

      if (insertedVote.length === 0 || insertedVote[0].values.length === 0) {
        return NextResponse.json({ error: 'Already voted' }, { status: 400 });
      }

      // 選択肢の投票数を更新
      db.run(
        'UPDATE poll_options SET votes_count = votes_count + 1 WHERE id = ?',
        [optionId]
      );

      // 投票報酬を付与（自分の投稿への投票は除外）
      try {
        const postResult = db.exec('SELECT user_id FROM posts WHERE id = ?', [postId]);
        const postOwnerId = postResult[0]?.values[0]?.[0] as number | undefined;
        
        if (postOwnerId && postOwnerId !== userId) {
          const releasePollRewardLock = await acquireKeyedLock(rewardLockKey(userId));
          try {
            const { addCoins } = await import('@/lib/models/wallet');
            const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
            await addCoins(userId, COIN_REWARDS.POLL_VOTE, TRANSACTION_TYPES.POLL_VOTE_REWARD, '投票参加報酬', undefined, postId, { locked: true });
          } finally {
            releasePollRewardLock();
          }
        }
      } catch (e) {
        console.error('Failed to add poll vote reward:', e);
      }

      await saveDb();
    } finally {
      releasePollVoteLock();
    }

    const updatedPoll = await getPollByPostId(postId, userId);
    return NextResponse.json({ success: true, poll: updatedPoll });
  } catch (error) {
    console.error('Error voting:', error);
    return NextResponse.json({ error: 'Failed to vote' }, { status: 500 });
  }
}
