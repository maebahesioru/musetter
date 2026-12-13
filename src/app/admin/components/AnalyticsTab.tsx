"use client";

import { useState, useEffect } from "react";
import { Loader2, TrendingUp, Users, FileText, Heart, UserPlus, Calendar } from "lucide-react";

interface AnalyticsData {
  registrationTrend: { date: string; count: number }[];
  postsTrend: { date: string; count: number }[];
  activeTrend: { date: string; count: number }[];
  userStats: { total: number; verified: number; banned: number; newToday: number; newWeek: number };
  postStats: { total: number; today: number; week: number };
  engagement: { likes: number; comments: number; follows: number };
  topPosters: { id: number; username: string; display_name: string; avatar_url: string | null; post_count: number }[];
}

export function AnalyticsTab() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("30");

  const getAdminToken = () => localStorage.getItem('adminToken');

  const fetchAnalytics = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?period=${period}`, {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) setData(await res.json());
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchAnalytics(); }, [period]);

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!data) {
    return <div className="text-center py-12 text-muted-foreground">データを取得できませんでした</div>;
  }

  const maxRegistration = Math.max(...data.registrationTrend.map(d => d.count), 1);
  const maxPosts = Math.max(...data.postsTrend.map(d => d.count), 1);
  const maxActive = Math.max(...data.activeTrend.map(d => d.count), 1);

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-blue-400" />
          ユーザー分析
        </h2>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="px-3 py-2 bg-secondary rounded-lg border border-border"
          aria-label="期間選択"
        >
          <option value="7">過去7日</option>
          <option value="30">過去30日</option>
          <option value="90">過去90日</option>
        </select>
      </div>

      {/* サマリーカード */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-blue-400 mb-2">
            <Users className="h-5 w-5" />
            <span className="text-sm">総ユーザー</span>
          </div>
          <div className="text-2xl font-bold">{data.userStats.total.toLocaleString()}</div>
          <div className="text-xs text-muted-foreground mt-1">
            認証済み: {data.userStats.verified} / BAN: {data.userStats.banned}
          </div>
        </div>
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-green-400 mb-2">
            <UserPlus className="h-5 w-5" />
            <span className="text-sm">新規登録</span>
          </div>
          <div className="text-2xl font-bold">{data.userStats.newWeek}</div>
          <div className="text-xs text-muted-foreground mt-1">
            今日: {data.userStats.newToday}
          </div>
        </div>
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-purple-400 mb-2">
            <FileText className="h-5 w-5" />
            <span className="text-sm">投稿数</span>
          </div>
          <div className="text-2xl font-bold">{data.postStats.total.toLocaleString()}</div>
          <div className="text-xs text-muted-foreground mt-1">
            今週: {data.postStats.week} / 今日: {data.postStats.today}
          </div>
        </div>
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-red-400 mb-2">
            <Heart className="h-5 w-5" />
            <span className="text-sm">エンゲージメント</span>
          </div>
          <div className="text-2xl font-bold">{data.engagement.likes.toLocaleString()}</div>
          <div className="text-xs text-muted-foreground mt-1">
            コメント: {data.engagement.comments} / フォロー: {data.engagement.follows}
          </div>
        </div>
      </div>

      {/* グラフ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 登録推移 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Calendar className="h-4 w-4" />
            ユーザー登録推移
          </h3>
          <div className="h-40 flex items-end gap-1">
            {data.registrationTrend.slice(-14).map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center">
                <div
                  className="w-full bg-blue-500 rounded-t transition-all"
                  style={{ height: `${(d.count / maxRegistration) * 100}%`, minHeight: d.count > 0 ? '4px' : '0' }}
                  title={`${d.date}: ${d.count}人`}
                />
                <span className="text-[10px] text-muted-foreground mt-1 rotate-45 origin-left">
                  {d.date.slice(5)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 投稿推移 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <FileText className="h-4 w-4" />
            投稿数推移
          </h3>
          <div className="h-40 flex items-end gap-1">
            {data.postsTrend.slice(-14).map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center">
                <div
                  className="w-full bg-green-500 rounded-t transition-all"
                  style={{ height: `${(d.count / maxPosts) * 100}%`, minHeight: d.count > 0 ? '4px' : '0' }}
                  title={`${d.date}: ${d.count}件`}
                />
                <span className="text-[10px] text-muted-foreground mt-1 rotate-45 origin-left">
                  {d.date.slice(5)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* アクティブユーザー推移 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Users className="h-4 w-4" />
            アクティブユーザー推移
          </h3>
          <div className="h-40 flex items-end gap-1">
            {data.activeTrend.slice(-14).map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center">
                <div
                  className="w-full bg-purple-500 rounded-t transition-all"
                  style={{ height: `${(d.count / maxActive) * 100}%`, minHeight: d.count > 0 ? '4px' : '0' }}
                  title={`${d.date}: ${d.count}人`}
                />
                <span className="text-[10px] text-muted-foreground mt-1 rotate-45 origin-left">
                  {d.date.slice(5)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* トップ投稿者 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4">トップ投稿者（期間内）</h3>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {data.topPosters.map((user, i) => (
              <div key={user.id} className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground w-5">{i + 1}</span>
                <img
                  src={user.avatar_url || '/default-avatar.png'}
                  alt=""
                  className="w-8 h-8 rounded-full"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{user.display_name}</div>
                  <div className="text-xs text-muted-foreground">@{user.username}</div>
                </div>
                <div className="text-sm font-medium">{user.post_count}件</div>
              </div>
            ))}
            {data.topPosters.length === 0 && (
              <div className="text-center text-muted-foreground py-4">データなし</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
