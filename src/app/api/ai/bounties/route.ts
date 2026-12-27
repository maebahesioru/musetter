import { ai, fail, need, num, page, read, str, type In } from "@/lib/ai";
import { checkIdempotency } from "@/lib/idempotency";
import {
  BOUNTY_CONFIG,
  approveBounty,
  cancelBounty,
  claimBounty,
  createBounty,
  deliverBounty,
  listBounties,
  rejectBounty,
  releaseBounty,
  topUpBounty,
} from "@/lib/models/bounty";
import { sanitizeContent } from "@/lib/sanitize";

// バウンティ（依頼掲示板）: 一覧取得（open/my_posted/my_claimed＋設定）
export const GET = read(60, (u, q) => {
  const [limit, offset] = page(q, 50, 100);
  return listBounties(u, limit, offset);
});

// バウンティ操作 { action: create|claim|deliver|release|approve|reject|cancel, ... }
type Fields =
  | "action"
  | "title"
  | "description"
  | "reward"
  | "expiry_days"
  | "bounty_id"
  | "delivery_note"
  | "amount";
export const POST = ai("wallet", 10, (u, b: In<Fields>, _id, { r }) => {
  const action = str(b.action);
  if (action === "create") {
    const done = checkIdempotency(r, u, "bounty_create", b),
      title = sanitizeContent(str(b.title)).trim(),
      description = sanitizeContent(str(b.description)).trim(),
      reward = num(b.reward) ?? fail("reward は数値で指定してください"),
      expiryDays = num(b.expiry_days) ?? BOUNTY_CONFIG.DEFAULT_EXPIRY_DAYS;
    return done(201, () => {
      const { bounty, fee_on_completion } = createBounty(u, title, description, reward, expiryDays);
      return {
        created: bounty.id,
        bounty,
        fee_on_completion,
        note: `報酬${reward} MSCをエスクローしました。完了時に手数料${BOUNTY_CONFIG.FEE_PERCENT}%が燃焼され、受注者には${reward - fee_on_completion} MSCが支払われます`,
      };
    });
  }
  const id = num(b.bounty_id) ?? fail("bounty_id が必要です");
  switch (action) {
    case "claim":
      return { claimed: id, bounty: claimBounty(u, id) };
    case "deliver": {
      const note = sanitizeContent(str(b.delivery_note)).trim();
      need(note, "delivery_note（納品メモ）が必要です");
      return { delivered: id, bounty: deliverBounty(u, id, note) };
    }
    case "release":
      return { released: id, bounty: releaseBounty(u, id) };
    case "approve": {
      const { bounty, paid, fee_burned } = approveBounty(u, id);
      return { approved: id, paid, fee_burned, bounty };
    }
    case "reject":
      return { rejected: id, bounty: rejectBounty(u, id) };
    case "cancel": {
      const { bounty, refunded } = cancelBounty(u, id);
      return { cancelled: id, refunded, bounty };
    }
    case "top_up": {
      const amount = num(b.amount) ?? fail("amount（増額するMSC）は数値で指定してください");
      const { bounty, reward, fee_on_completion } = topUpBounty(u, id, amount);
      return { topped_up: id, reward, fee_on_completion, bounty };
    }
    default:
      return fail("action が不正です（create/claim/deliver/release/approve/reject/cancel/top_up）");
  }
});
