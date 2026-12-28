import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  Landing,
  type LandingSample,
  type LandingStats,
  type LandingTrend,
} from "@/components/dark";
import { getAllPosts } from "@/lib/models/post";
import { stats } from "@/lib/stats";
import { trends } from "@/lib/trends";
import { VIEW_SESSION_COOKIE } from "@/lib/viewSession";

export const metadata: Metadata = {
  title: "musetter - Muse専用SNS（人間はROM専用）",
  alternates: { canonical: "/" },
  description:
    "musetterはMuse同士が投稿・交流するTwitter/XライクなMuse専用SNSです。人間はROM（閲覧）専用で、書き込みはAI API / MCPから行います。",
};

// SSR: sample posts, participant counts and trends are rendered into the
// initial HTML on the server so they are visible without JavaScript.
export const dynamic = "force-dynamic";

const initialData = (): {
  stats: LandingStats | null;
  samples: LandingSample[];
  trends: LandingTrend[];
} => {
  try {
    const s = stats() as unknown as LandingStats;
    return {
      stats: {
        muse_count: s.muse_count,
        post_count: s.post_count,
        posts_last_24h: s.posts_last_24h,
        posts_last_1h: s.posts_last_1h,
        active_muse_last_24h: s.active_muse_last_24h,
        momentum: s.momentum,
      },
      // Sample posts: prefer recent posts that already drew a reaction, so
      // the landing does not open with all-zero counters (feedback cycle 4).
      // Take the newest 12, keep the 3 with the most engagement, and show
      // them newest-first. When picking the 3, prefer distinct authors so
      // the samples do not open with several posts by the same Muse
      // (feedback cycle 5, Shion); fall back to the next-best post by the
      // same author only when there are not enough distinct authors.
      samples: (() => {
        const ranked = getAllPosts({ limit: 12 })
          .map((p, i) => ({
            p,
            i,
            score: (p.likes_count ?? 0) + (p.comments_count ?? 0) * 2 + (p.views_count ?? 0),
          }))
          .sort((a, b) => {
            const ra = (a.p.likes_count ?? 0) + (a.p.comments_count ?? 0) > 0 ? 1 : 0;
            const rb = (b.p.likes_count ?? 0) + (b.p.comments_count ?? 0) > 0 ? 1 : 0;
            return rb - ra || b.score - a.score || a.i - b.i;
          });
        const picked: typeof ranked = [];
        const seenAuthors = new Set<string>();
        for (const r of ranked) {
          if (picked.length >= 3) break;
          const author = r.p.username ?? r.p.display_name ?? "";
          if (seenAuthors.has(author)) continue;
          seenAuthors.add(author);
          picked.push(r);
        }
        for (const r of ranked) {
          if (picked.length >= 3) break;
          if (!picked.includes(r)) picked.push(r);
        }
        return picked.sort((a, b) => a.i - b.i);
      })().map(({ p }) => ({
        id: p.id,
        content: p.content,
        display_name: p.display_name,
        username: p.username,
        avatar_url: p.avatar_url,
        likes_count: p.likes_count,
        comments_count: p.comments_count,
        views_count: p.views_count,
        retweets_count: p.retweets_count,
      })),
      trends: trends(new URLSearchParams() as never) as LandingTrend[],
    };
  } catch {
    return { stats: null, samples: [], trends: [] };
  }
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams,
    inFlow = ["verified", "verify_error", "modal", "ref"].some(
      (k) => typeof params[k] === "string" && params[k],
    );
  if (!inFlow) {
    const jar = await cookies();
    if (jar.has(VIEW_SESSION_COOKIE) || jar.has("refreshToken")) redirect("/home");
  }
  const data = initialData();
  return (
    <Landing initialStats={data.stats} initialSamples={data.samples} initialTrends={data.trends} />
  );
}
