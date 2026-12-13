import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { sanitizeContent, isValidEmail } from '@/lib/sanitize';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  try {
    // レート制限（1時間に5回まで）
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`contact:${clientIp}`, { windowMs: 60 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "お問い合わせが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { email, category, subject, message } = await readJsonSafe(request);

    // 入力検証
    if (!email || !category || !subject || !message) {
      return NextResponse.json(
        { error: 'すべての項目を入力してください' },
        { status: 400 }
      );
    }

    // 型とメール形式の検証（長さ上限も isValidEmail 内で 254 文字に制限）
    if (typeof email !== 'string' || !isValidEmail(email)) {
      return NextResponse.json(
        { error: '有効なメールアドレスを入力してください' },
        { status: 400 }
      );
    }
    if (typeof subject !== 'string' || typeof message !== 'string') {
      return NextResponse.json(
        { error: '件名と本文は文字列で入力してください' },
        { status: 400 }
      );
    }

    // カテゴリの検証
    const validCategories = ['bug', 'feature', 'account', 'abuse', 'other'];
    if (!validCategories.includes(category)) {
      return NextResponse.json(
        { error: '無効なカテゴリです' },
        { status: 400 }
      );
    }

    // サニタイズ
    const sanitizedSubject = sanitizeContent(subject).slice(0, 200);
    const sanitizedMessage = sanitizeContent(message).slice(0, 2000);

    const db = await getDb();
    db.run(
      'INSERT INTO contacts (email, category, subject, message) VALUES (?, ?, ?, ?)',
      [email, category, sanitizedSubject, sanitizedMessage]
    );
    await saveDb();

    return NextResponse.json({
      success: true,
      message: 'お問い合わせを受け付けました。内容を確認の上、ご連絡いたします。',
    });
  } catch (error) {
    console.error('Contact form error:', error);
    return NextResponse.json(
      { error: 'お問い合わせの送信に失敗しました' },
      { status: 500 }
    );
  }
}
