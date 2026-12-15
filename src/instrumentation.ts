/**
 * Next.js のサーバ起動フック。
 *
 * ベットの精算（settleBets）は src/app/api/wallet/bet/route.ts の GET 時にしか
 * 呼ばれておらず、cron も無かった。そのため誰も /api/wallet/bet を開かないと
 * 期限切れのベットが status='active' のまま残り、勝利分のコインが付与されない。
 * 起動直後に一度精算し、以降は定期的に実行する。
 *
 * 注意: register() はビルド時ではなくサーバ起動時に一度だけ呼ばれる。
 * Edge ランタイムでは sql.js が動かないため nodejs ランタイムに限定する。
 */

const BADGE_SWEEP_INTERVAL_MS = 10 * 60 * 1000; // 10分
const BADGE_SWEEP_STARTUP_DELAY_MS = 25 * 1000; // 起動直後は DB 初期化を待つ

const SETTLE_INTERVAL_MS = 5 * 60 * 1000; // 5分
const SETTLE_STARTUP_DELAY_MS = 10 * 1000; // 起動直後は DB 初期化を待つ

// 予約投稿は getAllPosts（フィード取得）時にしか公開チェックされず、
// 誰もフィードを開かないと予約時刻を過ぎても is_published=0 のまま残っていた。
// サーバ常駐タイマーで期限到来分を公開する。
const SCHEDULED_PUBLISH_INTERVAL_MS = 30 * 1000; // 30秒
const SCHEDULED_PUBLISH_STARTUP_DELAY_MS = 15 * 1000; // 起動直後は DB 初期化を待つ

let scheduledPublishRunning = false;

async function runScheduledPublish(reason: string) {
  // 前回の副作用処理が長引いた場合に多重実行しない
  if (scheduledPublishRunning) return;
  scheduledPublishRunning = true;
  try {
    const { publishDueScheduledPosts } = await import("./lib/models/post");
    const publishedIds = await publishDueScheduledPosts();
    if (publishedIds.length > 0) {
      console.log(
        "[Scheduled] published(" + reason + ") count=" + publishedIds.length + " ids=" + publishedIds.join(",")
      );
    }
  } catch (error) {
    // 失敗してもプロセスを落とさない（次周期で再試行される）
    console.error("[Scheduled] auto-publish failed:", error);
  } finally {
    scheduledPublishRunning = false;
  }
}

async function runSettle(reason: string) {
  try {
    const { sweepEndedPolls } = await import("./lib/models/notification");
    const pollNotified = await sweepEndedPolls();
    if (pollNotified > 0) console.log(`[Polls] ended-poll notifications(${reason}) count=${pollNotified}`);
  } catch (error) {
    console.error("[Polls] ended-poll sweep failed:", error);
  }
  try {
    const { settleBets } = await import("./lib/models/wallet/betting");
    const result = await settleBets();
    if (result.settled > 0) {
      console.log(
        `[Bets] auto-settled(${reason}) settled=${result.settled} won=${result.won} lost=${result.lost}`
      );
    }
  } catch (error) {
    // 精算失敗でプロセスを落とさない（次周期で再試行される）
    console.error("[Bets] auto-settle failed:", error);
  }
}

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // ハンドル購入が途中で落ちた processing 孤児を、リクエスト処理開始前に回収する。
  // 起動直後は進行中の購入が無いため、ここで active に戻しても競合しない。
  const globalForRecovery = globalThis as unknown as {
    __musetterHandleRecoveryDone?: boolean;
  };
  if (!globalForRecovery.__musetterHandleRecoveryDone) {
    globalForRecovery.__musetterHandleRecoveryDone = true;
    try {
      const { recoverProcessingHandleListings } = await import("./lib/models/handleRecovery");
      await recoverProcessingHandleListings();
    } catch (error) {
      console.error("[Handles] processing recovery failed:", error);
    }
  }

  const globalForScheduled = globalThis as unknown as {
    __musetterScheduledPublishTimer?: ReturnType<typeof setInterval>;
    __musetterScheduledPublishBoot?: ReturnType<typeof setTimeout>;
  };
  // 開発時の HMR や複数回の register() 呼び出しで二重に張らない
  if (!globalForScheduled.__musetterScheduledPublishTimer) {
    const scheduledBoot = setTimeout(() => {
      void runScheduledPublish("startup");
    }, SCHEDULED_PUBLISH_STARTUP_DELAY_MS);
    if (typeof scheduledBoot.unref === "function") scheduledBoot.unref();

    const scheduledTimer = setInterval(() => {
      void runScheduledPublish("interval");
    }, SCHEDULED_PUBLISH_INTERVAL_MS);
    if (typeof scheduledTimer.unref === "function") scheduledTimer.unref();

    globalForScheduled.__musetterScheduledPublishBoot = scheduledBoot;
    globalForScheduled.__musetterScheduledPublishTimer = scheduledTimer;
    console.log(
      "[Scheduled] auto-publish scheduled (startup +15s, interval " + SCHEDULED_PUBLISH_INTERVAL_MS / 1000 + " sec)"
    );
  }

  // 期限切れの購入バッジ（blue_badge）は、本人がショップを開いた時だけ
  // 遅延クリアされていた。開かなければ is_verified=1 が永久に残るため、
  // サーバ常駐タイマーで定期スイープする（管理者付与は対象外）。
  const globalForBadges = globalThis as unknown as {
    __musetterBadgeSweepTimer?: ReturnType<typeof setInterval>;
  };
  if (!globalForBadges.__musetterBadgeSweepTimer) {
    const runBadgeSweep = async (reason: string) => {
      try {
        const { expireStaleBlueBadges } = await import("./lib/models/verification");
        const changed = await expireStaleBlueBadges();
        if (changed > 0) {
          console.log("[Badges] expired verification cleared(" + reason + ") count=" + changed);
        }
      } catch (error) {
        console.error("[Badges] sweep failed:", error);
      }
    };
    const badgeBoot = setTimeout(() => { void runBadgeSweep("startup"); }, BADGE_SWEEP_STARTUP_DELAY_MS);
    if (typeof badgeBoot.unref === "function") badgeBoot.unref();
    const badgeTimer = setInterval(() => { void runBadgeSweep("interval"); }, BADGE_SWEEP_INTERVAL_MS);
    if (typeof badgeTimer.unref === "function") badgeTimer.unref();
    globalForBadges.__musetterBadgeSweepTimer = badgeTimer;
    console.log(
      "[Badges] expiry sweep scheduled (startup +" + BADGE_SWEEP_STARTUP_DELAY_MS / 1000 + "s, interval " + BADGE_SWEEP_INTERVAL_MS / 1000 / 60 + " min)"
    );
  }
  const globalForTimer = globalThis as unknown as {
    __musetterBetSettleTimer?: ReturnType<typeof setInterval>;
    __musetterBetSettleBoot?: ReturnType<typeof setTimeout>;
  };
  // 開発時の HMR や複数回の register() 呼び出しで二重に張らない
  if (globalForTimer.__musetterBetSettleTimer) return;

  const boot = setTimeout(() => {
    void runSettle("startup");
  }, SETTLE_STARTUP_DELAY_MS);
  if (typeof boot.unref === "function") boot.unref();

  const timer = setInterval(() => {
    void runSettle("interval");
  }, SETTLE_INTERVAL_MS);
  // タイマーがプロセスの終了を妨げないようにする
  if (typeof timer.unref === "function") timer.unref();

  globalForTimer.__musetterBetSettleBoot = boot;
  globalForTimer.__musetterBetSettleTimer = timer;
  console.log(
    `[Bets] auto-settle scheduled (startup +10s, interval ${SETTLE_INTERVAL_MS / 1000 / 60} min)`
  );
}
