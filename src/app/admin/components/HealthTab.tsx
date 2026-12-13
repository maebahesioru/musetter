"use client";

import { useState, useEffect } from "react";
import { Loader2, Server, Database, HardDrive, Cpu, CheckCircle, XCircle, RefreshCw, Clock, Table } from "lucide-react";

interface HealthData {
  status: string;
  timestamp: string;
  responseTime: number;
  checks: {
    database: { status: string; responseTime: number; message: string };
    databaseSize: { bytes: number; formatted: string; lastModified?: string };
    uploadsSize: { bytes: number; formatted: string };
    memory: { heapUsed: string; heapTotal: string; rss: string; external: string; heapUsedPercent: string };
    runtime: { nodeVersion: string; platform: string; arch: string; uptime: string; pid: number };
    envVars: Record<string, boolean>;
    tables: { name: string; rowCount: number | string }[];
  };
}

export function HealthTab() {
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const getAdminToken = () => localStorage.getItem('adminToken');

  const fetchHealth = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/health', {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) setData(await res.json());
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchHealth(); }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, [autoRefresh]);

  if (loading && !data) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!data) {
    return <div className="text-center py-12 text-muted-foreground">データを取得できませんでした</div>;
  }

  const StatusIcon = ({ status }: { status: string }) => (
    status === 'healthy' 
      ? <CheckCircle className="h-5 w-5 text-green-500" />
      : <XCircle className="h-5 w-5 text-red-500" />
  );

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Server className="h-5 w-5 text-green-400" />
          システムヘルス
        </h2>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded"
            />
            自動更新
          </label>
          <button onClick={fetchHealth} className="p-2 hover:bg-secondary rounded-lg" disabled={loading} title="更新">
            <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 全体ステータス */}
      <div className={`p-4 rounded-lg border ${data.status === 'healthy' ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
        <div className="flex items-center gap-3">
          <StatusIcon status={data.status} />
          <div>
            <div className="font-medium">{data.status === 'healthy' ? 'システム正常' : 'システム異常'}</div>
            <div className="text-sm text-muted-foreground">
              最終チェック: {new Date(data.timestamp).toLocaleString('ja-JP')} ({data.responseTime}ms)
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* データベース */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Database className="h-5 w-5 text-blue-400" />
            データベース
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">接続状態</span>
              <div className="flex items-center gap-2">
                <StatusIcon status={data.checks.database.status} />
                <span>{data.checks.database.status === 'healthy' ? '正常' : '異常'}</span>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">応答時間</span>
              <span>{data.checks.database.responseTime}ms</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">DBサイズ</span>
              <span>{data.checks.databaseSize.formatted}</span>
            </div>
            {data.checks.databaseSize.lastModified && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">最終更新</span>
                <span className="text-sm">{new Date(data.checks.databaseSize.lastModified).toLocaleString('ja-JP')}</span>
              </div>
            )}
          </div>
        </div>

        {/* メモリ */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Cpu className="h-5 w-5 text-purple-400" />
            メモリ使用量
          </h3>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-muted-foreground">ヒープ使用率</span>
                <span>{data.checks.memory.heapUsedPercent}%</span>
              </div>
              <div className="h-2 bg-secondary rounded-full overflow-hidden">
                <div
                  className={`h-full ${parseFloat(data.checks.memory.heapUsedPercent) > 80 ? 'bg-red-500' : parseFloat(data.checks.memory.heapUsedPercent) > 60 ? 'bg-yellow-500' : 'bg-green-500'}`}
                  style={{ width: `${data.checks.memory.heapUsedPercent}%` }}
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">ヒープ使用</span>
              <span>{data.checks.memory.heapUsed}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">ヒープ合計</span>
              <span>{data.checks.memory.heapTotal}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">RSS</span>
              <span>{data.checks.memory.rss}</span>
            </div>
          </div>
        </div>

        {/* ランタイム */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-orange-400" />
            ランタイム情報
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Node.js</span>
              <span>{data.checks.runtime.nodeVersion}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">プラットフォーム</span>
              <span>{data.checks.runtime.platform} ({data.checks.runtime.arch})</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">稼働時間</span>
              <span>{data.checks.runtime.uptime}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">PID</span>
              <span>{data.checks.runtime.pid}</span>
            </div>
          </div>
        </div>

        {/* ストレージ */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-cyan-400" />
            ストレージ
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">データベース</span>
              <span>{data.checks.databaseSize.formatted}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">アップロード</span>
              <span>{data.checks.uploadsSize.formatted}</span>
            </div>
          </div>
        </div>

        {/* 環境変数 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4">環境変数チェック</h3>
          <div className="space-y-2">
            {Object.entries(data.checks.envVars).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between">
                <span className="text-sm font-mono">{key}</span>
                {value ? (
                  <CheckCircle className="h-4 w-4 text-green-500" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-500" />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* テーブル統計 */}
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Table className="h-5 w-5 text-yellow-400" />
            テーブル統計
          </h3>
          <div className="max-h-48 overflow-y-auto space-y-1">
            {data.checks.tables.map((table) => (
              <div key={table.name} className="flex items-center justify-between text-sm">
                <span className="font-mono">{table.name}</span>
                <span className="text-muted-foreground">{typeof table.rowCount === 'number' ? table.rowCount.toLocaleString() : table.rowCount} rows</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
