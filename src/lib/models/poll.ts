import { getDb } from '../db';
import { parseDbDate } from '@/lib/utils/date';

export interface PollOption {
  id: number;
  option_text: string;
  votes_count: number;
}

export interface Poll {
  id: number;
  post_id: number;
  duration_minutes: number;
  ends_at: string;
  options: PollOption[];
  total_votes: number;
  has_voted: boolean;
  user_vote_option_id?: number;
}

export async function getPollByPostId(postId: number, userId?: number): Promise<Poll | null> {
  const db = await getDb();

  // 投票を取得
  const pollResult = db.exec(
    'SELECT id, post_id, duration_minutes, ends_at FROM polls WHERE post_id = ?',
    [postId]
  );

  if (pollResult.length === 0 || pollResult[0].values.length === 0) {
    return null;
  }

  const pollRow = pollResult[0].values[0];
  const pollId = pollRow[0] as number;

  // 選択肢を取得
  const optionsResult = db.exec(
    'SELECT id, option_text, votes_count FROM poll_options WHERE poll_id = ? ORDER BY id',
    [pollId]
  );

  const options: PollOption[] = optionsResult.length > 0
    ? optionsResult[0].values.map((row) => ({
        id: row[0] as number,
        option_text: row[1] as string,
        votes_count: row[2] as number,
      }))
    : [];

  const totalVotes = options.reduce((sum, opt) => sum + opt.votes_count, 0);

  // ユーザーの投票状態を確認
  let hasVoted = false;
  let userVoteOptionId: number | undefined;

  if (userId) {
    const voteResult = db.exec(
      'SELECT option_id FROM poll_votes WHERE poll_id = ? AND user_id = ?',
      [pollId, userId]
    );

    if (voteResult.length > 0 && voteResult[0].values.length > 0) {
      hasVoted = true;
      userVoteOptionId = voteResult[0].values[0][0] as number;
    }
  }

  const isEnded = new Date() > parseDbDate(pollRow[3] as string);
  const showResults = hasVoted || isEnded;

  return {
    id: pollId,
    post_id: pollRow[1] as number,
    duration_minutes: pollRow[2] as number,
    ends_at: pollRow[3] as string,
    options: showResults ? options : options.map((opt) => ({ ...opt, votes_count: 0 })),
    total_votes: totalVotes,
    has_voted: hasVoted,
    user_vote_option_id: userVoteOptionId,
  };
}

export async function getPollsByPostIds(postIds: number[], userId?: number): Promise<Map<number, Poll>> {
  if (postIds.length === 0) return new Map();

  const db = await getDb();
  const pollsMap = new Map<number, Poll>();

  const placeholders = postIds.map(() => '?').join(',');

  // 投票を取得
  const pollsResult = db.exec(
    `SELECT id, post_id, duration_minutes, ends_at FROM polls WHERE post_id IN (${placeholders})`,
    postIds
  );

  if (pollsResult.length === 0 || pollsResult[0].values.length === 0) {
    return pollsMap;
  }

  const pollIds: number[] = [];
  const pollDataMap = new Map<number, { id: number; post_id: number; duration_minutes: number; ends_at: string }>();

  for (const row of pollsResult[0].values) {
    const pollId = row[0] as number;
    pollIds.push(pollId);
    pollDataMap.set(pollId, {
      id: pollId,
      post_id: row[1] as number,
      duration_minutes: row[2] as number,
      ends_at: row[3] as string,
    });
  }

  // 選択肢を取得
  const optPlaceholders = pollIds.map(() => '?').join(',');
  const optionsResult = db.exec(
    `SELECT id, poll_id, option_text, votes_count FROM poll_options WHERE poll_id IN (${optPlaceholders}) ORDER BY id`,
    pollIds
  );

  const optionsByPollId = new Map<number, PollOption[]>();
  if (optionsResult.length > 0) {
    for (const row of optionsResult[0].values) {
      const pollId = row[1] as number;
      if (!optionsByPollId.has(pollId)) {
        optionsByPollId.set(pollId, []);
      }
      optionsByPollId.get(pollId)!.push({
        id: row[0] as number,
        option_text: row[2] as string,
        votes_count: row[3] as number,
      });
    }
  }

  // ユーザーの投票状態を取得
  const userVotes = new Map<number, number>();
  if (userId && pollIds.length > 0) {
    const votesResult = db.exec(
      `SELECT poll_id, option_id FROM poll_votes WHERE poll_id IN (${optPlaceholders}) AND user_id = ?`,
      [...pollIds, userId]
    );

    if (votesResult.length > 0) {
      for (const row of votesResult[0].values) {
        userVotes.set(row[0] as number, row[1] as number);
      }
    }
  }

  // 結果をまとめる
  for (const [pollId, pollData] of pollDataMap) {
    const options = optionsByPollId.get(pollId) || [];
    const totalVotes = options.reduce((sum, opt) => sum + opt.votes_count, 0);
    const userVoteOptionId = userVotes.get(pollId);
    const isEnded = new Date() > parseDbDate(pollData.ends_at);
    const showResults = userVoteOptionId !== undefined || isEnded;

    pollsMap.set(pollData.post_id, {
      ...pollData,
      options: showResults ? options : options.map((opt) => ({ ...opt, votes_count: 0 })),
      total_votes: totalVotes,
      has_voted: userVoteOptionId !== undefined,
      user_vote_option_id: userVoteOptionId,
    });
  }

  return pollsMap;
}
