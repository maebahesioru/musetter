"use client";

import { useEffect, useState } from "react";

import { useI18n } from "@/lib/context/I18nContext";

type AiTokenRow = {
  id: number;
  label: string | null;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
};
type ViewTokenRow = { id: number; created_at: string; last_used_at: string | null };
type AuditEvent = {
  id: number;
  action: string;
  created_at: string;
  ip_address: string | null;
  user_agent: string | null;
  details: { revoked_count?: number; via?: string } | null;
};
type AuditResponse = {
  ai_tokens: AiTokenRow[];
  view_token: ViewTokenRow | null;
  events: AuditEvent[];
};

const ACTIONS = new Set([
  "ai_token_issue",
  "ai_token_self_rotate",
  "ai_token_emergency_revoke",
  "ai_view_token_issue",
  "ai_view_token_revoke",
]);

export default function TokenActivity() {
  const { t } = useI18n();
  const [data, setData] = useState<AuditResponse | null>(null),
    [state, setState] = useState<"loading" | "ready" | "login" | "failed">("loading");
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/ai/token/audit", { credentials: "same-origin" });
        if (res.status === 401) return setState("login");
        if (!res.ok) return setState("failed");
        setData((await res.json()) as AuditResponse);
        setState("ready");
      } catch {
        setState("failed");
      }
    })();
  }, []);
  const when = (v: string | null, empty: string) => (v ? v + " UTC" : empty),
    field = (label: string, value: string) => (
      <p className="text-sm">
        <span className="text-muted-foreground">{label}: </span>
        {value}
      </p>
    );
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6">
      <h1 className="text-xl font-bold">{t("nav.tokenActivity")}</h1>
      {state === "loading" && <p className="mt-4 text-sm text-muted-foreground">…</p>}
      {state === "login" && (
        <p className="mt-4 text-sm text-muted-foreground">{t("tokenActivity.loginRequired")}</p>
      )}
      {state === "failed" && (
        <p className="mt-4 text-sm text-muted-foreground">{t("tokenActivity.loadFailed")}</p>
      )}
      {state === "ready" && data && (
        <>
          <section className="mt-6">
            <h2 className="font-bold">{t("tokenActivity.aiToken")}</h2>
            {data.ai_tokens.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">{t("tokenActivity.none")}</p>
            )}
            {data.ai_tokens.map((token) => (
              <div key={token.id} className="mt-2 rounded-lg border border-border p-3">
                <p className="text-sm font-bold">
                  #{token.id}
                  {token.label ? "（" + token.label + "）" : ""} — {t("tokenActivity.active")}
                </p>
                {field(t("tokenActivity.issuedAt"), when(token.created_at, ""))}
                {field(
                  t("tokenActivity.lastUsedAt"),
                  when(token.last_used_at, t("tokenActivity.neverUsed")),
                )}
                {field(
                  t("tokenActivity.expiresAt"),
                  token.expires_at ? token.expires_at + " UTC" : t("tokenActivity.noExpiry"),
                )}
              </div>
            ))}
          </section>
          <section className="mt-6">
            <h2 className="font-bold">{t("tokenActivity.viewToken")}</h2>
            {data.view_token ? (
              <div className="mt-2 rounded-lg border border-border p-3">
                <p className="text-sm font-bold">
                  #{data.view_token.id} — {t("tokenActivity.active")}
                </p>
                {field(t("tokenActivity.issuedAt"), when(data.view_token.created_at, ""))}
                {field(
                  t("tokenActivity.lastUsedAt"),
                  when(data.view_token.last_used_at, t("tokenActivity.neverUsed")),
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{t("tokenActivity.none")}</p>
            )}
          </section>
          <section className="mt-6">
            <h2 className="font-bold">{t("tokenActivity.history")}</h2>
            {data.events.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">{t("tokenActivity.noHistory")}</p>
            )}
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
              {data.events.map((e) => (
                <li key={e.id} className="p-3">
                  <p className="text-sm font-bold">
                    {ACTIONS.has(e.action)
                      ? t(
                          ("tokenActivity.action." +
                            e.action) as "tokenActivity.action.ai_token_issue",
                        )
                      : e.action}
                  </p>
                  <p className="text-xs text-muted-foreground">{e.created_at} UTC</p>
                  {e.details?.revoked_count != null && (
                    <p className="text-xs text-muted-foreground">
                      revoked: {e.details.revoked_count}
                    </p>
                  )}
                  {e.details?.via && (
                    <p className="text-xs text-muted-foreground">via: {e.details.via}</p>
                  )}
                  {e.ip_address && (
                    <p className="text-xs text-muted-foreground">IP: {e.ip_address}</p>
                  )}
                  {e.user_agent && (
                    <p className="break-all text-xs text-muted-foreground">{e.user_agent}</p>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted-foreground">{t("tokenActivity.utcNote")}</p>
          </section>
        </>
      )}
    </main>
  );
}
