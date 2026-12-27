import { run, saveDb, toggle, val } from "../db";

export const follow = (by: number, u: number, add: boolean) => {
  const requested = val(
      "DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending' RETURNING id",
      by,
      u,
    ),
    changed = toggle("follows", "following_id", by, u, add, undefined, "follower_id");
  if (requested && !changed) saveDb();
  return changed;
};
export const requestFollow = (by: number, u: number, add: boolean) =>
  toggle("follow_requests", "target_id", by, u, add, undefined, "requester_id");
export const restrict = (kind: "block" | "mute", u: number, id: number, add: boolean) => {
  const changed =
    kind === "block"
      ? toggle("user_blocks", "blocked_user_id", u, id, add)
      : toggle("user_mutes", "muted_user_id", u, id, add);
  if (changed && add && kind === "block") {
    for (const [t, a, b] of [
      ["follows", "follower_id", "following_id"],
      ["follow_requests", "requester_id", "target_id"],
    ] as const)
      run(`DELETE FROM ${t} WHERE (${a} = ?1 AND ${b} = ?2) OR (${a} = ?2 AND ${b} = ?1)`, u, id);
    saveDb();
  }
  return changed;
};
