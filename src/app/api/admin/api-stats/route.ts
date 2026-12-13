import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";

// APIアクセスログテーブルを作成（存在しない場合）
async function ensureApiLogsTable(db: any) {
  db.run(`
    CREATE TABLE IF NOT EXISTS api_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL,
      status_code INTEGER,
      response_time INTEGER,
      user_id INTEGER,
      ip_address TEXT,
      user_agent TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  db.run("CREATE INDEX IF NOT EXISTS idx_api_logs_endpoint ON api_logs(endpoint)");
  db.run("CREATE INDEX IF NOT EXISTS idx_api_logs_created ON api_logs(created_at)");
}

export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const db = await getDb();
    await ensureApiLogsTable(db);

    const { searchParams } = new URL(request.url);
    // SQL に埋め込むため整数に丸める（文字列のまま渡すと注入になる）
    const period = String(Math.min(Math.max(parseInt(searchParams.get('period') || '24', 10) || 24, 1), 720)); // hours

    // エンドポイント別アクセス数
    const endpointStats = db.exec(`
      SELECT endpoint, method, COUNT(*) as count, AVG(response_time) as avg_time
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY endpoint, method
      ORDER BY count DESC
      LIMIT 20
    `);

    // 時間別アクセス推移
    const hourlyTrend = db.exec(`
      SELECT strftime('%Y-%m-%d %H:00', created_at) as hour, COUNT(*) as count
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY hour
      ORDER BY hour ASC
    `);

    // ステータスコード分布
    const statusDistribution = db.exec(`
      SELECT status_code, COUNT(*) as count
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY status_code
      ORDER BY count DESC
    `);

    // エラー率
    const totalRequests = Number(db.exec(`
      SELECT COUNT(*) FROM api_logs WHERE created_at > datetime('now', '-${period} hours')
    `)[0]?.values[0]?.[0] || 0);
    
    const errorRequests = Number(db.exec(`
      SELECT COUNT(*) FROM api_logs WHERE created_at > datetime('now', '-${period} hours') AND status_code >= 400
    `)[0]?.values[0]?.[0] || 0);

    // 平均レスポンスタイム
    const avgResponseTime = Number(db.exec(`
      SELECT AVG(response_time) FROM api_logs WHERE created_at > datetime('now', '-${period} hours')
    `)[0]?.values[0]?.[0] || 0);

    // 遅いエンドポイント
    const slowEndpoints = db.exec(`
      SELECT endpoint, method, AVG(response_time) as avg_time, COUNT(*) as count
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY endpoint, method
      HAVING avg_time > 500
      ORDER BY avg_time DESC
      LIMIT 10
    `);

    const formatResult = (result: any, columns: string[]) => {
      if (!result[0]) return [];
      return result[0].values.map((row: any) => {
        const obj: any = {};
        columns.forEach((col, i) => obj[col] = row[i]);
        return obj;
      });
    };

    return NextResponse.json({
      endpointStats: formatResult(endpointStats, ['endpoint', 'method', 'count', 'avg_time']),
      hourlyTrend: formatResult(hourlyTrend, ['hour', 'count']),
      statusDistribution: formatResult(statusDistribution, ['status_code', 'count']),
      summary: {
        totalRequests,
        errorRequests,
        errorRate: totalRequests > 0 ? ((errorRequests / totalRequests) * 100).toFixed(2) : 0,
        avgResponseTime: Math.round(avgResponseTime),
      },
      slowEndpoints: formatResult(slowEndpoints, ['endpoint', 'method', 'avg_time', 'count']),
    });
  } catch (error) {
    console.error("API stats error:", error);
    return NextResponse.json({ error: "Failed to fetch API stats" }, { status: 500 });
  }
}

// api_logs の永続化は DB 全体の書き出しなので間引く
const API_LOG_SAVE_INTERVAL_MS = 5 * 60 * 1000;
let lastApiLogSave = 0;

// APIログを記録するためのPOSTエンドポイント
export async function POST(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const db = await getDb();
    await ensureApiLogsTable(db);

    const body = await readJsonSafe(request);
    const endpoint = typeof body.endpoint === "string" && body.endpoint.trim() !== "" ? body.endpoint.trim().slice(0, 500) : null;
    if (!endpoint) {
      return NextResponse.json({ error: "endpoint が必要です" }, { status: 400 });
    }
    const method = typeof body.method === "string" && body.method.trim() !== "" ? body.method.trim().toUpperCase().slice(0, 10) : "GET";
    const rawStatus = Number(body.status_code);
    const status_code = Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599 ? rawStatus : 200;
    const rawTime = Number(body.response_time);
    const response_time = Number.isFinite(rawTime) && rawTime >= 0 ? Math.min(rawTime, 600000) : 0;
    const rawUserId = Number(body.user_id);
    const user_id = Number.isInteger(rawUserId) && rawUserId > 0 ? rawUserId : null;
    const ip_address = typeof body.ip_address === "string" ? body.ip_address.slice(0, 64) : null;
    const user_agent = typeof body.user_agent === "string" ? body.user_agent.slice(0, 500) : null;

    db.run(`
      INSERT INTO api_logs (endpoint, method, status_code, response_time, user_id, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [endpoint, method, status_code, response_time, user_id, ip_address, user_agent]);

    // api_logs は毎リクエスト追記されるため、都度 saveDb すると DB 全体を毎回書き出すことになる。
    // 再起動でログが消えない程度に5分間隔でまとめて永続化する。
    const nowMs = Date.now();
    if (nowMs - lastApiLogSave >= API_LOG_SAVE_INTERVAL_MS) {
      lastApiLogSave = nowMs;
      await saveDb();
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("API log error:", error);
    return NextResponse.json({ error: "Failed to log API request" }, { status: 500 });
  }
}
