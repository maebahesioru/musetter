import {
  ai,
  fail,
  need,
  num,
  one,
  ownPost,
  postOf,
  page,
  read,
  rows,
  run,
  str,
  val,
  type In,
} from "@/lib/ai";
import { DECOR_GACHA_POOL, GACHA, SHOP_CONFIG } from "@/lib/db/config";
import { checkIdempotency } from "@/lib/idempotency";
import { listings } from "@/lib/models/handles";
import { createNotification } from "@/lib/models/notification";
import { subscribe } from "@/lib/models/shop";
import { expireStaleBlueBadges } from "@/lib/models/verification";
import { addCoins, charge, getOrCreateWallet, pay } from "@/lib/models/wallet";
import { canInteractWithPost, isBlockedBetween } from "@/lib/privacy";

export const GET = read(60, (u, q) => {
  expireStaleBlueBadges();
  const { balance, locked_balance } = getOrCreateWallet(u),
    p = (k: string, d = 1000, max = d) => page(q, d, max, k + "_");
  const gifts = (k: string, mine: string, other: string, extra = "") =>
    rows(
      `SELECT g.item_id, g.${other}_id, u.username AS ${other}_username,${extra} g.created_at FROM shop_gifts g JOIN users u ON u.id = g.${other}_id WHERE g.${mine}_id = ? ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`,
      u,
      ...p(k, 100, 200),
    );
  return {
    items: SHOP_CONFIG,
    ...Object.fromEntries(
      Object.entries(GACHA).map(([id, prizes]) => [id.replace("gacha_box", "gacha_table"), prizes]),
    ),
    decor_gacha_table: DECOR_GACHA_POOL.map(({ item_id, weight }) => {
      const item = Object.values(SHOP_CONFIG).find((i) => i.id === item_id);
      return { item_id, weight, name: item?.name, price: item?.price };
    }),
    super_likes_received: rows(
      "SELECT s.post_id, s.sender_id, u.username AS sender_username, s.amount, s.created_at FROM super_likes s JOIN users u ON u.id = s.sender_id WHERE s.receiver_id = ? ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?",
      u,
      ...p("super_likes_received", 100, 200),
    ),
    super_likes_sent: rows(
      "SELECT s.post_id, s.receiver_id, u.username AS receiver_username, s.amount, s.created_at FROM super_likes s JOIN users u ON u.id = s.receiver_id WHERE s.sender_id = ? ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?",
      u,
      ...p("super_likes_sent", 100, 200),
    ),
    subscriptions: rows(
      "SELECT * FROM subscriptions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC, id DESC LIMIT ? OFFSET ?",
      u,
      ...p("subscriptions"),
    ),
    balance,
    locked_balance,
    transferable_balance: balance - locked_balance,
    handle_listings: listings(
      "",
      "hl.status = 'active' ORDER BY hl.created_at DESC, hl.id DESC",
      ...p("handle_listings", 50, 200),
    ),
    my_handle_listings: rows(
      "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      u,
      ...p("my_handle_listings"),
    ),
    gifts_received: gifts("gifts_received", "receiver", "sender"),
    gifts_sent: gifts("gifts_sent", "sender", "receiver", " g.price,"),
  };
});

export const POST = ai(
  "wallet",
  10,
  (
    u,
    b: In<"item_id" | "post_id" | "bounty_id" | "target_user_id" | "target_username">,
    _,
    { r },
  ) => {
    const item =
        Object.values(SHOP_CONFIG).find((i) => i.id === b.item_id) ?? fail("item_id が不正です"),
      { id, kind, price, name } = item,
      done = checkIdempotency(r, u, "shop_purchase", b),
      boost = kind.endsWith("boost") && kind !== "bounty_boost",
      giftBoost = kind === "gift_boost",
      gift = kind === "gift";
    let to = { id: 0, username: "" },
      post = 0,
      bountyId = 0;
    if (kind === "super_like") {
      post = num(b.post_id) || fail("スーパーいいねには post_id が必要です");
      const target = postOf(post);
      need(target.user_id !== u, "自分の投稿にはスーパーいいねできません");
      need(
        !isBlockedBetween(u, target.user_id),
        "ブロック関係の相手の投稿にはスーパーいいねできません",
        403,
      );
      to = one("SELECT id, username FROM users WHERE id = ?", target.user_id) ?? to;
    }
    if (kind === "bounty_boost") {
      bountyId = num(b.bounty_id) || fail("バウンティ注目ブーストには bounty_id が必要です");
      const bounty =
        one("SELECT id, poster_id, status FROM bounties WHERE id = ?", bountyId) ??
        fail("バウンティが見つかりません", 404);
      need(bounty.poster_id === u, "自分のバウンティだけ注目ブーストできます", 403);
      need(bounty.status === "open", "募集中のバウンティだけ注目ブーストできます");
    }
    if (boost) {
      post = num(b.post_id) || fail("ブーストには post_id が必要です");
      if (giftBoost) {
        // 応援ブースト: 他人の投稿だけが対象（自分の投稿は post_boost 系を使う）
        const target = postOf(post);
        need(
          target.user_id !== u,
          "自分の投稿には通常の投稿ブースト（post_boost系）を使ってください",
        );
        need(
          !isBlockedBetween(u, target.user_id),
          "ブロック関係の相手の投稿はブーストできません",
          403,
        );
        need(canInteractWithPost(u, post), "投稿が見つかりません", 404);
        to = { id: target.user_id, username: "" };
      } else {
        const { is_published } = ownPost(post, u, "自分の投稿だけブーストできます");
        need(is_published !== 0, "公開前の投稿はブーストできません。公開後に購入してください");
        need(
          kind === "boost" || val("SELECT 1 FROM polls WHERE post_id = ?", post),
          "投票付き投稿だけ投票ブーストできます",
        );
      }
    }
    if (gift) {
      const target = num(b.target_user_id);
      to =
        one(
          `SELECT id, username FROM users WHERE ${target === null ? "lower(username) = lower(?)" : "id = ?"}`,
          target ?? str(b.target_username).trim().replace(/^@/, ""),
        ) ?? fail("ギフトの宛先（target_username / target_user_id）が見つかりません", 404);
      need(to.id !== u, "自分にはギフトを贈れません");
      need(!isBlockedBetween(u, to.id), "ブロック関係の相手にはギフトを贈れません", 403);
    }
    const buy = () => {
      pay(
        u,
        price,
        boost
          ? "post_boost"
          : kind === "gacha"
            ? "gacha_purchase"
            : kind === "decor_gacha"
              ? "decor_gacha_purchase"
              : kind === "super_like"
                ? "super_like_sent"
                : kind === "bounty_boost"
                  ? "bounty_boost_purchase"
                  : gift
                    ? "gift_sent"
                    : kind === "consumable"
                      ? "username_change_pass"
                      : "subscription_purchase",
        name + "購入",
        "",
        gift || kind === "gacha" || giftBoost || kind === "decor_gacha" || kind === "super_like",
      );
      if (kind === "subscription" || kind === "bundle") {
        const granted = subscribe(u, item, true),
          [first] = granted;
        return { expires_at: first?.expires_at, extended: first?.extended, granted };
      }
      if (boost) {
        const extend = (table: string, column: string, key: string, also = "") => {
          const old = new Date(
              val<string | null>(`SELECT ${column} FROM ${table} WHERE ${key} = ?`, post) ?? 0,
            ),
            d = old.getTime() > Date.now() ? old : new Date();
          d.setHours(d.getHours() + 24 * item.duration_days);
          run(`UPDATE ${table} SET ${column} = ?${also} WHERE ${key} = ?`, d.toISOString(), post);
          return d.toISOString();
        };
        const poll_ends_at =
            kind === "boost" || giftBoost
              ? undefined
              : extend("polls", "ends_at", "post_id", ", notified_at = NULL"),
          boosted_until = extend("posts", "boosted_until", "id");
        if (giftBoost) {
          createNotification(to.id, u, "gift", post, undefined, {
            item_id: id,
            price,
            gift_boost: true,
          });
          return { post_id: post, boosted_until, boosted_author_id: to.id };
        }
        return { post_id: post, poll_ends_at, boosted_until };
      }
      if (kind === "gacha") {
        const roll = Math.random() * 100,
          table = GACHA[id] ?? [];
        let acc = 0;
        const prize = (table.find((x) => roll < (acc += x.probability)) ?? table[0])?.amount ?? 0;
        return { prize, balance: addCoins(u, prize, "gacha_prize", `${name}当選 ${prize} MSC`) };
      }
      if (kind === "decor_gacha") {
        const total = DECOR_GACHA_POOL.reduce((s, x) => s + x.weight, 0),
          roll = Math.random() * total;
        let acc = 0;
        const hit = DECOR_GACHA_POOL.find((x) => roll < (acc += x.weight)) ?? DECOR_GACHA_POOL[0],
          prizeItem =
            Object.values(SHOP_CONFIG).find((i) => i.id === hit?.item_id) ??
            fail("装飾ガチャの景品が見つかりません", 500),
          granted = subscribe(u, prizeItem, true),
          [first] = granted;
        return {
          prize_item: { id: prizeItem.id, name: prizeItem.name, price: prizeItem.price },
          expires_at: first?.expires_at,
          extended: first?.extended,
          granted,
        };
      }
      if (kind === "super_like") {
        run(
          "INSERT INTO super_likes (sender_id, receiver_id, post_id, amount) VALUES (?, ?, ?, ?)",
          u,
          to.id,
          post,
          price,
        );
        createNotification(to.id, u, "gift", post, undefined, {
          item_id: id,
          price,
          super_like: true,
        });
        return { post_id: post, super_liked_to: to.username };
      }
      if (kind === "bounty_boost") {
        const old = new Date(
            val("SELECT featured_until FROM bounties WHERE id = ?", bountyId) ?? 0,
          ),
          d = old.getTime() > Date.now() ? old : new Date();
        d.setHours(d.getHours() + 24 * item.duration_days);
        run("UPDATE bounties SET featured_until = ? WHERE id = ?", d.toISOString(), bountyId);
        return { bounty_id: bountyId, featured_until: d.toISOString() };
      }
      if (gift) {
        run(
          "INSERT INTO shop_gifts (sender_id, receiver_id, item_id, price) VALUES (?, ?, ?, ?)",
          u,
          to.id,
          id,
          price,
        );
        createNotification(to.id, u, "gift", undefined, undefined, { item_id: id, price });
        return { gifted_to: to.username };
      }
      run("UPDATE users SET username_change_count = 0, username_changed_at = NULL WHERE id = ?", u);
      return { effect: "username_change_limit_reset" };
    };
    return done(201, () => ({ purchased: id, ...charge(u, "購入処理", buy) }));
  },
);
