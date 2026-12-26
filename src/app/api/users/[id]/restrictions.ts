import { verifyAccessToken } from "@/lib/auth";
import { restrict } from "@/lib/models/follow";
import { invalidateUnreadCache } from "@/lib/models/notification";
import { act, api, listOf, need, saveDb, val } from "@/lib/open";

export const restrictions = (kind: "block" | "mute", field: string, word: string) => {
  const update = (add: boolean) => {
    const action = add ? kind : "un" + kind;
    return act(
      action[0].toUpperCase() + action.slice(1) + " user error:",
      (u, b, { p }) => {
        const id = listOf(p);
        need(b.userId && Number(b.userId) === u, "Unauthorized", 403);
        need(val("SELECT 1 FROM users WHERE id = ?", id), "ユーザーが見つかりません", 404);
        need(!add || u !== id, `自分自身を${word}することはできません`);
        const changed = restrict(kind, u, id, add);
        if (!add) saveDb();
        if (kind === "block" && (changed || !add))
          for (const x of [u, id]) invalidateUnreadCache(x);
        return { success: true, [field]: add };
      },
      `Failed to ${action} user`,
    );
  };
  return {
    GET: api(
      `Get ${kind} status error:`,
      async (r, p, q) => {
        const u = (await verifyAccessToken(r))?.userId;
        return {
          [field]:
            !!u &&
            !!val(
              `SELECT 1 FROM user_${kind}s WHERE ${field}_user_id = ? AND user_id = ?`,
              listOf(p),
              u,
            ) &&
            parseInt(q.get("userId")!) === u,
        };
      },
      `Failed to get ${kind} status`,
    ),
    POST: update(true),
    DELETE: update(false),
  };
};
