import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { parseBoundedInt } from "@/lib/queryParams";
import { parseDbDate } from "@/lib/utils/date";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { invalidateUnreadCache } from "@/lib/models/notification";

// 通知一覧取得
export async function GET(request: NextRequest) {
  // JWTトークンから認証済みユーザーを取得
  const authUser = await verifyAccessToken(request);
  
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");
  
  if (!authUser) {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  }

  // 認証済みユーザーと一致するか確認
  if (!userId || parseInt(userId) !== authUser.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const db = await getDb();
    
    const grouped = searchParams.get("grouped") === "true";
    const page = parseBoundedInt(searchParams.get("page"), 1, 1, 100000);
    const limit = parseBoundedInt(searchParams.get("limit"), 50, 1, 100);
    const offset = (page - 1) * limit;
    
    const result = db.exec(`
      SELECT 
        n.*,
        u.username as actor_username,
        u.display_name as actor_display_name,
        u.avatar_url as actor_avatar_url,
        p.content as post_content,
        c.content as comment_content,
        c.user_id as comment_user_id
      FROM notifications n
      LEFT JOIN users u ON n.actor_id = u.id
      LEFT JOIN posts p ON n.post_id = p.id
      LEFT JOIN comments c ON n.comment_id = c.id
      WHERE n.user_id = ? AND u.id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM user_blocks b
          WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id)
             OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)
        )
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT ? OFFSET ?
    `, [parseInt(userId), limit, offset]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const notifications = result[0].values.map((row: unknown[]) => {
      const notification: Record<string, unknown> = {};
      columns.forEach((col: string, idx: number) => {
        notification[col] = row[idx];
      });
      return notification;
    });

    // 通知作成後に投稿が非公開化・削除された場合でも本文を残さない。
    // 通知一覧は投稿本文を JOIN で返すため、現在の可視性をここで再検査する。
    {
      const { getPostVisibilityForViewer, canViewUserContent } = await import("@/lib/privacy");
      const postVisibility = new Map<number, boolean>();
      for (const notification of notifications) {
        const postId = notification.post_id;
        if (postId !== null && postId !== undefined) {
          const pid = Number(postId);
          if (Number.isInteger(pid) && pid > 0) {
            if (!postVisibility.has(pid)) {
              const visibility = await getPostVisibilityForViewer(authUser.userId, pid);
              postVisibility.set(pid, visibility.visible);
            }
            if (!postVisibility.get(pid)) {
              notification.post_content = null;
              notification.comment_content = null;
            }
          }
        }
        const commentUserId = notification.comment_user_id;
        if (commentUserId !== null && commentUserId !== undefined) {
          const cuid = Number(commentUserId);
          if (Number.isInteger(cuid) && cuid > 0 && !(await canViewUserContent(authUser.userId, cuid))) {
            notification.comment_content = null;
          }
        }
      }
    }

    // グループ化が有効な場合、同じ投稿への同じタイプの通知をまとめる
    if (grouped) {
      const groupedNotifications: Record<string, unknown>[] = [];
      const groupMap = new Map<string, Record<string, unknown>>();

      for (const notif of notifications) {
        // フォロー通知はグループ化しない
        if (notif.type === "follow") {
          groupedNotifications.push(notif);
          continue;
        }

        const key = `${notif.type}-${notif.post_id || "null"}`;
        
        if (groupMap.has(key)) {
          const existing = groupMap.get(key)!;
          if (!existing.grouped_actors) {
            existing.grouped_actors = [{
              id: existing.actor_id,
              username: existing.actor_username,
              display_name: existing.actor_display_name,
              avatar_url: existing.actor_avatar_url,
            }];
            existing.grouped_count = 1;
          }
          // 同じアクターは追加しない
          const actors = existing.grouped_actors as Array<{ id: unknown; username: unknown; display_name: unknown; avatar_url: unknown }>;
          if (!actors.some((a) => a.id === notif.actor_id)) {
            actors.push({
              id: notif.actor_id,
              username: notif.actor_username,
              display_name: notif.actor_display_name,
              avatar_url: notif.actor_avatar_url,
            });
            existing.grouped_count = (existing.grouped_count as number) + 1;
          }
          // 最新の日時を保持
          if (parseDbDate(notif.created_at as string).getTime() > parseDbDate(existing.created_at as string).getTime()) {
            existing.created_at = notif.created_at;
          }
          // 未読があれば未読に
          if (notif.is_read === 0) {
            existing.is_read = 0;
          }
        } else {
          groupMap.set(key, { ...notif });
          groupedNotifications.push(groupMap.get(key)!);
        }
      }

      return NextResponse.json(groupedNotifications);
    }

    return NextResponse.json(notifications);
  } catch (error) {
    console.error("Failed to fetch notifications:", error);
    return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
  }
}

// 通知を既読にする
export async function PATCH(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { notificationId } = await readJsonSafe(request);

    const db = await getDb();

    if (notificationId) {
      // notificationIdの検証
      if (typeof notificationId !== "number" || notificationId <= 0) {
        return NextResponse.json({ error: "Invalid notification ID" }, { status: 400 });
      }
      
      // 特定の通知を既読に（自分の通知のみ更新可能 - WHERE句でuser_idを検証）
      const result = db.exec(
        "SELECT id FROM notifications WHERE id = ? AND user_id = ?",
        [notificationId, authUser.userId]
      );
      
      if (result.length === 0 || result[0].values.length === 0) {
        return NextResponse.json({ error: "Notification not found" }, { status: 404 });
      }
      
      db.run("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", [notificationId, authUser.userId]);
    } else {
      // 全ての通知を既読に（自分の通知のみ）
      db.run("UPDATE notifications SET is_read = 1 WHERE user_id = ?", [authUser.userId]);
    }

    // 既読化したので未読数キャッシュを破棄する（15秒TTLのバッジ残り防止）
    invalidateUnreadCache(authUser.userId);

    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to mark notifications as read:", error);
    return NextResponse.json({ error: "Failed to update notifications" }, { status: 500 });
  }
}
