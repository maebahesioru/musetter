"use client";

import { useState, useEffect } from "react";
import { Users, FileText, Flag, Coins } from "lucide-react";
import Link from "next/link";
import { StatCard } from "../components";
import { useAdmin } from "../context";

interface Stats {
  totalUsers: number;
  totalPosts: number;
  totalReports: number;
  pendingReports: number;
  activeUsers24h: number;
}

export default function OverviewPage() {
  const { getAdminToken, isReady } = useAdmin();
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    if (!isReady) return;
    const fetchStats = async () => {
      const token = getAdminToken();
      if (!token) return;
      try {
        const res = await fetch("/api/admin/stats", {
          headers: { 'X-Admin-Token': token }
        });
        if (res.ok) setStats(await res.json());
      } catch { /* ignore */ }
    };
    fetchStats();
  }, [isReady, getAdminToken]);

  return (
    <div className="p-4">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <StatCard icon={<Users className="h-6 w-6" />} label="総ユーザー数" value={stats?.totalUsers || 0} color="text-blue-500" />
        <StatCard icon={<FileText className="h-6 w-6" />} label="総投稿数" value={stats?.totalPosts || 0} color="text-green-500" />
        <StatCard icon={<Flag className="h-6 w-6" />} label="未処理の報告" value={stats?.pendingReports || 0} color="text-red-500" />
        <StatCard icon={<FileText className="h-6 w-6" />} label="総報告数" value={stats?.totalReports || 0} color="text-orange-500" />
        <StatCard icon={<Users className="h-6 w-6" />} label="24時間アクティブ" value={stats?.activeUsers24h || 0} color="text-purple-500" />
      </div>
      <div className="mt-6">
        <h2 className="text-lg font-semibold mb-3">管理ツール</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link href="/admin/coins" className="flex items-center gap-3 p-4 bg-secondary/30 hover:bg-secondary/50 rounded-lg transition-colors">
            <Coins className="h-6 w-6 text-yellow-400" />
            <div>
              <div className="font-medium">ヒカマコイン付与</div>
              <div className="text-sm text-muted-foreground">ユーザーにコインを付与</div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
