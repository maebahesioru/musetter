"use client";

import { formatTimeRemaining } from "@/lib/utils/format";
import { parseDbDate } from "@/lib/utils/date";

interface PollOption {
  id: number;
  option_text: string;
  votes_count: number;
}

interface Poll {
  id: number;
  post_id: number;
  duration_minutes: number;
  ends_at: string;
  options: PollOption[];
  total_votes: number;
  has_voted: boolean;
  user_vote_option_id?: number;
}

interface PollDisplayProps {
  poll: Poll;
  onVote: (optionId: number) => Promise<void>;
  isVoting: boolean;
}

export function PollDisplay({ poll, onVote, isVoting }: PollDisplayProps) {
  const isPollEnded = parseDbDate(poll.ends_at) < new Date();
  const showResults = poll.has_voted || isPollEnded;

  return (
    <div className="rounded-xl border border-border p-3" onClick={(e) => e.stopPropagation()}>
      <div className="space-y-2">
        {poll.options.map((option) => {
          const percentage = poll.total_votes > 0
            ? Math.round((option.votes_count / poll.total_votes) * 100)
            : 0;
          const isUserVote = poll.user_vote_option_id === option.id;

          return showResults ? (
            <div key={option.id} className="relative">
              <div
                className={`absolute inset-0 rounded-lg poll-result-bar ${isUserVote ? "bg-primary/20" : "bg-secondary"}`}
                style={{ "--poll-width": `${percentage}%` } as React.CSSProperties}
              />
              <div className="relative flex items-center justify-between px-3 py-2">
                <span className={`min-w-0 break-all text-sm ${isUserVote ? "font-bold" : ""}`}>
                  {option.option_text}
                  {isUserVote && " ✓"}
                </span>
                <span className="text-sm font-medium">{percentage}%</span>
              </div>
            </div>
          ) : (
            <button
              key={option.id}
              type="button"
              onClick={() => onVote(option.id)}
              disabled={isVoting}
              className="w-full whitespace-normal break-all rounded-lg border border-sky-600 px-3 py-2.5 text-sm text-sky-700 hover:bg-sky-600/10 transition-colors disabled:opacity-50 dark:border-sky-400 dark:text-sky-300"
            >
              {option.option_text}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <span>{poll.total_votes}票</span>
        <span>·</span>
        <span>{formatTimeRemaining(poll.ends_at)}</span>
      </div>
    </div>
  );
}
