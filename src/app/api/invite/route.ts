import { applyInviteBonus, inviteInfo } from "@/lib/models/invite";
import { act, api, limit, me, str } from "@/lib/open";

export const GET = api(
  "Invite GET error:",
  async (r) => {
    const i = inviteInfo((await me(r)).userId);
    return { inviteCode: i.invite_code, invitedCount: i.invited_count, bonusPerInvite: 50 };
  },
  "招待情報の取得に失敗しました",
);

export const POST = act(
  "Invite error:",
  (u, { inviteCode }) => {
    limit(
      `invite-use:${u}`,
      5,
      "試行回数が多すぎます。しばらく待ってから再試行してください",
      3600000,
    );
    return {
      success: true,
      message: "招待ボーナスが付与されました！",
      bonus: applyInviteBonus(str(inviteCode), u),
    };
  },
  "招待処理に失敗しました",
);
