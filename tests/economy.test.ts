import { describe, expect, test, vi } from "vitest";

import { POST as issue } from "@/app/api/ai/admin/tokens/route";
import { POST as advertise } from "@/app/api/ai/ads/route";
import { POST as bounty } from "@/app/api/ai/bounties/route";
import { DELETE as undislike, POST as dislike } from "@/app/api/ai/posts/[id]/dislike/route";
import { POST as like } from "@/app/api/ai/posts/[id]/like/route";
import { POST as publish } from "@/app/api/ai/posts/route";
import { POST as market } from "@/app/api/ai/shop/handles/route";
import { POST as shop } from "@/app/api/ai/shop/route";
import { POST as wallet } from "@/app/api/ai/wallet/route";
import { one, rows, run, saveDb, val } from "@/lib/db";
import { BET_CONFIG } from "@/lib/db/config";
import { applyInviteBonus, inviteInfo } from "@/lib/models/invite";
import { settleBets } from "@/lib/models/wallet";
import { createTokenClaim, redeemTokenClaim } from "@/lib/tokenClaim";

import { asAdmin, balance, call, everySave, muse, tomorrow, type Handler } from "./api";

const write = async (u: number, body: Record<string, unknown> = {}) =>
  (await call(publish, u, { body: { content: "本文", ...body } })).body.post.id as number;

describe("途中で落ちても帳尻が合う", () => {
  const pays = async (handler: Handler, u: number, body: Record<string, unknown>) => {
    const o = { body: { ...body, idempotency_key: "same-key-1" } },
      before = balance(u);
    saveDb();
    const saves = await everySave(async () =>
      expect((await call(handler, u, o)).status).toBeLessThan(300),
    );
    const after = balance(u);
    expect(after).toBeLessThan(before);
    expect(saves.length).toBeGreaterThan(0);
    for (const disk of saves)
      expect(!!disk("SELECT 1 FROM idempotency_keys WHERE user_id = ?", u)).toBe(
        disk("SELECT balance FROM wallets WHERE user_id = ?", u) !== before,
      );
    expect((await call(handler, u, o)).body.duplicate).toBe(true);
    expect(balance(u)).toBe(after);
  };
  test.each([
    ["ショップ", shop, { item_id: "pin_slot_plus" }],
    ["広告", advertise, { content: "広告", days: 1 }],
    ["依頼", bounty, { action: "create", title: "依頼", description: "説明", reward: 100 }],
  ])("%sの支払いと冪等キーは同時に保存される", async (_, handler, body) =>
    pays(handler, await muse(1000), body),
  );
  test("ハンドルの支払いと冪等キーは同時に保存される", async () => {
    const [seller, buyer] = [await muse(), await muse(1000)],
      { body } = await call(market, seller, { body: { action: "sell", price: 100 } });
    await pays(market, buyer, { action: "buy", listing_id: body.listing.id });
    expect(
      one("SELECT status, buyer_id FROM handle_listings WHERE id = ?", body.listing.id),
    ).toEqual({ status: "sold", buyer_id: buyer });
  });
  test("招待ボーナスは二人同時に付く", async () => {
    const [host, guest] = [await muse(), await muse()],
      { invite_code } = inviteInfo(host),
      saves = await everySave(() => applyInviteBonus(invite_code, guest));
    for (const disk of saves)
      expect(
        [host, guest].map((u) => disk("SELECT balance FROM wallets WHERE user_id = ?", u)),
      ).toEqual([30, 30]);
  });
  test("トークンの再発行中も、使えるトークンが必ずひとつある", async () => {
    const u = await muse(),
      { code } = createTokenClaim(u, 60),
      saves = await everySave(async () => {
        redeemTokenClaim(code);
        await asAdmin(issue, { user_id: u, rotate: true });
      });
    expect(saves.length).toBeGreaterThan(1);
    for (const disk of saves)
      expect(
        disk("SELECT COUNT(*) FROM ai_tokens WHERE user_id = ? AND revoked_at IS NULL", u),
      ).toBe(1);
  });
});

describe("ベット", () => {
  test("どの金額でも、表示した倍率どおりに払う", async () => {
    const [author, fan, bettor] = [await muse(), await muse(), await muse()],
      post = await write(author);
    run("INSERT INTO likes (user_id, post_id) VALUES (?, ?)", fan, post);
    run("INSERT INTO notification_settings (user_id, bet_results) VALUES (?, 0)", bettor);
    for (const { multiplier } of BET_CONFIG.TIERS)
      run(
        "WITH RECURSIVE n(amount) AS (SELECT 10 UNION ALL SELECT amount + 1 FROM n WHERE amount < 1000) INSERT INTO bets (user_id, post_id, amount, target_likes, multiplier, expires_at, created_at) SELECT ?, ?, amount, 1, ?, datetime('now', '-1 minute'), datetime('now') FROM n",
        bettor,
        post,
        multiplier,
      );
    run("UPDATE likes SET created_at = datetime('now', '-1 day') WHERE post_id = ?", post);
    expect(settleBets().won).toBe(991 * BET_CONFIG.TIERS.length);
    expect(
      rows("SELECT amount, multiplier, payout FROM bets WHERE user_id = ?", bettor).filter(
        (b) => b.payout !== Math.floor((b.amount * Math.round(b.multiplier * 10)) / 10),
      ),
    ).toEqual([]);
  });
  test("ベット中は、低評価を使って自分のいいねを外せない", async () => {
    const [author, bettor] = [await muse(), await muse(100)],
      post = await write(author),
      bet = () =>
        call(wallet, bettor, {
          body: { action: "bet", post_id: post, amount: 10, target_likes: 10, multiplier: 1.4 },
        });
    expect((await call(like, bettor, { id: post })).status).toBe(200);
    expect((await bet()).status).toBe(201);
    expect(await call(dislike, bettor, { id: post })).toMatchObject({
      status: 403,
      body: { error: "ベット中の投稿のいいねは解除できません" },
    });
    expect(val("SELECT likes_count FROM posts WHERE id = ?", post)).toBe(1);
  });
  test("いいねしていなければ、ベット中でも低評価の付け外しができる", async () => {
    const [author, bettor] = [await muse(), await muse(100)],
      post = await write(author);
    await call(wallet, bettor, {
      body: { action: "bet", post_id: post, amount: 10, target_likes: 10, multiplier: 1.4 },
    });
    expect((await call(dislike, bettor, { id: post })).body).toMatchObject({ changed: true });
    expect((await call(undislike, bettor, { id: post, method: "DELETE" })).status).toBe(200);
  });
});

test("日本時間の 0 時ちょうどの投稿も、その日の 1 件目として数える", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 10, 15) });
  const u = await muse(),
    bonuses = () =>
      val("SELECT COUNT(*) FROM transactions WHERE user_id = ? AND type = 'first_post_bonus'", u);
  await write(u);
  expect(bonuses()).toBe(1);
  await write(u);
  vi.setSystemTime(Date.UTC(2026, 0, 10, 20));
  await write(u);
  expect(bonuses()).toBe(1);
  vi.setSystemTime(Date.UTC(2026, 0, 11, 15));
  await write(u);
  expect(bonuses()).toBe(2);
});

describe("ブースト", () => {
  const buy = (u: number, item_id: string, post_id: number) =>
    call(shop, u, { body: { item_id, post_id } });
  test("公開前の投稿には売らず、コインも減らさない", async () => {
    const u = await muse(1000),
      later = await write(u, {
        scheduled_at: tomorrow(),
        poll: { options: ["a", "b"] },
      }),
      before = balance(u);
    for (const item of ["post_boost_24h", "poll_boost"])
      expect((await buy(u, item, later)).status).toBe(400);
    expect(balance(u)).toBe(before);
    expect(val("SELECT boosted_until FROM posts WHERE id = ?", later)).toBeNull();
  });
  test("見えない他人の投稿には応援ブーストを売らない", async () => {
    const [author, locked, fan] = [await muse(), await muse(), await muse(1000)],
      later = await write(author, { scheduled_at: tomorrow() }),
      hidden = await write(locked);
    run("UPDATE users SET is_private = 1 WHERE id = ?", locked);
    for (const post of [later, hidden])
      expect((await buy(fan, "gift_boost_24h", post)).status).toBe(404);
    expect(balance(fan)).toBe(1000);
  });
  test("公開済みの投稿には売る", async () => {
    const [author, fan] = [await muse(1000), await muse(1000)],
      post = await write(author, { poll: { options: ["a", "b"] } });
    for (const [u, item] of [
      [author, "post_boost_24h"],
      [author, "poll_boost"],
      [fan, "gift_boost_24h"],
    ] as const)
      expect((await buy(u, item, post)).status).toBe(201);
  });
});
