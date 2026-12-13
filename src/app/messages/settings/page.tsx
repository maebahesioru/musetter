"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { authHeaders } from "@/lib/apiAuth";

export default function MessageSettingsPage() {
  const router = useRouter();
  const { success, error: showError } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState({
    allowDmFrom: "everyone" as "everyone" | "following" | "none",
    showReadReceipts: true,
    filterLowQuality: true,
  });

  useEffect(() => {
    const fetchSettings = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        router.push("/i/flow/login");
        return;
      }

      try {
        const res = await fetch(`/api/users/${userId}`);
        if (res.ok) {
          const user = await res.json();
          setSettings({
            allowDmFrom: user.dm_setting || "everyone",
            showReadReceipts: user.show_read_receipts !== 0,
            filterLowQuality: user.filter_low_quality !== 0,
          });
        }
      } catch (e) {
        console.error("Failed to fetch settings:", e);
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, [router]);

  const handleSave = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    setSaving(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          dm_setting: settings.allowDmFrom,
          show_read_receipts: settings.showReadReceipts ? 1 : 0,
          filter_low_quality: settings.filterLowQuality ? 1 : 0,
        }),
      });

      if (res.ok) {
        success("設定を保存しました");
      } else {
        showError("設定の保存に失敗しました");
      }
    } catch {
      showError("設定の保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[600px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-6 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">ダイレクトメッセージ</h2>
        </div>
      </div>

      <div className="p-4 space-y-6">
        {/* DMを受け取る相手 */}
        <div className="space-y-3">
          <h3 className="font-bold">メッセージリクエストを許可するユーザー</h3>
          <p className="text-sm text-muted-foreground">
            フォローしていないユーザーからのメッセージリクエストを受け取るかどうかを選択します。
          </p>
          <div className="space-y-2">
            {[
              { value: "everyone", label: "全員", desc: "すべてのユーザーからメッセージを受け取ります" },
              { value: "following", label: "フォロー中のユーザーのみ", desc: "フォローしているユーザーからのみ受け取ります" },
              { value: "none", label: "誰からも受け取らない", desc: "ダイレクトメッセージを無効にします" },
            ].map((option) => (
              <label
                key={option.value}
                className="flex items-start gap-3 p-3 rounded-lg hover:bg-secondary/50 cursor-pointer"
              >
                <input
                  type="radio"
                  name="allowDmFrom"
                  value={option.value}
                  checked={settings.allowDmFrom === option.value}
                  onChange={(e) =>
                    setSettings({ ...settings, allowDmFrom: e.target.value as typeof settings.allowDmFrom })
                  }
                  className="mt-1"
                />
                <div>
                  <span className="font-medium">{option.label}</span>
                  <p className="text-sm text-muted-foreground">{option.desc}</p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* 既読通知 */}
        <div className="flex items-center justify-between py-3 border-t border-border">
          <div>
            <p className="font-medium">既読通知を表示</p>
            <p className="text-sm text-muted-foreground">
              メッセージを読んだことを相手に知らせます。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettings({ ...settings, showReadReceipts: !settings.showReadReceipts })}
            className={`relative w-12 h-6 rounded-full transition-colors ${
              settings.showReadReceipts ? "bg-primary" : "bg-muted"
            }`}
            aria-label="既読通知を切り替え"
          >
            <span
              className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                settings.showReadReceipts ? "left-7" : "left-1"
              }`}
            />
          </button>
        </div>

        {/* 低品質メッセージフィルター */}
        <div className="flex items-center justify-between py-3 border-t border-border">
          <div>
            <p className="font-medium">低品質メッセージをフィルター</p>
            <p className="text-sm text-muted-foreground">
              スパムの可能性があるメッセージを非表示にします。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettings({ ...settings, filterLowQuality: !settings.filterLowQuality })}
            className={`relative w-12 h-6 rounded-full transition-colors ${
              settings.filterLowQuality ? "bg-primary" : "bg-muted"
            }`}
            aria-label="フィルターを切り替え"
          >
            <span
              className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                settings.filterLowQuality ? "left-7" : "left-1"
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="w-full py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? "保存中..." : "設定を保存"}
        </button>
      </div>
    </div>
  );
}
