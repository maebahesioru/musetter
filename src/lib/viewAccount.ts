import { useState } from "react";

import { authHeaders, json, send } from "./apiAuth";
import { dig } from "./json";

export type ViewAccount = { userId: string; username: string; displayName: string };
export type KeptViewAccount = ViewAccount & { avatarUrl: string | null; active: boolean };
const drop = (keys: string, store = "localStorage" as "localStorage" | "sessionStorage") => {
  try {
    for (const k of keys.split(" ")) window[store].removeItem(k);
  } catch {}
};
const account = (body: unknown): ViewAccount | undefined => {
  const [id, name, label] = ["userId", "username", "displayName"].map((k) => {
    const v = dig(body, "user", k);
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  });
  return id && name ? { userId: id, username: name, displayName: label || name } : undefined;
};
export const clearSavedAccounts = () => drop("savedAccounts");
const clearViewCaches = () =>
  drop(
    "user_avatar notif_count trends_cache recommended_users_cache wallet_cache",
    "sessionStorage",
  );
const clearLocalAccount = () => {
  drop("userId username displayName accessToken avatarUrl savedAccounts");
  drop("user_avatar notif_count", "sessionStorage");
};
export const clearClientCaches = async () => {
  try {
    await Promise.all((await caches.keys()).map((name) => caches.delete(name)));
  } catch {}
};
export const storeViewAccount = (a?: ViewAccount) => {
  if (a)
    try {
      Object.assign(localStorage, a);
      drop("accessToken savedAccounts");
    } catch {}
  return a;
};
const session = (init: RequestInit = { credentials: "same-origin" }) =>
  fetch("/api/ai/session", init);
export const reconcileViewAccount = async () => {
  clearSavedAccounts();
  try {
    const res = await session();
    if (res.status === 401) {
      if (!authHeaders().Authorization) clearLocalAccount();
      return null;
    }
    if (res.ok) return storeViewAccount(account(await res.json()));
  } catch {}
  return undefined;
};
export const fetchKeptViewAccounts = async (): Promise<KeptViewAccount[]> => {
  try {
    const { accounts } = await json<{ accounts: KeptViewAccount[] }>(await session());
    return accounts.map((a) => ({ ...a, displayName: a.displayName || a.username }));
  } catch {
    return [];
  }
};
export const switchViewAccount = async (userId: string) => {
  try {
    const res = await send("/api/ai/session", { userId: Number(userId) }, "PATCH");
    if (!res.ok) return;
    storeViewAccount(account(await res.json().catch(() => null)));
    clearViewCaches();
    window.location.reload();
  } catch {}
};
export const useViewLogin = (failed: string, done: () => void) => {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return {
    busy,
    error,
    login: async (token: string, user?: object) => {
      setBusy(true);
      setError("");
      try {
        const res = await send("/api/ai/session", { token }),
          data = await json<{ error?: string; user?: object }>(res).catch(() => null);
        if (!res.ok)
          return setError(data?.error || failed + "に失敗しました。今のログインはそのままです。");
        storeViewAccount(account({ user: data?.user ?? user }));
        clearViewCaches();
        done();
      } catch {
        setError("通信に失敗しました。今のログインはそのままです。");
      } finally {
        setBusy(false);
      }
    },
  };
};
export const handleLogout = async () => {
  let rest;
  try {
    rest = account(await (await session({ method: "DELETE" })).json().catch(() => null));
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: authHeaders(),
    });
  } catch {}
  if (storeViewAccount(rest)) clearViewCaches();
  else {
    clearLocalAccount();
    await clearClientCaches();
  }
  window.location.href = rest ? "/home" : "/";
};
