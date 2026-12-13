import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import fs from "fs";
import path from "path";
import { requireAdmin } from "@/lib/middleware/adminAuth";

export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const startTime = Date.now();
    const checks: any = {};

    // データベース接続チェック
    try {
      const dbStart = Date.now();
      const db = await getDb();
      const result = db.exec("SELECT 1");
      checks.database = {
        status: result ? 'healthy' : 'unhealthy',
        responseTime: Date.now() - dbStart,
        message: result ? 'Database connection OK' : 'Database query failed'
      };
    } catch (error: any) {
      checks.database = { status: 'unhealthy', responseTime: 0, message: error.message };
    }

    // データベースサイズ
    try {
      const dbPath = path.join(process.cwd(), 'data', 'app.db');
      if (fs.existsSync(dbPath)) {
        const stats = fs.statSync(dbPath);
        checks.databaseSize = {
          bytes: stats.size,
          formatted: formatBytes(stats.size),
          lastModified: stats.mtime.toISOString()
        };
      }
    } catch { checks.databaseSize = { bytes: 0, formatted: 'Unknown' }; }

    // ディスク使用量（実行時アップロード data/uploads ＋ 旧 public/uploads）
    try {
      const dataUploadsPath = path.join(process.cwd(), 'data', 'uploads');
      const legacyUploadsPath = path.join(process.cwd(), 'public', 'uploads');
      const size = getDirSize(dataUploadsPath) + getDirSize(legacyUploadsPath);
      checks.uploadsSize = { bytes: size, formatted: formatBytes(size) };
    } catch { checks.uploadsSize = { bytes: 0, formatted: 'Unknown' }; }

    // メモリ使用量
    const memUsage = process.memoryUsage();
    checks.memory = {
      heapUsed: formatBytes(memUsage.heapUsed),
      heapTotal: formatBytes(memUsage.heapTotal),
      rss: formatBytes(memUsage.rss),
      external: formatBytes(memUsage.external),
      heapUsedPercent: ((memUsage.heapUsed / memUsage.heapTotal) * 100).toFixed(1)
    };

    // Node.js情報
    checks.runtime = {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      uptime: formatUptime(process.uptime()),
      pid: process.pid
    };

    // 環境変数チェック（設定されているかどうかのみ）
    checks.envVars = {
      ADMIN_DASHBOARD_ID: !!process.env.ADMIN_DASHBOARD_ID,
      ADMIN_DASHBOARD_PASSWORD: !!process.env.ADMIN_DASHBOARD_PASSWORD,
      JWT_SECRET: !!process.env.JWT_SECRET,
      ENCRYPTION_KEY: !!process.env.ENCRYPTION_KEY,
    };

    // データベーステーブル統計
    try {
      const db = await getDb();
      const tables = db.exec(`
        SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'
      `);
      
      const tableStats: any[] = [];
      if (tables[0]) {
        for (const row of tables[0].values) {
          const tableName = row[0] as string;
          try {
            const countResult = db.exec(`SELECT COUNT(*) FROM "${tableName}"`);
            const count = countResult[0]?.values[0]?.[0] || 0;
            tableStats.push({ name: tableName, rowCount: count });
          } catch { tableStats.push({ name: tableName, rowCount: 'Error' }); }
        }
      }
      checks.tables = tableStats.sort((a, b) => (b.rowCount || 0) - (a.rowCount || 0));
    } catch { checks.tables = []; }

    // 全体のステータス判定
    const overallStatus = checks.database?.status === 'healthy' ? 'healthy' : 'unhealthy';

    return NextResponse.json({
      status: overallStatus,
      timestamp: new Date().toISOString(),
      responseTime: Date.now() - startTime,
      checks
    });
  } catch (error) {
    console.error("Health check error:", error);
    return NextResponse.json({ status: 'unhealthy', error: "Health check failed" }, { status: 500 });
  }
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${secs}s`);
  return parts.join(' ');
}

function getDirSize(dirPath: string): number {
  let size = 0;
  try {
    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      const filePath = path.join(dirPath, file);
      const stat = fs.statSync(filePath);
      if (stat.isDirectory()) {
        size += getDirSize(filePath);
      } else {
        size += stat.size;
      }
    }
  } catch { /* ignore */ }
  return size;
}
