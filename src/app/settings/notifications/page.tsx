"use client";

import { useState, useEffect } from "react";
import { Heart, Repeat2, MessageCircle, UserPlus, AtSign, Loader2, Bell, BellOff, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { requestNotificationPermission } from "@/lib/notifications";
import { authHeaders } from "@/lib/apiAuth";
import { isDevicePushSubscribed } from "@/lib/pushClient";

interface NotificationSetting {
  id: string;
  icon: React.ElementType;
  title: string;
  description: string;
  enabled: boolean;
}

export default function NotificationSettingsPage() {
  const [settings, setSettings] = useState<NotificationSetting[]>([
    { id: "likes", icon: Heart, title: "いいね", description: "あなたのポストにいいねがついたとき", enabled: true },
    { id: "retweets", icon: Repeat2, title: "リポスト", description: "あなたのポストがリポストされたとき", enabled: true },
    { id: "replies", icon: MessageCircle, title: "返信", description: "あなたのポストに返信があったとき", enabled: true },
    { id: "follows", icon: UserPlus, title: "フォロー", description: "新しいフォロワーがいるとき", enabled: true },
    { id: "mentions", icon: AtSign, title: "メンション", description: "あなたがメンションされたとき", enabled: true },
  ]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);
  const [browserNotifSupported, setBrowserNotifSupported] = useState(false);
  const [browserNotifBusy, setBrowserNotifBusy] = useState(false);
  const [browserNotifError, setBrowserNotifError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setBrowserNotifSupported(true);
    if (Notification.permission !== "granted" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    (async () => {
      // 端末に購読が残っていても、サーバー側で別ユーザーの行になっていれば有効ではない
      const subscribed = await isDevicePushSubscribed();
      if (!cancelled && subscribed) setBrowserNotifEnabled(true);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const fetchSettings = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/notifications/settings?userId=${userId}`);
        if (res.ok) {
          const data = await res.json();
          setSettings((prev) =>
            prev.map((s) => ({ ...s, enabled: data[s.id] ?? true }))
          );
        }
      } catch (error) {
        console.error("Failed to fetch settings:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const enableBrowserNotifications = async () => {
    setBrowserNotifError(null);
    setBrowserNotifBusy(true);
    try {
      const granted = await requestNotificationPermission();
      if (!granted) {
        setBrowserNotifError("ブラウザの通知許可が必要です");
        return;
      }
      if (!("serviceWorker" in navigator)) {
        throw new Error("このブラウザは通知に対応していません");
      }

      const keyRes = await fetch("/api/notifications/push/vapid-public-key", { cache: "no-store" });
      const keyData = (await keyRes.json()) as { enabled?: boolean; publicKey?: string };
      if (!keyRes.ok || !keyData.enabled || !keyData.publicKey) {
        throw new Error("サーバーの通知設定が未構成です");
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const padding = "=".repeat((4 - (keyData.publicKey.length % 4)) % 4);
        const base64 = (keyData.publicKey + padding).replace(/-/g, "+").replace(/_/g, "/");
        const raw = window.atob(base64);
        const applicationServerKey = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) applicationServerKey[i] = raw.charCodeAt(i);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }

      const res = await fetch("/api/notifications/push/subscribe", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      if (!res.ok) throw new Error("通知の購読を保存できませんでした");
      setBrowserNotifEnabled(true);
    } catch (error) {
      console.error("Failed to enable browser notifications:", error);
      setBrowserNotifError(error instanceof Error ? error.message : "ブラウザ通知を有効にできませんでした");
    } finally {
      setBrowserNotifBusy(false);
    }
  };

  const disableBrowserNotifications = async () => {
    setBrowserNotifError(null);
    setBrowserNotifBusy(true);
    try {
      if (!("serviceWorker" in navigator)) return;
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/notifications/push/subscribe", {
          method: "DELETE",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setBrowserNotifEnabled(false);
    } catch (error) {
      console.error("Failed to disable browser notifications:", error);
      setBrowserNotifError("ブラウザ通知を無効にできませんでした");
    } finally {
      setBrowserNotifBusy(false);
    }
  };

  const toggleSetting = async (id: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    const newSettings = settings.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    );
    setSettings(newSettings);
    setSaving(true);

    try {
      const settingsObj = newSettings.reduce((acc, s) => {
        acc[s.id] = s.enabled;
        return acc;
      }, {} as Record<string, boolean>);

      await fetch("/api/notifications/settings", {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), settings: settingsObj }),
      });
    } catch (error) {
      console.error("Failed to save settings:", error);
      setSettings((prev) =>
        prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[550px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">通知</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          受け取る通知の種類を選択します。
        </p>
      </div>

      {browserNotifSupported && (
        <div className="flex items-center gap-4 px-4 py-4 border-b border-border">
          {browserNotifEnabled ? (
            <Bell className="h-5 w-5 text-primary flex-shrink-0" />
          ) : (
            <BellOff className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-medium">ブラウザ通知</p>
            <p className={browserNotifError ? "text-sm text-red-500" : "text-sm text-muted-foreground"}>
              {browserNotifError
                ? browserNotifError
                : browserNotifEnabled
                  ? "ブラウザ通知が有効です"
                  : "ブラウザ通知を有効にすると、新しい通知をリアルタイムで受け取れます"}
            </p>
          </div>
          <button
            type="button"
            onClick={browserNotifEnabled ? disableBrowserNotifications : enableBrowserNotifications}
            disabled={browserNotifBusy}
            className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-50"
          >
            {browserNotifBusy ? "処理中..." : browserNotifEnabled ? "無効にする" : "有効にする"}
          </button>
        </div>
      )}

      <div className="flex flex-col">
        {settings.map((setting) => (
          <div
            key={setting.id}
            className="flex items-center gap-4 px-4 py-4 border-b border-border"
          >
            <setting.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">{setting.title}</p>
              <p className="text-sm text-muted-foreground">{setting.description}</p>
            </div>
            <button
              type="button"
              onClick={() => toggleSetting(setting.id)}
              aria-pressed={setting.enabled}
              disabled={saving}
              aria-label={`${setting.title}の通知を${setting.enabled ? "オフ" : "オン"}にする`}
              className={`relative w-12 h-6 rounded-full transition-colors ${
                setting.enabled ? "bg-primary" : "bg-muted"
              } ${saving ? "opacity-50" : ""}`}
            >
              <span
                className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                  setting.enabled ? "left-7" : "left-1"
                }`}
              />
            </button>
          </div>
        ))}
      </div>

      <div className="p-4 text-sm text-muted-foreground">
        <p>設定は自動的に保存されます。</p>
      </div>
    </div>
  );
}
