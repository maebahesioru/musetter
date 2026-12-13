"use client";

import { useState, useEffect } from "react";
import { Loader2, Activity, Clock, AlertTriangle, Zap, RefreshCw } from "lucide-react";

interface ApiStatsData {
  endpointStats: { endpoint: string; method: string; count: number; avg_time: number }[];
  hourlyTrend: { hour: string; count: number }[];
  statusDistribution: { status_code: number; count: number }[];
  summary: { totalRequests: number; errorRequests: number; errorRate: string; avgResponseTime: number };
  slowEndpoints: { endpoint: string; method: string; avg_time: number; count: number }[];
}

export function ApiStatsTab() {
  const [data, setData] = useState<ApiStatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("24");

  const getAdminToken = () => localStorage.getItem('adminToken');

  const fetchStats = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/api-stats?period=${period}`, {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) setData(await res.json());
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchStats(); }, [period]);

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!data) {
    return <div className="text-center py-12 text-muted-foreground">データを取得できませんでした</div>;
  }

  const getStatusColor = (code: number) => {
    if (code < 300) return 'bg-green-500';
    if (code < 400) return 'bg-blue-500';
    if (code < 500) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const getMethodColor = (method: string) => {
    switch (method) {
      case 'GET': return 'text-green-400';
      case 'POST': return 'text-blue-400';
      case 'PUT': return 'text-yellow-400';
      case 'PATCH': return 'text-orange-400';
      case 'DELETE': return 'text-red-400';
      default: return 'text-gray-400';
    }
  };

  const maxHourly = Math.max(...data.hourlyTrend.map(d => d.count), 1);

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Activity className="h-5 w-5 text-cyan-400" />
          API使用状況
        </h2>
        <div className="flex items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 bg-secondary rounded-lg border border-border"
            aria-label="期間選択"
          >
            <option value="1">過去1時間</option>
            <option value="6">過去6時間</option>
            <option value="24">過去24時間</option>
            <option value="72">過去3日</option>
          </select>
          <button onClick={fetchStats} className="p-2 hover:bg-secondary rounded-lg" title="更新">
            <RefreshCw className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* サマリー */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-cyan-400 mb-2">
            <Activity className="h-5 w-5" />
            <span className="text-sm">総リクエスト</span>
          </div>
          <div className="text-2xl font-bold">{data.summary.totalRequests.toLocaleString()}</div>
        </div>
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-red-400 mb-2">
            <AlertTriangle className="h-5 w-5" />
            <span className="text-sm">エラー率</span>
          </div>
          <div className="text-2xl font-bold">{data.summary.errorRate}%</div>
          <div className="text-xs text-muted-foreground">{data.summary.errorRequests}件のエラー</div>
        </div>
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-yellow-400 mb-2">
            <Clock className="h-5 w-5" />
            <span className="text-sm">平均応答時間</span>
          </div>
          <div className="text-2xl font-bold">{data.summary.avgResponseTime}ms</div>
        </div>
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-orange-400 mb-2">
            <Zap className="h-5 w-5" />
            <span className="text-sm">遅いAPI</span>
          </div>
          <div className="text-2xl font-bold">{data.slowEndpoints.length}</div>
          <div className="text-xs text-muted-foreground">&gt;500ms</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 時間別推移 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4">時間別リクエスト数</h3>
          <div className="h-32 flex items-end gap-1">
            {data.hourlyTrend.slice(-12).map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center">
                <div
                  className="w-full bg-cyan-500 rounded-t transition-all"
                  style={{ height: `${(d.count / maxHourly) * 100}%`, minHeight: d.count > 0 ? '4px' : '0' }}
                  title={`${d.hour}: ${d.count}件`}
                />
                <span className="text-[9px] text-muted-foreground mt-1">
                  {d.hour.slice(11, 13)}時
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* ステータスコード分布 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4">ステータスコード分布</h3>
          <div className="space-y-2">
            {data.statusDistribution.slice(0, 6).map((s) => {
              const total = data.statusDistribution.reduce((a, b) => a + b.count, 0);
              const percent = total > 0 ? (s.count / total) * 100 : 0;
              return (
                <div key={s.status_code} className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-xs rounded ${getStatusColor(s.status_code)} text-white`}>
                    {s.status_code}
                  </span>
                  <div className="flex-1 h-4 bg-secondary rounded overflow-hidden">
                    <div
                      className={`h-full ${getStatusColor(s.status_code)}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="text-sm w-16 text-right">{s.count}</span>
                </div>
              );
            })}
            {data.statusDistribution.length === 0 && (
              <div className="text-center text-muted-foreground py-4">データなし</div>
            )}
          </div>
        </div>

        {/* エンドポイント別 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border md:col-span-2">
          <h3 className="font-medium mb-4">エンドポイント別アクセス数</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-2 px-2">エンドポイント</th>
                  <th className="text-left py-2 px-2">メソッド</th>
                  <th className="text-right py-2 px-2">リクエスト数</th>
                  <th className="text-right py-2 px-2">平均応答時間</th>
                </tr>
              </thead>
              <tbody>
                {data.endpointStats.slice(0, 15).map((e, i) => (
                  <tr key={i} className="border-b border-border/50 hover:bg-secondary/30">
                    <td className="py-2 px-2 font-mono text-xs">{e.endpoint}</td>
                    <td className={`py-2 px-2 font-medium ${getMethodColor(e.method)}`}>{e.method}</td>
                    <td className="py-2 px-2 text-right">{e.count.toLocaleString()}</td>
                    <td className="py-2 px-2 text-right">
                      <span className={e.avg_time > 500 ? 'text-red-400' : e.avg_time > 200 ? 'text-yellow-400' : 'text-green-400'}>
                        {Math.round(e.avg_time)}ms
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.endpointStats.length === 0 && (
              <div className="text-center text-muted-foreground py-8">
                APIログがまだありません。<br />
                <span className="text-xs">ミドルウェアでログを記録する設定が必要です</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
