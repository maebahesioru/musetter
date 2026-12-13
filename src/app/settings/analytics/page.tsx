"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { BarChart2, Eye, Heart, Repeat2, MessageCircle, Users, TrendingUp, Calendar, Loader2 } from "lucide-react";

interface AnalyticsData {
  totalPosts: number;
  totalImpressions: number;
  totalLikes: number;
  totalRetweets: number;
  totalReplies: number;
  totalFollowers: number;
  totalFollowing: number;
  engagementRate: string;
  topPosts: {
    id: number;
    content: string;
    impressions: number;
    likes: number;
    retweets: number;
    replies: number;
  }[];
  dailyStats: {
    date: string;
    impressions: number;
    engagements: number;
  }[];
}

export default function AnalyticsPage() {
  const router = useRouter();
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<"7d" | "28d" | "90d">("28d");

  useEffect(() => {
    const fetchAnalytics = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/analytics?userId=${userId}&period=${period}`);
        if (res.ok) {
          const data = await res.json();
          setAnalytics(data);
        }
      } catch (error) {
        console.error("Failed to fetch analytics:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchAnalytics();
  }, [period]);

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[600px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="flex-1 border-r border-border max-w-[600px] flex items-center justify-center">
        <p className="text-muted-foreground">アナリティクスデータがありません</p>
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <h2 className="px-4 py-3 text-xl font-bold">アナリティクス</h2>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          アカウントのパフォーマンスを確認
        </p>
        <div className="px-4 pb-3 flex gap-2">
          {[
            { value: "7d", label: "7日間" },
            { value: "28d", label: "28日間" },
            { value: "90d", label: "90日間" },
          ].map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => setPeriod(p.value as typeof period)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                period === p.value ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/80"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 p-4">
        <StatCard icon={<Eye className="h-5 w-5" />} label="インプレッション" value={analytics.totalImpressions.toLocaleString()} color="text-blue-500" />
        <StatCard icon={<TrendingUp className="h-5 w-5" />} label="エンゲージメント率" value={analytics.engagementRate} color="text-green-500" />
        <StatCard icon={<Heart className="h-5 w-5" />} label="いいね" value={analytics.totalLikes.toLocaleString()} color="text-pink-500" />
        <StatCard icon={<Repeat2 className="h-5 w-5" />} label="リポスト" value={analytics.totalRetweets.toLocaleString()} color="text-green-500" />
        <StatCard icon={<MessageCircle className="h-5 w-5" />} label="返信" value={analytics.totalReplies.toLocaleString()} color="text-blue-500" />
        <StatCard icon={<Users className="h-5 w-5" />} label="フォロワー" value={analytics.totalFollowers.toLocaleString()} color="text-purple-500" />
      </div>

      <div className="px-4 py-3 border-t border-border">
        <div className="flex items-center gap-2 mb-2">
          <BarChart2 className="h-5 w-5 text-muted-foreground" />
          <span className="font-bold">投稿</span>
        </div>
        <p className="text-3xl font-bold">{analytics.totalPosts}</p>
        <p className="text-sm text-muted-foreground">この期間の投稿数</p>
      </div>

      {analytics.topPosts.length > 0 && (
        <div className="border-t border-border">
          <h3 className="px-4 py-3 font-bold">トップ投稿</h3>
          {analytics.topPosts.map((post) => (
            <div key={post.id} className="px-4 py-3 border-b border-border hover:bg-secondary/50 cursor-pointer" onClick={() => router.push(`/post/${post.id}`)}>
              <p className="text-sm line-clamp-2 mb-2">{post.content}</p>
              <div className="flex gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{post.impressions.toLocaleString()}</span>
                <span className="flex items-center gap-1"><Heart className="h-3 w-3" />{post.likes.toLocaleString()}</span>
                <span className="flex items-center gap-1"><Repeat2 className="h-3 w-3" />{post.retweets.toLocaleString()}</span>
                <span className="flex items-center gap-1"><MessageCircle className="h-3 w-3" />{post.replies.toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {analytics.dailyStats.length > 0 && (
        <div className="border-t border-border p-4">
          <h3 className="font-bold mb-4 flex items-center gap-2"><Calendar className="h-5 w-5" />日別統計</h3>
          <div className="space-y-2">
            {analytics.dailyStats.slice(0, 7).map((day) => (
              <div key={day.date} className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground w-20">{new Date(day.date).toLocaleDateString("ja-JP", { month: "short", day: "numeric" })}</span>
                <div className="flex-1 h-4 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, (day.impressions / Math.max(...analytics.dailyStats.map(d => d.impressions))) * 100)}%` }} />
                </div>
                <span className="text-sm font-medium w-16 text-right">{day.impressions.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <div className={`flex items-center gap-2 mb-2 ${color}`}>{icon}<span className="text-sm text-muted-foreground">{label}</span></div>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}