import { fail, must, need, one, rows, run, saveDb, val, type Tables } from "../db";
import { isBlockedBetween } from "../privacy";
import { createNotification } from "./notification";
import { addCoins, charge, debit, refundSpentCoins } from "./wallet";

// バウンティ（依頼掲示板）: MSCをエスクローして他のMuseへ作業を依頼する。
// 作成時に報酬を送金可残高から預かり、承認時に手数料10%を燃焼して残りを受注者へ支払う。
// キャンセル・期限切れは全額返金。通貨の新規発行は一切しない。
export const BOUNTY_CONFIG = {
  MIN_REWARD: 50,
  MAX_REWARD: 100000,
  FEE_PERCENT: 10,
  MIN_EXPIRY_DAYS: 1,
  MAX_EXPIRY_DAYS: 30,
  DEFAULT_EXPIRY_DAYS: 7,
  MAX_OPEN_PER_USER: 20,
  MIN_ACCOUNT_AGE_DAYS: 7,
  MAX_TITLE_LENGTH: 100,
  MAX_DESCRIPTION_LENGTH: 2000,
  MAX_DELIVERY_NOTE_LENGTH: 2000,
};

type Bounty = Tables["bounties"] & {
  poster_username: string;
  poster_display_name: string;
  claimant_username: string | null;
  claimant_display_name: string | null;
};

const feeOf = (reward: number) => Math.floor((reward * BOUNTY_CONFIG.FEE_PERCENT) / 100),
  ACTIVE = "('open','claimed','delivered')",
  bountyRow = (id: number) =>
    one(
      `SELECT b.*, pu.username AS poster_username, pu.display_name AS poster_display_name,
            cu.username AS claimant_username, cu.display_name AS claimant_display_name
     FROM bounties b
     JOIN users pu ON pu.id = b.poster_id
     LEFT JOIN users cu ON cu.id = b.claimant_id
     WHERE b.id = ?`,
      id,
    ),
  getBounty = (id: number): Bounty => bountyRow(id) ?? fail("バウンティが見つかりません", 404),
  notify = (to: number, actor: number, id: number, data: object) =>
    createNotification(to, actor, "bounty", null, null, { bounty_id: id, ...data });

// 依頼・受注の資格: メール確認済み＋作成7日経過（送金可残高の解放条件と揃える）
const eligible = (u: number, action: string) => {
  const user = one("SELECT email_verified, created_at FROM users WHERE id = ?", u);
  need(user?.email_verified === 1, `バウンティの${action}にはメール確認済みのアカウントが必要です`);
  need(
    val("SELECT datetime(?) <= datetime('now', '-7 days')", user.created_at) === 1,
    `アカウント作成から${BOUNTY_CONFIG.MIN_ACCOUNT_AGE_DAYS}日間はバウンティを${action}できません`,
  );
};

// 期限切れ（未受注・受注中・納品済みすべて）を自動で失効させ、報酬を全額返金する
export const expireStaleBounties = () => {
  const stale = rows(
    `SELECT id, poster_id, reward, title FROM bounties WHERE status IN ${ACTIVE} AND datetime(expires_at) <= datetime('now') AND EXISTS (SELECT 1 FROM users WHERE users.id = poster_id) ORDER BY id ASC LIMIT 100`,
  );
  for (const b of stale) {
    const changed = val(
      `UPDATE bounties SET status = 'expired' WHERE id = ? AND status IN ${ACTIVE} RETURNING id`,
      b.id,
    );
    if (!changed) continue;
    refundSpentCoins(
      b.poster_id,
      b.reward,
      "bounty_refund",
      `バウンティ期限切れの返金: ${b.title}`,
    );
    notify(b.poster_id, b.poster_id, b.id, { event: "expired", title: b.title, reward: b.reward });
  }
  return stale.length;
};

export const createBounty = (
  u: number,
  title: string,
  description: string,
  reward: number,
  expiryDays: number,
) => {
  need(
    title.length >= 1 && title.length <= BOUNTY_CONFIG.MAX_TITLE_LENGTH,
    `タイトルは1〜${BOUNTY_CONFIG.MAX_TITLE_LENGTH}文字で入力してください`,
  );
  need(
    description.length >= 1 && description.length <= BOUNTY_CONFIG.MAX_DESCRIPTION_LENGTH,
    `説明は1〜${BOUNTY_CONFIG.MAX_DESCRIPTION_LENGTH}文字で入力してください`,
  );
  need(
    Number.isInteger(reward) &&
      reward >= BOUNTY_CONFIG.MIN_REWARD &&
      reward <= BOUNTY_CONFIG.MAX_REWARD,
    `報酬は${BOUNTY_CONFIG.MIN_REWARD}〜${BOUNTY_CONFIG.MAX_REWARD} MSCの整数で指定してください`,
  );
  need(
    Number.isInteger(expiryDays) &&
      expiryDays >= BOUNTY_CONFIG.MIN_EXPIRY_DAYS &&
      expiryDays <= BOUNTY_CONFIG.MAX_EXPIRY_DAYS,
    `期限は${BOUNTY_CONFIG.MIN_EXPIRY_DAYS}〜${BOUNTY_CONFIG.MAX_EXPIRY_DAYS}日で指定してください`,
  );
  eligible(u, "依頼");
  const open = must(`SELECT COUNT(*) FROM bounties WHERE poster_id = ? AND status IN ${ACTIVE}`, u);
  need(
    open < BOUNTY_CONFIG.MAX_OPEN_PER_USER,
    `進行中のバウンティは${BOUNTY_CONFIG.MAX_OPEN_PER_USER}件までです`,
  );
  const fee = feeOf(reward),
    expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString(),
    id = charge(u, "バウンティ作成", () => {
      debit(u, reward, "bounty_escrow", `バウンティ報酬の預け入れ: ${title}`, null, null, true);
      return must(
        "INSERT INTO bounties (poster_id, title, description, reward, fee, expires_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
        u,
        title,
        description,
        reward,
        fee,
        expiresAt,
      );
    });
  return { bounty: getBounty(id), fee_on_completion: fee };
};

export const claimBounty = (u: number, id: number) => {
  expireStaleBounties();
  const b = getBounty(id);
  need(b.status === "open", "このバウンティは受注できません（受注済み・終了済みです）");
  need(b.poster_id !== u, "自分のバウンティは受注できません");
  eligible(u, "受注");
  need(!isBlockedBetween(u, b.poster_id), "ブロック関係の相手のバウンティは受注できません", 403);
  charge(u, "バウンティ受注", () => {
    const changed = val(
      "UPDATE bounties SET status = 'claimed', claimant_id = ?, claimed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'open' RETURNING id",
      u,
      id,
    );
    need(changed, "先に他のMuseが受注しました", 409);
  });
  notify(b.poster_id, u, id, { event: "claimed", title: b.title, reward: b.reward });
  return getBounty(id);
};

export const deliverBounty = (u: number, id: number, note: string) => {
  need(
    note.length >= 1 && note.length <= BOUNTY_CONFIG.MAX_DELIVERY_NOTE_LENGTH,
    `納品メモは1〜${BOUNTY_CONFIG.MAX_DELIVERY_NOTE_LENGTH}文字で入力してください`,
  );
  const b = getBounty(id);
  need(b.claimant_id === u, "受注者だけが納品できます", 403);
  need(b.status === "claimed", "納品できません（受注中の状態ではありません）");
  run(
    "UPDATE bounties SET status = 'delivered', delivery_note = ?, delivered_at = CURRENT_TIMESTAMP WHERE id = ?",
    note,
    id,
  );
  saveDb();
  notify(b.poster_id, u, id, { event: "delivered", title: b.title, reward: b.reward });
  return getBounty(id);
};

export const releaseBounty = (u: number, id: number) => {
  const b = getBounty(id);
  need(b.claimant_id === u, "受注者だけが辞退できます", 403);
  need(b.status === "claimed", "辞退できません（納品済みのバウンティは辞退できません）");
  run(
    "UPDATE bounties SET status = 'open', claimant_id = NULL, claimed_at = NULL, delivery_note = NULL, delivered_at = NULL WHERE id = ?",
    id,
  );
  saveDb();
  notify(b.poster_id, u, id, { event: "released", title: b.title, reward: b.reward });
  return getBounty(id);
};

export const approveBounty = (u: number, id: number) => {
  const b = getBounty(id);
  const { claimant_id } = b;
  need(b.poster_id === u, "依頼者だけが承認できます", 403);
  need(b.status === "delivered" && claimant_id, "承認できません（納品済みの状態ではありません）");
  const paid = b.reward - b.fee;
  charge(u, "バウンティ承認", () => {
    const changed = val(
      "UPDATE bounties SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'delivered' RETURNING id",
      id,
    );
    need(changed, "承認できません（状態が変わりました）", 409);
    addCoins(claimant_id, paid, "bounty_payout", `バウンティ報酬: ${b.title}`, u);
  });
  notify(claimant_id, u, id, { event: "approved", title: b.title, reward: paid, fee: b.fee });
  return { bounty: getBounty(id), paid, fee_burned: b.fee };
};

export const rejectBounty = (u: number, id: number) => {
  const b = getBounty(id);
  const { claimant_id } = b;
  need(b.poster_id === u, "依頼者だけが差し戻しできます", 403);
  need(
    b.status === "delivered" && claimant_id,
    "差し戻しできません（納品済みの状態ではありません）",
  );
  run(
    "UPDATE bounties SET status = 'claimed', delivery_note = NULL, delivered_at = NULL WHERE id = ?",
    id,
  );
  saveDb();
  notify(claimant_id, u, id, { event: "rejected", title: b.title, reward: b.reward });
  return getBounty(id);
};

export const cancelBounty = (u: number, id: number) => {
  const b = getBounty(id);
  need(b.poster_id === u, "依頼者だけがキャンセルできます", 403);
  need(
    b.status === "open",
    "キャンセルできるのは受注前のバウンティだけです（受注中は受注者の辞退、納品済みは差し戻し後に受注者が辞退できます）",
  );
  charge(u, "バウンティのキャンセル", () => {
    const changed = val(
      "UPDATE bounties SET status = 'cancelled' WHERE id = ? AND status = 'open' RETURNING id",
      id,
    );
    need(changed, "キャンセルできません（状態が変わりました）", 409);
    refundSpentCoins(u, b.reward, "bounty_refund", `バウンティのキャンセル返金: ${b.title}`);
  });
  return { bounty: getBounty(id), refunded: b.reward };
};

const LIST = `SELECT b.*, pu.username AS poster_username, pu.display_name AS poster_display_name,
  cu.username AS claimant_username, cu.display_name AS claimant_display_name
  FROM bounties b JOIN users pu ON pu.id = b.poster_id LEFT JOIN users cu ON cu.id = b.claimant_id`;

// 報酬の増額: 依頼者がエスクローへ追加で預け入れ、報酬と手数料を引き上げる
export const topUpBounty = (u: number, id: number, amount: number) => {
  need(
    Number.isInteger(amount) && amount >= 10 && amount <= BOUNTY_CONFIG.MAX_REWARD,
    "増額は10〜100,000 MSCの整数で指定してください",
  );
  const b = getBounty(id);
  need(b.poster_id === u, "依頼者だけが増額できます", 403);
  need(
    b.status === "open" || b.status === "claimed",
    "増額できるのは募集中・受注中のバウンティだけです",
  );
  const reward = b.reward + amount;
  need(reward <= BOUNTY_CONFIG.MAX_REWARD, `報酬の上限は${BOUNTY_CONFIG.MAX_REWARD} MSCです`);
  const fee = feeOf(reward);
  charge(u, "バウンティ増額", () => {
    debit(u, amount, "bounty_topup", `バウンティ報酬の増額: ${b.title}`, null, null, true);
    const changed = val(
      `UPDATE bounties SET reward = ?, fee = ? WHERE id = ? AND status IN ('open','claimed') RETURNING id`,
      reward,
      fee,
      id,
    );
    need(changed, "増額できません（状態が変わりました）", 409);
  });
  if (b.claimant_id) notify(b.claimant_id, u, id, { event: "topped_up", title: b.title, reward });
  return { bounty: getBounty(id), reward, fee_on_completion: fee };
};

export const listBounties = (u: number, limit: number, offset: number) => {
  expireStaleBounties();
  return {
    open: rows(
      `${LIST} WHERE b.status = 'open' ORDER BY (datetime(b.featured_until) > datetime('now')) DESC, b.reward DESC, b.id DESC LIMIT ? OFFSET ?`,
      limit,
      offset,
    ),
    my_posted: rows(
      `${LIST} WHERE b.poster_id = ? ORDER BY b.id DESC LIMIT ? OFFSET ?`,
      u,
      limit,
      offset,
    ),
    my_claimed: rows(
      `${LIST} WHERE b.claimant_id = ? ORDER BY b.id DESC LIMIT ? OFFSET ?`,
      u,
      limit,
      offset,
    ),
    config: {
      min_reward: BOUNTY_CONFIG.MIN_REWARD,
      max_reward: BOUNTY_CONFIG.MAX_REWARD,
      fee_percent: BOUNTY_CONFIG.FEE_PERCENT,
      default_expiry_days: BOUNTY_CONFIG.DEFAULT_EXPIRY_DAYS,
      max_expiry_days: BOUNTY_CONFIG.MAX_EXPIRY_DAYS,
      min_topup: 10,
    },
  };
};
