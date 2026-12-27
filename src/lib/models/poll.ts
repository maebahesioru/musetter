import { fail, marks, need, one, rows, run, saveDb, val } from "../db";
import { parseDbDate } from "../utils/date";

export interface Poll {
  id: number;
  post_id: number;
  duration_minutes: number;
  ends_at: string;
  options: { id: number; option_text: string; votes_count: number }[];
  total_votes: number;
  has_voted: boolean;
  user_vote_option_id?: number | undefined;
}

export const getPollsByPostIds = (posts: number[], u?: number | null): Map<number, Poll> =>
  new Map(
    (posts.length
      ? rows(
          `SELECT id, post_id, duration_minutes, ends_at FROM polls WHERE post_id IN (${marks(posts)})`,
          ...posts,
        )
      : []
    ).map((p) => {
      const options = rows(
          "SELECT id, option_text, votes_count FROM poll_options WHERE poll_id = ? ORDER BY id",
          p.id,
        ),
        vote = u
          ? val("SELECT option_id FROM poll_votes WHERE poll_id = ? AND user_id = ?", p.id, u)
          : undefined,
        has_voted = vote !== undefined;
      return [
        p.post_id,
        {
          ...p,
          options:
            has_voted || new Date() > parseDbDate(p.ends_at)
              ? options
              : options.map((o) => ({ ...o, votes_count: 0 })),
          total_votes: options.reduce((a, o) => a + o.votes_count, 0),
          has_voted,
          user_vote_option_id: vote,
        },
      ];
    }),
  );
export const getPollByPostId = (post: number, u?: number | null) =>
  getPollsByPostIds([post], u).get(post) ?? null;
export const vote = (
  u: number,
  post: number,
  option: number,
  [none, ended, invalid, again]: [none: string, ended: string, invalid: string, again: string],
  also?: () => void,
) => {
  const poll = one("SELECT id, ends_at FROM polls WHERE post_id = ?", post) ?? fail(none, 404);
  need(new Date() <= parseDbDate(poll.ends_at), ended);
  need(val("SELECT 1 FROM poll_options WHERE id = ? AND poll_id = ?", option, poll.id), invalid);
  need(
    val(
      "INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?) ON CONFLICT(poll_id, user_id) DO NOTHING RETURNING id",
      poll.id,
      option,
      u,
    ),
    again,
  );
  run("UPDATE poll_options SET votes_count = votes_count + 1 WHERE id = ?", option);
  also?.();
  saveDb();
  return getPollByPostId(post, u);
};
