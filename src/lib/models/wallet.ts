import {
  fail,
  Halt,
  must,
  need,
  one,
  rows,
  run,
  saveDb,
  sure,
  tx,
  val,
  type Tables,
  type Reaction,
} from "../db";
import { BET_CONFIG } from "../db/config";
import type { TransactionType } from "../db/tables";
import { createNotification } from "./notification";

const log = (
  u: number,
  type: TransactionType,
  amount: number,
  balance: number,
  description: string,
  user?: number | null,
  post?: number | null,
) =>
  run(
    "INSERT INTO transactions (user_id, type, amount, balance_after, description, related_user_id, related_post_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    u,
    type,
    amount,
    balance,
    description,
    user || null,
    post || null,
  );

export const getOrCreateWallet = (u: number) => {
  const get = () => one("SELECT * FROM wallets WHERE user_id = ?", u),
    w = get();
  if (w) return w;
  run(
    "INSERT INTO wallets (user_id, balance, locked_balance, total_earned) VALUES (?, 30, 30, 30)",
    u,
  );
  log(u, "signup_bonus", 30, 30, "新規登録ボーナス");
  saveDb();
  return sure(get());
};

const apply = (
  u: number,
  amount: number,
  locked: number,
  earned: number,
  spent: number,
  type: TransactionType,
  description: string,
  user?: number | null,
  post?: number | null,
): number => {
  const balance = must(
    "UPDATE wallets SET balance = balance + ?, locked_balance = COALESCE(locked_balance,0) + ?, total_earned = total_earned + ?, total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? RETURNING balance",
    amount,
    locked,
    earned,
    spent,
    u,
  );
  log(u, type, amount, balance, description, user, post);
  return balance;
};
const move: typeof apply = (...a) => {
  getOrCreateWallet(a[0]);
  const balance = tx(() => apply(...a));
  saveDb();
  return balance;
};

const TODAY =
  " AND amount > 0 AND created_at >= datetime('now', '+9 hours', 'start of day', '-9 hours')";
const CAPS: [number, string][] = [
  [30, "'like_reward','retweet_reward','comment_reward','follow_reward'"],
  [
    40,
    "'post_reward','first_post_bonus','poll_created_reward','poll_vote_reward','bookmark_reward','share_reward','following_reward'",
  ],
];
export const addCoins = (
  u: number,
  amount: number,
  type: TransactionType,
  description: string,
  user?: number,
  post?: number,
  locked?: boolean,
) => {
  const cap = CAPS.find(([, t]) => t.includes(`'${type}'`));
  getOrCreateWallet(u);
  if (cap)
    amount = Math.min(
      amount,
      cap[0] -
        must<number>(
          `SELECT COALESCE(SUM(amount),0) FROM transactions WHERE user_id = ?${TODAY} AND type IN (${cap[1]})`,
          u,
        ),
    );
  return amount > 0
    ? move(u, amount, locked ? amount : 0, amount, 0, type, description, user, post)
    : 0;
};
export const debit = (
  u: number,
  amount: number,
  type: TransactionType,
  description: string,
  user?: number | null,
  post?: number | null,
  unlocked?: boolean,
  short = unlocked
    ? "送金可残高が不足しています（登録・デイリー等の自己発行分は送金・ベット・ギフト・ガチャには使えません）"
    : "残高が不足しています",
) => {
  const { balance, locked_balance } = getOrCreateWallet(u);
  need(balance - (unlocked ? locked_balance : 0) >= amount, short);
  apply(
    u,
    -amount,
    unlocked ? 0 : -Math.min(locked_balance, amount),
    0,
    amount,
    type,
    description,
    user,
    post,
  );
};
export const charge = <T>(u: number, action: string, f: () => T): T => {
  getOrCreateWallet(u);
  let r;
  try {
    r = tx(f);
  } catch (e) {
    if (e instanceof Halt) throw e;
    console.error(action + " error:", e);
    return fail(action + "に失敗しました。コインは返金されました", 500);
  }
  saveDb();
  return r;
};
export const pay = (
  u: number,
  cost: number,
  type: TransactionType,
  description: string,
  unit = "",
  unlocked?: boolean,
) => {
  const { balance } = getOrCreateWallet(u);
  need(balance >= cost, `残高が不足しています（必要: ${cost}${unit}、残高: ${balance}${unit}）`);
  debit(u, cost, type, description, undefined, undefined, unlocked);
};
export const refundSpentCoins = (
  u: number,
  amount: number,
  type: TransactionType,
  description: string,
  user?: number,
  post?: number,
) => move(u, amount, 0, 0, -amount, type, description, user, post);
export const reverseEarnedCoins = (
  u: number,
  amount: number,
  type: TransactionType,
  description: string,
  user?: number,
  post?: number,
) => move(u, -amount, 0, -amount, 0, type, description, user, post);

const count = (u: number, type: TransactionType, where: string) =>
  must(`SELECT COUNT(*) FROM transactions WHERE user_id = ? AND type = ?${where}`, u, type);
const seen = (u: number, type: TransactionType, user?: number, post?: number) =>
  count(
    u,
    type,
    (user ? ` AND related_user_id = ${user}` : "") + (post ? ` AND related_post_id = ${post}` : ""),
  ) > 0;
const reward = (
  u: number,
  amount: number,
  type: TransactionType,
  description: string,
  user?: number,
  post?: number,
  locked = false,
  cap = Infinity,
) => {
  if (!seen(u, type, user, post) && count(u, type, TODAY) < cap)
    addCoins(u, amount, type, description, user, post, locked);
};
export const rewardPost = (u: number, post: number, poll?: boolean) => {
  reward(u, 10, "first_post_bonus", "1日最初の投稿ボーナス", undefined, post, true, 1);
  reward(u, 5, "post_reward", "投稿作成報酬", undefined, post, true, 5);
  if (poll) reward(u, 3, "poll_created_reward", "投票作成報酬", undefined, post, true, 3);
};
export const rewardLike = (u: number, by: number, post: number, likes: number, human?: boolean) => {
  reward(u, 1, "like_reward", "いいね報酬", by, post, false, 10);
  for (const [n, amount, type, title] of [
    [1, 5, "first_like", "🎉 初いいね"],
    [10, 5, "viral_post", "🔥 10いいね達成"],
    [50, 15, "viral_50", "💥 50いいね達成"],
    [100, 50, "viral_100", "🚀 100いいね達成"],
  ] as const)
    if (likes >= n)
      reward(
        u,
        amount,
        `${type}_bonus`,
        human ? title + "ボーナス！" : title.slice(3) + "ボーナス",
        undefined,
        post,
        true,
      );
};
export const rewardRepost = (u: number, by: number, post: number, human?: boolean) =>
  reward(u, 2, "retweet_reward", human ? "リツイート報酬" : "リポスト報酬", by, post, false, 10);
export const rewardBookmark = (u: number, post: number) =>
  reward(u, 1, "bookmark_reward", "ブックマーク報酬", undefined, post, true);
export const rewardComment = (u: number, by: number, post: number, once?: boolean) => {
  if (
    !(once && seen(u, "comment_reward", by, post)) &&
    count(u, "comment_reward", TODAY) < 10 &&
    !count(u, "comment_reward", `${TODAY} AND related_user_id = ${by}`)
  )
    addCoins(u, 2, "comment_reward", "コメント報酬", by, post);
};
export const rewardFollow = (by: number, u: number) => {
  if (seen(by, "following_reward", u)) return;
  reward(u, 3, "follow_reward", "フォロー報酬", by, undefined, false, 10);
  reward(by, 1, "following_reward", "フォロー報酬", u, undefined, true);
};
export const rewardProfile = (u: number) => {
  if (
    Object.values(
      one("SELECT display_name, bio, avatar_url, header_url FROM users WHERE id = ?", u) ?? {
        u: "",
      },
    ).every((v) => typeof v === "string" && v.trim())
  )
    reward(u, 20, "profile_complete", "プロフィール完成ボーナス", undefined, undefined, true);
};

const mature = (u: number, mail: string, age: string) => {
  const r = one(
    "SELECT email_verified, created_at <= datetime('now', '-7 days') old FROM users WHERE id = ?",
    u,
  );
  need(r?.email_verified === 1, `メールアドレスの確認が完了するまで${mail}`);
  need(r.old === 1, `アカウント作成から7日間は${age}`);
};
export const sendCoins = (
  tip: boolean,
  from: number,
  to: number,
  amount: number,
  message?: string | null,
  key?: string,
  post: number | null = null,
) => {
  const kind = tip ? "tip" : "transfer",
    max = tip ? 10000 : 100000,
    name = tip ? "チップ" : "送金",
    fee = amount < 20 ? 0 : Math.floor((amount * 15) / 100),
    net_amount = amount - fee,
    note = message || null;
  need(
    amount >= 1 && amount <= max,
    `${name}${tip ? "" : "額"}は1〜${max}コインの範囲で指定してください`,
  );
  need(from !== to, `自分自身には${tip ? "チップを送れ" : "送金でき"}ません`);
  mature(from, `${tip ? "チップ" : "コイン"}を送ることはできません`, "送金・チップできません");
  getOrCreateWallet(from);
  getOrCreateWallet(to);
  try {
    if (
      tx(() => {
        const old =
          key &&
          one(
            "SELECT * FROM coin_transfer_idempotency WHERE sender_id = ? AND idempotency_key = ?",
            from,
            key,
          );
        if (old) {
          need(
            old.kind === kind &&
              old.receiver_id === to &&
              old.amount === amount &&
              old.related_post_id === post &&
              old.message === note,
            "同じ冪等キーが別の送金内容で使用されています",
            409,
          );
          return true;
        }
        if (key)
          run(
            "INSERT INTO coin_transfer_idempotency (sender_id, idempotency_key, kind, receiver_id, amount, related_post_id, message) VALUES (?, ?, ?, ?, ?, ?, ?)",
            from,
            key,
            kind,
            to,
            amount,
            post,
            note,
          );
        debit(
          from,
          amount,
          `${kind}_sent`,
          `${name}${tip ? "送信" : ""}: ${amount}ムセコイン`,
          to,
          post,
          true,
          "送金可残高が不足しています（登録・デイリー等の自己発行分は送金できません）",
        );
        apply(
          to,
          net_amount,
          0,
          net_amount,
          0,
          `${kind}_received`,
          `${tip ? name : ""}受取: ${amount}ムセコイン${fee ? `（手数料${fee}MSC差引）` : ""}`,
          from,
          post,
        );
        run(
          `INSERT INTO ${kind}s (sender_id, receiver_id, amount, message, fee${tip ? ", post_id" : ""}) VALUES (?, ?, ?, ?, ?${tip ? ", ?" : ""})`,
          from,
          to,
          amount,
          note,
          fee,
          ...(tip ? [post] : []),
        );
        return false;
      })
    )
      return { success: true, duplicate: true };
  } catch (e) {
    if (e instanceof Halt) throw e;
    console.error("executeCoinTransfer error:", e);
    fail(`${name}処理に失敗しました。コインは返金されました`);
  }
  try {
    saveDb();
  } catch (e) {
    console.error("executeCoinTransfer saveDb error (committed in memory):", e);
  }
  return { success: true, fee, net_amount };
};

export const hasDailyBonusClaimed = (u: number) =>
  !!val(
    "SELECT 1 FROM daily_bonuses WHERE user_id = ? AND claimed_date = date('now', '+9 hours')",
    u,
  );
export const claimDailyBonus = (u: number) => {
  getOrCreateWallet(u);
  const r = tx(() => {
    const streak =
        1 +
        (val(
          "SELECT streak FROM daily_bonuses WHERE user_id = ? AND claimed_date = date('now', '+9 hours', '-1 day')",
          u,
        ) ?? 0),
      daily_amount = 10 + Math.min((streak - 1) * 5, 20),
      weekly_bonus = streak % 7 ? 0 : 30,
      amount = daily_amount + weekly_bonus;
    need(
      val(
        "INSERT OR IGNORE INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, date('now', '+9 hours')) RETURNING id",
        u,
        streak,
        amount,
      ),
      "本日のボーナスは既に受け取り済みです",
    );
    apply(
      u,
      daily_amount,
      daily_amount,
      daily_amount,
      0,
      "daily_bonus",
      `デイリーボーナス (${streak}日${streak > 1 ? "連続" : "目"})`,
    );
    if (weekly_bonus)
      apply(
        u,
        weekly_bonus,
        weekly_bonus,
        weekly_bonus,
        0,
        "weekly_streak_bonus",
        `週間連続ボーナス (${streak}日連続)`,
      );
    return { success: true, amount, daily_amount, weekly_bonus, streak };
  });
  saveDb();
  return r;
};

export const getTransactions = (u: number, limit = 50, offset = 0) =>
  rows(
    "SELECT t.*, u.username as related_username, u.display_name as related_display_name FROM transactions t LEFT JOIN users u ON t.related_user_id = u.id WHERE t.user_id = ? ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?",
    u,
    limit,
    offset,
  );
export const getWalletRanking = (limit = 10, offset = 0) =>
  rows(
    "SELECT w.*, u.username, u.display_name, u.avatar_url FROM wallets w JOIN users u ON w.user_id = u.id ORDER BY w.balance DESC, w.user_id ASC LIMIT ? OFFSET ?",
    limit,
    offset,
  );

const PENDING = "status IN ('active', 'settling')";
const hasActiveBetOnPost = (u: number, post: number) =>
  !!val(`SELECT 1 FROM bets WHERE user_id = ? AND post_id = ? AND ${PENDING} LIMIT 1`, u, post);
export const betFreezes = (action: Reaction, u: number, post: number, add: boolean) =>
  (action === "like" ||
    (add &&
      action === "dislike" &&
      !!val("SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?", u, post))) &&
  hasActiveBetOnPost(u, post);
export const getUserBets = (u: number, status?: string | null, limit = -1, offset = 0) =>
  rows(
    "SELECT b.*, p.content as post_content, p.likes_count as post_likes, u.username FROM bets b LEFT JOIN posts p ON b.post_id = p.id LEFT JOIN users u ON p.user_id = u.id WHERE b.user_id = ?1 AND (?2 IS NULL OR b.status = ?2) ORDER BY b.created_at DESC, b.id DESC LIMIT ?3 OFFSET ?4",
    u,
    status || null,
    limit,
    offset,
  );
export const placeBet = (
  u: number,
  post: number,
  amount: number,
  likes: number,
  multiplier: number,
) => {
  need(
    [post, amount, likes].every(Number.isInteger) &&
      BET_CONFIG.TIERS.some((t) => t.likes === likes && t.multiplier === multiplier),
    "無効なベット条件です",
  );
  need(amount >= 10 && amount <= 1000, "ベット額は10〜1000コインの範囲で指定してください");
  mature(u, "ベットできません", "ベットできません");
  const p =
      one("SELECT user_id, likes_count FROM posts WHERE id = ?", post) ??
      fail("投稿が見つかりません"),
    end = new Date();
  need(p.user_id !== u, "自分の投稿にはベットできません");
  need(
    p.likes_count < likes * 0.5,
    "既に目標の半分以上のいいねが付いている投稿にはベットできません",
  );
  need(!hasActiveBetOnPost(u, post), "この投稿には既にベットしています");
  end.setHours(end.getHours() + 24);
  return charge(u, "ベットの登録", () => {
    debit(
      u,
      amount,
      "bet_placed",
      `ベット: ${amount}MSC (目標${likes}いいね)`,
      undefined,
      post,
      true,
    );
    return one(
      "INSERT INTO bets (user_id, post_id, amount, target_likes, multiplier, expires_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *",
      u,
      post,
      amount,
      likes,
      multiplier,
      end.toISOString(),
    );
  });
};
export const settleBets = () => {
  let won = 0,
    lost = 0;
  const settle = (b: Tables["bets"] & { likes_count?: number }, win: boolean) => {
    const { id, user_id, post_id, amount, target_likes, likes_count } = b,
      payout = win ? Math.floor((amount * Math.round(b.multiplier * 100)) / 100) : 0,
      status = win ? "won" : "lost";
    tx(() => {
      run(
        "UPDATE bets SET status = ?, payout = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ?",
        status,
        payout,
        id,
      );
      if (win && b.status === "active")
        addCoins(
          user_id,
          payout,
          "bet_won",
          `ベット勝利！ bet#${id} ${amount}MSC → ${payout}MSC (${b.multiplier}倍)`,
          undefined,
          post_id,
        );
    });
    if (win) won++;
    else lost++;
    createNotification(user_id, user_id, "bet_result", post_id, undefined, {
      bet_id: id,
      status,
      payout,
      amount,
      target_likes,
      likes_count: win ? undefined : likes_count,
    });
  };
  const stuck = rows("SELECT * FROM bets WHERE status = 'settling'");
  for (const b of stuck)
    if (
      val(
        "SELECT 1 FROM transactions WHERE user_id = ? AND type = 'bet_won' AND related_post_id = ? AND description LIKE ? LIMIT 1",
        b.user_id,
        b.post_id,
        `%bet#${b.id} %`,
      )
    )
      settle(b, true);
    else run("UPDATE bets SET status = 'active' WHERE id = ?", b.id);
  const due = rows(
    "SELECT b.*, (SELECT COUNT(*) FROM likes l JOIN users lu ON lu.id = l.user_id WHERE l.post_id = b.post_id AND datetime(l.created_at) <= datetime(b.expires_at) AND l.user_id != b.user_id AND lu.email_verified = 1 AND datetime(lu.created_at) <= datetime(b.created_at, '-7 days')) AS likes_count FROM bets b JOIN posts p ON b.post_id = p.id WHERE b.status = 'active' AND datetime(b.expires_at) <= datetime('now')",
  );
  for (const b of due) settle(b, b.likes_count >= b.target_likes);
  if (stuck.length + due.length) saveDb();
  return { settled: won + lost, won, lost };
};
export const refundActiveBets = (where: string, id: number, skip?: number, reason = "投稿削除") => {
  for (const b of rows(
    `SELECT id, user_id, post_id, amount FROM bets WHERE ${PENDING} AND ${where}`,
    id,
  )) {
    run(
      "UPDATE bets SET status = 'refunded', payout = amount, settled_at = CURRENT_TIMESTAMP WHERE id = ?",
      b.id,
    );
    if (b.user_id === skip) continue;
    run(
      "INSERT OR IGNORE INTO wallets (user_id, balance, total_earned, total_spent) VALUES (?, 0, 0, 0)",
      b.user_id,
    );
    apply(
      b.user_id,
      b.amount,
      0,
      0,
      -b.amount,
      "bet_refund",
      `${reason}に伴うベット返金: ${b.amount}MSC bet#${b.id}`,
      null,
      b.post_id,
    );
  }
};
