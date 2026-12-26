import { vote } from "@/lib/models/poll";
import { addCoins } from "@/lib/models/wallet";
import { act, listOf, need, val } from "@/lib/open";
import { canInteractWithPost } from "@/lib/privacy";

export const POST = act(
  "Error voting:",
  (u, { optionId }, { p }) => {
    const id = listOf(p);
    need(canInteractWithPost(u, id), "この投稿には反応できません", 403);
    need(Number.isInteger(optionId) && optionId > 0, "optionId が不正です");
    return {
      success: true,
      poll: vote(
        u,
        id,
        optionId,
        ["Poll not found", "Poll has ended", "Invalid option", "Already voted"],
        () => {
          if (val("SELECT user_id FROM posts WHERE id = ?", id) !== u)
            addCoins(u, 1, "poll_vote_reward", "投票参加報酬", undefined, id, true);
        },
      ),
    };
  },
  "Failed to vote",
);
