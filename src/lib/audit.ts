import { attempt, run, saveDb } from "./db";

interface Audit {
  userId?: number | null | undefined;
  targetUserId?: number;
  ipAddress?: string;
  userAgent?: string | null;
  details?: string;
}

export const logAudit = (action: string, o: Audit = {}) =>
  attempt("Failed to write audit log:", () => {
    run(
      "INSERT INTO audit_logs (action, user_id, target_user_id, ip_address, user_agent, details) VALUES (?, ?, ?, ?, ?, ?)",
      action,
      o.userId ?? null,
      o.targetUserId ?? null,
      o.ipAddress ?? null,
      o.userAgent ?? null,
      o.details ?? null,
    );
    saveDb();
  });
