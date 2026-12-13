"use client";

import { useState, useEffect } from "react";
import { useToast } from "@/components/common/Toast";
import { ReportsTab } from "../components";
import { useAdmin } from "../context";

interface Report {
  id: number;
  reporter_id: number;
  reporter_username: string;
  reported_user_id: number | null;
  reported_username: string | null;
  reported_post_id: number | null;
  reported_post_content: string | null;
  reason: string;
  description: string | null;
  status: string;
  created_at: string;
}

export default function ReportsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchReports = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/reports", {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) setReports(await res.json());
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) fetchReports(); }, [isReady]);

  const handleReportAction = async (reportId: number, action: "resolve" | "dismiss") => {
    const token = getAdminToken();
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Admin-Token": token },
        body: JSON.stringify({ action })
      });
      if (res.ok) {
        setReports((prev) => prev.map((r) => r.id === reportId ? { ...r, status: action === "resolve" ? "resolved" : "dismissed" } : r));
        success(action === "resolve" ? "報告を解決しました" : "報告を却下しました");
      } else {
        showError("処理に失敗しました");
      }
    } catch { showError("処理に失敗しました"); }
  };

  return <ReportsTab reports={reports} loading={loading} onAction={handleReportAction} />;
}
