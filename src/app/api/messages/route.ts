import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from "@/lib/middleware/auth";
import { isBlockedBetween } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";
import { acquireKeyedLock } from "@/lib/locks";
import { isValidDisplayName } from "@/lib/sanitize";

// 会話一覧取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    // 認証済みユーザーと一致するか確認（数値以外の混入を拒否する）
    const userIdNum = parseStrictId(userId);
    if (userIdNum === null || userIdNum !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const db = await getDb();

    // ユーザーが参加している会話を取得
    const result = db.exec(`
      SELECT 
        c.id as conversation_id,
        c.updated_at,
        (
          SELECT m.content FROM messages m 
          WHERE m.conversation_id = c.id 
            AND m.sender_id NOT IN (
              SELECT blocked_user_id FROM user_blocks WHERE user_id = ?
              UNION
              SELECT user_id FROM user_blocks WHERE blocked_user_id = ?
            )
          ORDER BY m.created_at DESC, m.id DESC LIMIT 1
        ) as last_message,
        (
          SELECT m.created_at FROM messages m 
          WHERE m.conversation_id = c.id 
            AND m.sender_id NOT IN (
              SELECT blocked_user_id FROM user_blocks WHERE user_id = ?
              UNION
              SELECT user_id FROM user_blocks WHERE blocked_user_id = ?
            )
          ORDER BY m.created_at DESC, m.id DESC LIMIT 1
        ) as last_message_at,
        (
          SELECT COUNT(*) FROM messages m 
          WHERE m.conversation_id = c.id AND m.sender_id != ?
            AND m.id > COALESCE(cp.last_read_message_id, 0)
            AND m.sender_id NOT IN (
              SELECT blocked_user_id FROM user_blocks WHERE user_id = ?
              UNION
              SELECT user_id FROM user_blocks WHERE blocked_user_id = ?
            )
        ) as unread_count,
        c.is_group,
        c.group_name
      FROM conversations c
      JOIN conversation_participants cp ON c.id = cp.conversation_id
      WHERE cp.user_id = ?
      ORDER BY c.updated_at DESC
    `, [userIdNum, userIdNum, userIdNum, userIdNum, userIdNum, userIdNum, userIdNum, userIdNum]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const conversations = [];
    for (const row of result[0].values) {
      const conversationId = row[0] as number;
      
      // 相手のユーザー情報を取得
      const participantResult = db.exec(`
        SELECT u.id, u.username, u.display_name, u.avatar_url
        FROM conversation_participants cp
        JOIN users u ON cp.user_id = u.id
        WHERE cp.conversation_id = ? AND cp.user_id != ?
      `, [conversationId, userIdNum]);

      const participants = participantResult.length > 0
        ? participantResult[0].values.map(p => ({
            id: p[0],
            username: p[1],
            display_name: p[2],
            avatar_url: p[3],
          }))
        : [];

      // 1対1の相手とブロック関係にある会話は、プレビューごと一覧から除外する
      if (Number(row[5]) !== 1 && participants.length === 1 && (await isBlockedBetween(userIdNum, Number(participants[0].id)))) {
        continue;
      }

      conversations.push({
        id: conversationId,
        updated_at: row[1],
        last_message: row[2],
        last_message_at: row[3],
        unread_count: row[4],
        is_group: Number(row[5]) === 1,
        group_name: (row[6] as string | null) || null,
        participants,
      });
    }

    return NextResponse.json(conversations);
  } catch (error) {
    console.error('Get conversations error:', error);
    return NextResponse.json({ error: 'Failed to get conversations' }, { status: 500 });
  }
}

// 新しい会話を作成
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const { checkRateLimit } = await import("@/lib/rateLimit");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限チェック（1分に10回まで）
    const rateLimit = checkRateLimit(`message:${authUser.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'メッセージの送信が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429 }
      );
    }

    const body = await readJsonSafe(request);
    const userId = body.userId;

    // 認証済みユーザーと一致するか確認
    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const participantId = body.participantId || body.targetUserId;
    const isGroup = body.isGroup || false;
    const groupName = body.groupName;
    const memberIds = body.memberIds || [];

    const db = await getDb();

    // グループDMの場合
    if (isGroup) {
      if (!Array.isArray(memberIds)) {
        return NextResponse.json({ error: 'memberIds は配列で指定してください' }, { status: 400 });
      }
      const uniqueMemberIds = Array.from(new Set(
        (memberIds as unknown[]).map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0 && v !== Number(userId))
      ));
      if (uniqueMemberIds.length < 1) {
        return NextResponse.json({ error: 'グループには自分以外のメンバーが1人以上必要です' }, { status: 400 });
      }
      const { groupDmLimit } = await import('@/lib/models/shop');
      const maxGroupMembers = groupDmLimit(db, Number(userId));
      if (uniqueMemberIds.length > maxGroupMembers) {
        return NextResponse.json({ error: `グループのメンバーは${maxGroupMembers}人までです` }, { status: 400 });
      }
      // 実在し、ブロック関係やDM受信設定に問題がないユーザーだけを参加させる
      const validMembers: number[] = [];
      const { isFollowingUser, isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
      for (const memberId of uniqueMemberIds) {
        const found = db.exec('SELECT username, dm_setting FROM users WHERE id = ?', [memberId]);
        if (found.length === 0 || found[0].values.length === 0) continue;
        if (await isSuspendedUser(memberId)) {
          return NextResponse.json({ error: "指定されたユーザーにはメッセージを送信できません" }, { status: 403 });
        }
        const memberName = String(found[0].values[0][0] ?? "");
        if (await isBlockedBetween(Number(userId), memberId)) {
          return NextResponse.json({ error: "@" + memberName + " とはブロック関係にあるためグループに追加できません" }, { status: 403 });
        }
        const dmSetting = (found[0].values[0][1] as string | null) || "everyone";
        if (dmSetting === "none") {
          return NextResponse.json({ error: "@" + memberName + " はメッセージを受け取らない設定です" }, { status: 403 });
        }
        if (dmSetting === "following" && !(await isFollowingUser(memberId, Number(userId)))) {
          return NextResponse.json({ error: "@" + memberName + " はフォロー中の相手からのみメッセージを受け取ります" }, { status: 403 });
        }
        validMembers.push(memberId);
      }
      // メンバー同士のブロック関係も検証（作成者が無関係な2人を同グループに入れない）
      for (let i = 0; i < validMembers.length; i++) {
        for (let j = i + 1; j < validMembers.length; j++) {
          if (await isBlockedBetween(validMembers[i], validMembers[j])) {
            return NextResponse.json({ error: 'ブロック関係にあるユーザー同士は同じグループに追加できません' }, { status: 403 });
          }
        }
      }
      if (validMembers.length === 0) {
        return NextResponse.json({ error: '指定されたユーザーが見つかりません' }, { status: 404 });
      }
      // 作成者を含めた合計人数の上限（通常50人、group_dm_plus 特典時は100人）
      if (validMembers.length > maxGroupMembers - 1) {
        return NextResponse.json({ error: `グループのメンバーは合計${maxGroupMembers}人までです` }, { status: 400 });
      }
      const trimmedGroupName = typeof groupName === 'string' ? groupName.trim() : '';
      if (trimmedGroupName && !isValidDisplayName(trimmedGroupName)) {
        return NextResponse.json({ error: 'グループ名に使用できない文字が含まれているか、50文字を超えています' }, { status: 400 });
      }
      const safeGroupName = trimmedGroupName || null;

      // 新しいグループ会話を作成
      db.run(
        'INSERT INTO conversations (is_group, group_name) VALUES (?, ?)',
        [1, safeGroupName]
      );
      const convResult = db.exec('SELECT last_insert_rowid()');
      const conversationId = convResult[0]?.values[0]?.[0] as number;

      // 作成者を追加
      db.run(
        'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)',
        [conversationId, userId]
      );

      // メンバーを追加
      for (const memberId of validMembers) {
        db.run(
          'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)',
          [conversationId, memberId]
        );
      }

      await saveDb();
      return NextResponse.json({ id: conversationId, conversationId });
    }

    // 1対1のDMの場合
    if (!userId || !participantId) {
      return NextResponse.json({ error: 'userId and participantId/targetUserId are required' }, { status: 400 });
    }

    const targetUserId = Number(participantId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return NextResponse.json({ error: '送信先のユーザーIDが不正です' }, { status: 400 });
    }
    if (targetUserId === Number(userId)) {
      return NextResponse.json({ error: '自分自身にメッセージは送信できません' }, { status: 400 });
    }
    // 実在しないユーザーとの会話を作らない
    {
      const targetFound = db.exec('SELECT id FROM users WHERE id = ?', [targetUserId]);
      if (targetFound.length === 0 || targetFound[0].values.length === 0) {
        return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
      }
    }

    // DM受信設定とブロック関係を尊重する（設定画面の「DMを送信できるユーザー」を実際に効かせる）
    {
      const { isFollowingUser, isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
      if (await isSuspendedUser(targetUserId)) {
        return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
      }
      if (await isBlockedBetween(userId, Number(participantId))) {
        return NextResponse.json({ error: 'ブロック関係にあるためメッセージを送信できません' }, { status: 403 });
      }
      const recSetting = db.exec('SELECT dm_setting FROM users WHERE id = ?', [Number(participantId)]);
      const dmSetting = (recSetting.length > 0 && recSetting[0].values.length > 0
        ? (recSetting[0].values[0][0] as string | null)
        : null) || 'everyone';
      if (dmSetting === 'none' && Number(participantId) !== userId) {
        return NextResponse.json({ error: 'このユーザーはメッセージを受け取らない設定です' }, { status: 403 });
      }
      if (dmSetting === 'following' && !(await isFollowingUser(Number(participantId), userId))) {
        return NextResponse.json({ error: 'このユーザーはフォロー中の相手からのみメッセージを受け取ります' }, { status: 403 });
      }
    }
    // 同じ相手との1対1会話作成を直列化する（検索とINSERTの間のTOCTOU対策）
    const dmKey = `dm:${Math.min(Number(userId), targetUserId)}:${Math.max(Number(userId), targetUserId)}`;
    const releaseDmLock = await acquireKeyedLock(dmKey);
    try {
      // 既存の1対1会話があるか確認（グループではない）
      const existingResult = db.exec(`
        SELECT cp1.conversation_id
        FROM conversation_participants cp1
        JOIN conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id
        JOIN conversations c ON cp1.conversation_id = c.id
        WHERE cp1.user_id = ? AND cp2.user_id = ?
        AND (c.is_group = 0 OR c.is_group IS NULL)
        AND (SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = cp1.conversation_id) = 2
      `, [userId, participantId]);

      if (existingResult.length > 0 && existingResult[0].values.length > 0) {
        return NextResponse.json({ conversationId: existingResult[0].values[0][0] });
      }

      // 新しい会話を作成
      db.run('INSERT INTO conversations (is_group) VALUES (0)');
      const convResult = db.exec('SELECT last_insert_rowid()');
      const conversationId = convResult[0]?.values[0]?.[0] as number;

      // 参加者を追加
      db.run('INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [conversationId, userId]);
      db.run('INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [conversationId, targetUserId]);

      await saveDb();

      return NextResponse.json({ id: conversationId, conversationId });
    } finally {
      releaseDmLock();
    }
  } catch (error) {
    console.error('Create conversation error:', error);
    return NextResponse.json({ error: 'Failed to create conversation' }, { status: 500 });
  }
}
