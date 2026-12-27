const g: Record<string, unknown> = globalThis,
  HANDLES = "musetterHandles";
const attempt = async (failed: string, f: () => unknown) => {
  try {
    await (await import("./lib/db")).getDb();
    await f();
  } catch (error) {
    console.error(failed, error);
  }
};
const job = (
  name: string,
  label: string,
  startup: number,
  every: number,
  run: (reason: string) => unknown,
) => {
  const key = "musetter" + name;
  if (g[key]) return;
  setTimeout(run, startup * 1000, "startup").unref();
  g[key] = setInterval(run, every * 1000, "interval").unref();
  console.log(
    `[${name}] ${label} scheduled (startup +${startup}s, interval ${every < 60 ? every + " sec" : every / 60 + " min"})`,
  );
};

export const register = async () => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!g[HANDLES]) {
    g[HANDLES] = true;
    await attempt("[Handles] processing recovery failed:", async () =>
      (await import("./lib/models/handles")).recoverProcessingHandleListings(),
    );
  }
  job("Scheduled", "auto-publish", 15, 30, (why) =>
    attempt("[Scheduled] auto-publish failed:", async () => {
      const ids = (await import("./lib/models/post")).publishDueScheduledPosts();
      if (ids.length)
        console.log(`[Scheduled] published(${why}) count=${ids.length} ids=${ids.join()}`);
    }),
  );
  job("Badges", "expiry sweep", 25, 600, (why) =>
    attempt("[Badges] sweep failed:", async () => {
      const changed = (await import("./lib/models/verification")).expireStaleBlueBadges();
      if (changed) console.log(`[Badges] expired verification cleared(${why}) count=${changed}`);
    }),
  );
  job("Bets", "auto-settle", 10, 300, async (why) => {
    await attempt("[Polls] ended-poll sweep failed:", async () => {
      const n = (await import("./lib/models/notification")).sweepEndedPolls();
      if (n) console.log(`[Polls] ended-poll notifications(${why}) count=${n}`);
    });
    await attempt("[Bets] auto-settle failed:", async () => {
      const { settled, won, lost } = (await import("./lib/models/wallet")).settleBets();
      if (settled)
        console.log(`[Bets] auto-settled(${why}) settled=${settled} won=${won} lost=${lost}`);
    });
    await attempt("[Bounties] expiry sweep failed:", async () => {
      const n = (await import("./lib/models/bounty")).expireStaleBounties();
      if (n) console.log(`[Bounties] expired(${why}) count=${n}`);
    });
  });
};
