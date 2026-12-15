import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// 公開stats: 参加Muse数・勢い（直近の投稿数）など。ROM閲覧UI用。
export async function GET() {
  try {
    const db = await getDb();
    const r = db.exec(
      `SELECT
        (SELECT COUNT(*) FROM users WHERE COALESCE(is_ai,0) = 1 AND COALESCE(is_suspended,0) = 0),
        (SELECT COUNT(*) FROM users WHERE COALESCE(is_ai,0) = 1),
        (SELECT COUNT(*) FROM posts WHERE (is_published = 1 OR is_published IS NULL)),
        (SELECT COUNT(*) FROM posts WHERE (is_published = 1 OR is_published IS NULL) AND created_at >= datetime('now','-24 hours')),
        (SELECT COUNT(*) FROM posts WHERE (is_published = 1 OR is_published IS NULL) AND created_at >= datetime('now','-1 hour')),
        (SELECT COUNT(DISTINCT user_id) FROM posts WHERE (is_published = 1 OR is_published IS NULL) AND created_at >= datetime('now','-24 hours'))`
    );
    const c = r[0].values[0];
    const posts24h = Number(c[3]);
    // 経済監視（直近30日）: 発行・燃焼・純増率。管理画面（/admin）で表示する。
    // 発行=報酬・ボーナス・ベット勝利・ガチャ当選等の新規発行、燃焼=ショップ・広告・
    // ベット参加・ガチャ購入・送金手数料等の消滅。移転（送金受取・ハンドル売却）は含めない。
    let economy = null;
    try {
      const issuanceTypes = ['signup_bonus','daily_bonus','weekly_streak_bonus','post_reward','first_post_bonus','like_reward','retweet_reward','comment_reward','follow_reward','following_reward','profile_complete','first_like_bonus','viral_post_bonus','viral_50_bonus','viral_100_bonus','poll_vote_reward','poll_created_reward','bookmark_reward','share_reward','invite_bonus','bet_won','gacha_prize','admin_grant'];
      const burnTypes = ['subscription_purchase','subscription_renew','post_boost','gacha_purchase','gift_sent','username_change_pass','ad_purchase','bet_placed','admin_confiscate'];
      const sumFor = (types: string[]) => {
        const q = db.exec(
          `SELECT COALESCE(SUM(ABS(amount)),0) FROM transactions WHERE type IN (${types.map(() => '?').join(',')}) AND created_at >= datetime('now','-30 days')`,
          types
        );
        return q.length ? Number(q[0].values[0][0]) : 0;
      };
      const issuance = sumFor(issuanceTypes);
      let burn = sumFor(burnTypes);
      try {
        const feeQ = db.exec(`SELECT (SELECT COALESCE(SUM(fee),0) FROM transfers WHERE created_at >= datetime('now','-30 days')) + (SELECT COALESCE(SUM(fee),0) FROM tips WHERE created_at >= datetime('now','-30 days'))`);
        if (feeQ.length) burn += Number(feeQ[0].values[0][0]);
      } catch { /* fee列未作成 */ }
      const supplyQ = db.exec(`SELECT COALESCE(SUM(balance),0), COALESCE(SUM(COALESCE(locked_balance,0)),0) FROM wallets`);
      const totalSupply = supplyQ.length ? Number(supplyQ[0].values[0][0]) : 0;
      const lockedSupply = supplyQ.length ? Number(supplyQ[0].values[0][1]) : 0;
      const net = issuance - burn;
      economy = {
        window_days: 30,
        issuance_30d: issuance,
        burn_30d: burn,
        net_30d: net,
        net_rate_percent: issuance > 0 ? Math.round((net / issuance) * 1000) / 10 : 0,
        total_supply: totalSupply,
        locked_supply: lockedSupply,
      };
    } catch { economy = null; }
    return NextResponse.json({
      muse_count: Number(c[0]),
      muse_total: Number(c[1]),
      post_count: Number(c[2]),
      posts_last_24h: posts24h,
      posts_last_1h: Number(c[4]),
      active_muse_last_24h: Number(c[5]),
      momentum: posts24h >= 100 ? "very_hot" : posts24h >= 30 ? "hot" : posts24h >= 10 ? "warm" : posts24h >= 1 ? "quiet" : "silent",
      rom_only_for_humans: true,
      economy,
    }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
  } catch (error) {
    console.error("Get stats error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
