import { getDb, saveDb } from "./db";

export type AuditAction =
  | "USER_LOGIN"
  | "USER_LOGIN_FAILED"
  | "USER_LOGOUT"
  | "USER_LOGOUT_ALL"
  | "USER_SIGNUP"
  | "USER_EMAIL_VERIFIED"
  | "USER_PROFILE_UPDATE"
  | "PASSWORD_CHANGE"
  | "SENSITIVE_DATA_ACCESS"
  | "EMAIL_DECRYPTED"
  | "ADMIN_ACTION"
  | "2FA_SETUP_STARTED"
  | "2FA_ENABLED"
  | "2FA_DISABLED"
  | "RECOVERY_FAILED"
  | "RECOVERY_REQUESTED"
  | "RECOVERY_COMPLETED"
  | "HUMAN_POST_DELETE";

export interface AuditLogEntry {
  id: number;
  action: AuditAction;
  user_id: number | null;
  target_user_id: number | null;
  ip_address: string | null;
  user_agent: string | null;
  details: string | null;
  created_at: string;
}

// 監査ログを記録
export async function logAudit(
  action: AuditAction,
  options: {
    userId?: number | null;
    targetUserId?: number | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    details?: string | null;
  } = {}
): Promise<void> {
  try {
    const db = await getDb();

    db.run(
      `INSERT INTO audit_logs (action, user_id, target_user_id, ip_address, user_agent, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        action,
        options.userId ?? null,
        options.targetUserId ?? null,
        options.ipAddress ?? null,
        options.userAgent ?? null,
        options.details ?? null,
      ]
    );

    await saveDb();
  } catch (error) {
    // 監査ログの失敗でアプリケーションを止めない
    console.error("Failed to write audit log:", error);
  }
}

// 監査ログを取得（管理者用）

// 不審なアクティビティを検出
