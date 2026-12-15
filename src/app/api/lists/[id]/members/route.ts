import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getViewerId, getBlockRelatedUserIds, canViewUserContent } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";
import { checkRateLimit } from "@/lib/rateLimit";
import { acquireKeyedLock } from "@/lib/locks";
import { listMemberLimit } from "@/lib/models/shop";

// リストメンバー一覧取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    // 閲覧者はトークンから判定する（?userId= を信じると他人が成りすませる）
    const viewerId = await getViewerId(request);

    const db = await getDb();

    // リストの公開設定を確認
    const listResult = db.exec(
      "SELECT user_id, is_private FROM lists WHERE id = ?",
      [listId]
    );

    if (listResult.length === 0 || listResult[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    const listOwnerId = listResult[0].values[0][0] as number;
    const isPrivate = listResult[0].values[0][1] as number;

    // プライベートリストの場合、所有者のみアクセス可能
    if (isPrivate && viewerId !== listOwnerId) {
      return NextResponse.json({ error: "This list is private" }, { status: 403 });
    }

    // 所有者のコンテンツが見えない場合（ブロック/停止/鍵アカ非フォロワー）はリスト自体を伏せる。自分のリストは例外
    if (viewerId !== Number(listOwnerId) && !(await canViewUserContent(viewerId, Number(listOwnerId)))) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    // 公開リストでも、非公開アカウントのメンバーシップとプロフィールは
    // フォロワー以外に見せない。ブロック相手も一覧から除外する。
    // リスト所有者は追加・削除の管理のため全メンバーを見られる。
    const conditions: string[] = ["lm.list_id = ?"];
    const sqlParams: number[] = [listId];
    if (viewerId !== listOwnerId) {
      conditions.push(`(COALESCE(u.is_private, 0) = 0 OR u.id = ? OR EXISTS (
        SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id
      ))`);
      sqlParams.push(viewerId ?? 0, viewerId ?? 0);
      if (viewerId) {
        const blockedUserIds = await getBlockRelatedUserIds(viewerId);
        if (blockedUserIds.length > 0) {
          conditions.push(`u.id NOT IN (${blockedUserIds.map(() => "?").join(",")})`);
          sqlParams.push(...blockedUserIds);
        }
      }
    }

    const result = db.exec(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio
      FROM list_members lm
      JOIN users u ON lm.user_id = u.id
      WHERE ${conditions.join(" AND ")}
      ORDER BY lm.created_at DESC
    `, sqlParams);

    if (result.length === 0) return NextResponse.json([]);

    const columns = result[0].columns;
    const members = result[0].values.map(row => {
      const member: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        member[col] = row[idx];
      });
      return member;
    });

    return NextResponse.json(members);
  } catch (error) {
    console.error('Get list members error:', error);
    return NextResponse.json({ error: 'Failed to get members' }, { status: 500 });
  }
}

// メンバー追加
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { memberId } = await readJsonSafe(request);

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    if (typeof memberId !== 'number' || !Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: 'memberId が不正です' }, { status: 400 });
    }

    // レート制限チェック（1分に60回まで）
    const rateLimit = checkRateLimit(`list-member:${userId}`, { windowMs: 60 * 1000, maxRequests: 60 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'リストへの追加が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429, headers: { 'Retry-After': String(Math.max(1, rateLimit.retryAfter ?? 60)) } }
      );
    }

    const db = await getDb();

    // 実在するユーザーだけを追加する（存在しないIDを入れるとメンバー一覧が空になる）
    const memberExists = db.exec('SELECT id FROM users WHERE id = ?', [memberId]);
    if (memberExists.length === 0 || memberExists[0].values.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }

    // オーナー確認
    const ownerCheck = db.exec('SELECT user_id FROM lists WHERE id = ?', [listId]);
    if (ownerCheck.length === 0 || ownerCheck[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // 重複確認・件数上限・追加を同一キーで直列化する
    const releaseLock = await acquireKeyedLock(`list-member:${listId}`);
    try {
      // 既に追加されているか確認
      const existCheck = db.exec(
        'SELECT id FROM list_members WHERE list_id = ? AND user_id = ?',
        [listId, memberId]
      );
      if (existCheck.length > 0 && existCheck[0].values.length > 0) {
        return NextResponse.json({ error: 'Already a member' }, { status: 400 });
      }

      const countResult = db.exec('SELECT COUNT(*) FROM list_members WHERE list_id = ?', [listId]);
      const memberCount = Number(countResult[0]?.values[0]?.[0] ?? 0);
      const maxMembers = listMemberLimit(db, Number(userId));
      if (memberCount >= maxMembers) {
        return NextResponse.json(
          { error: `リストのメンバーは${maxMembers}人までです` },
          { status: 400 }
        );
      }

      db.run(
        'INSERT INTO list_members (list_id, user_id) VALUES (?, ?)',
        [listId, memberId]
      );
      await saveDb();

      return NextResponse.json({ success: true });
    } finally {
      releaseLock();
    }
  } catch (error) {
    console.error('Add member error:', error);
    return NextResponse.json({ error: 'Failed to add member' }, { status: 500 });
  }
}

// メンバー削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { memberId } = await readJsonSafe(request);

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    if (typeof memberId !== 'number' || !Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: 'memberId が不正です' }, { status: 400 });
    }

    const db = await getDb();

    // オーナー確認
    const ownerCheck = db.exec('SELECT user_id FROM lists WHERE id = ?', [listId]);
    if (ownerCheck.length === 0 || ownerCheck[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    db.run(
      'DELETE FROM list_members WHERE list_id = ? AND user_id = ?',
      [listId, memberId]
    );
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Remove member error:', error);
    return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 });
  }
}
