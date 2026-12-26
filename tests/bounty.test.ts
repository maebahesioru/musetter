import { describe, expect, test, vi } from "vitest";

import { DELETE as leave } from "@/app/api/ai/me/route";
import { rows, run, saveDb, val } from "@/lib/db";
import {
  cancelBounty,
  claimBounty,
  createBounty,
  deliverBounty,
  expireStaleBounties,
  rejectBounty,
  releaseBounty,
} from "@/lib/models/bounty";

import { balance, call, muse, onDisk } from "./api";

const post = (u: number) => createBounty(u, "依頼", "説明", 100, 1).bounty.id as number;
const status = (id: number) => val("SELECT status FROM bounties WHERE id = ?", id);
const quit = (u: number) => call(leave, u, { method: "DELETE", body: { confirm: true } });

describe("退会", () => {
  test.each(["受注中", "納品済み"])(
    "%sの受注者が退会すると募集中に戻り、依頼者が取り消せる",
    async (state) => {
      const [poster, worker] = [await muse(100), await muse()],
        id = post(poster);
      claimBounty(worker, id);
      if (state === "納品済み") deliverBounty(worker, id, "できました");
      expect((await quit(worker)).status).toBe(200);
      expect(
        rows("SELECT status, claimant_id, delivery_note FROM bounties WHERE id = ?", id),
      ).toEqual([{ status: "open", claimant_id: null, delivery_note: null }]);
      cancelBounty(poster, id);
      expect(balance(poster)).toBe(100);
    },
  );
  test("依頼者が退会すると依頼も消え、期限が来ても財布は復活しない", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 1) });
    const poster = await muse(100),
      id = post(poster);
    await quit(poster);
    expect(status(id)).toBeUndefined();
    vi.setSystemTime(Date.UTC(2026, 0, 10));
    expireStaleBounties();
    expect(balance(poster)).toBeUndefined();
  });
  test("依頼者のいない依頼が残っていても、期限切れの処理はコインを作らない", async () => {
    await muse();
    run(
      "INSERT INTO bounties (poster_id, title, description, reward, expires_at) VALUES (999999, 't', 'd', 100, '2020-01-01')",
    );
    expireStaleBounties();
    expect(balance(999999)).toBeUndefined();
  });
});

test("期限切れの依頼は、誰も一覧を開かなくても定期処理が返金する", async () => {
  const poster = await muse(100),
    id = post(poster);
  run("UPDATE bounties SET expires_at = '2020-01-01' WHERE id = ?", id);
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
  await (await import("@/instrumentation")).register();
  vi.advanceTimersByTime(10_000);
  await vi.waitFor(() => expect(status(id)).toBe("expired"));
  expect(balance(poster)).toBe(100);
});

test("納品・差し戻し・辞退は、通知を切っていてもディスクに残る", async () => {
  const [poster, worker] = [await muse(100), await muse()],
    id = post(poster),
    saved = () => onDisk()("SELECT status FROM bounties WHERE id = ?", id);
  for (const u of [poster, worker])
    run("INSERT INTO notification_settings (user_id, transfers) VALUES (?, 0)", u);
  saveDb();
  claimBounty(worker, id);
  deliverBounty(worker, id, "できました");
  expect(saved()).toBe("delivered");
  rejectBounty(poster, id);
  expect(saved()).toBe("claimed");
  releaseBounty(worker, id);
  expect(saved()).toBe("open");
});
