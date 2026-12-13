"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, Check, X, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/components/common/Toast";
import { authHeaders } from "@/lib/apiAuth";

interface FollowRequest {
  id: number;
  requester_id: number;
  created_at: string;
  user: {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    bio: string | null;
  };
}

export default function FollowRequestsPage() {
  const router = useRouter();
  const { success, error: showError } = useToast();
  const [requests, setRequests] = useState<FollowRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingIds, setProcessingIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      router.push("/i/flow/login");
      return;
    }
    try {
      const res = await fetch(`/api/users/${userId}/follow-requests`);
      if (res.ok) {
        setRequests(await res.json());
      }
    } catch (e) {
      console.error("Failed to fetch requests:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (requesterId: number, action: "approve" | "reject") => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    setProcessingIds((prev) => new Set(prev).add(requesterId));

    try {
      const res = await fetch(`/api/users/${userId}/follow-requests`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ requesterId, action }),
      });

      if (res.ok) {
        setRequests((prev) => prev.filter((r) => r.requester_id !== requesterId));
        success(action === "approve" ? "リクエストを承認しました" : "リクエストを拒否しました");
      } else {
        showError("処理に失敗しました");
      }
    } catch {
      showError("処理に失敗しました");
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(requesterId);
        return next;
      });
    }
  };

  return (
    <div className="flex-1 border-r border-border max-w-[550px]">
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
          <h2 className="text-xl font-bold">フォローリクエスト</h2>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : requests.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          <p className="text-lg font-bold mb-2">フォローリクエストはありません</p>
          <p className="text-sm">
            アカウントを非公開にすると、フォローリクエストがここに表示されます。
          </p>
        </div>
      ) : (
        <div>
          {requests.map((request) => (
            <div
              key={request.id}
              className="flex items-start gap-3 px-4 py-3 border-b border-border hover:bg-secondary/50 transition-colors"
            >
              <Link href={`/${request.user.username}`}>
                <img
                  src={request.user.avatar_url || "/default-avatar.png"}
                  alt={request.user.display_name}
                  className="h-10 w-10 rounded-full object-cover"
                />
              </Link>
              <div className="flex-1 min-w-0">
                <Link href={`/${request.user.username}`} className="hover:underline">
                  <span className="font-bold">{request.user.display_name}</span>
                </Link>
                <p className="text-muted-foreground text-sm">@{request.user.username}</p>
                {request.user.bio && (
                  <p className="text-sm mt-1 line-clamp-2">{request.user.bio}</p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleAction(request.requester_id, "approve")}
                  disabled={processingIds.has(request.requester_id)}
                  className="p-2 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  aria-label="承認"
                >
                  {processingIds.has(request.requester_id) ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Check className="h-5 w-5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(request.requester_id, "reject")}
                  disabled={processingIds.has(request.requester_id)}
                  className="p-2 rounded-full border border-border hover:bg-secondary/50 disabled:opacity-50"
                  aria-label="拒否"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
