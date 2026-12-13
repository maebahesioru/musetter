import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { parseStrictId } from "@/lib/queryParams";
import { logAdminActivity } from "@/lib/adminActivityLog";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";

// 管理者トークン検証
// 管理者用: 広告一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    
    const db = await getDb();
    const result = db.exec(`
      SELECT ads.*, users.username, users.display_name
      FROM ads
      JOIN users ON ads.user_id = users.id
      ORDER BY ads.created_at DESC
      LIMIT 100
    `);
    
    if (result.length === 0) return NextResponse.json([]);
    
    const columns = result[0].columns;
    const ads = result[0].values.map((row: any) => {
      const ad: any = {};
      columns.forEach((col: string, idx: number) => {
        ad[col] = row[idx];
      });
      return ad;
    });
    
    return NextResponse.json(ads);
  } catch (error) {
    console.error('Error fetching ads:', error);
    return NextResponse.json({ error: 'Failed to fetch ads' }, { status: 500 });
  }
}

// 管理者用: 広告削除
export async function DELETE(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    
    const { searchParams } = new URL(request.url);
    const adId = searchParams.get('id');
    const deleteByContent = searchParams.get('content'); // 特定の内容を含む広告を一括削除
    
    const db = await getDb();
    
    // 全広告削除
    const deleteAll = searchParams.get('deleteAll') === 'true';
    if (deleteAll) {
      const allAdImages = db.exec("SELECT image_url FROM ads WHERE image_url IS NOT NULL AND image_url <> ''");
      const allAdImageUrls = allAdImages.length > 0 ? allAdImages[0].values.map((v: any) => String(v[0])) : [];
      const result = db.exec('SELECT COUNT(*) FROM ads');
      const count = result[0]?.values[0]?.[0] || 0;
      
      db.run('DELETE FROM ads');
      await saveDb();
      for (const url of allAdImageUrls) await deleteUploadIfUnused(db, url);
      await logAdminActivity("ADS_DELETE_ALL", "ads", undefined, `${count}件の広告を全削除`);

      return NextResponse.json({ success: true, deleted: count, message: `${count}件の広告を全削除しました` });
    }
    
    if (deleteByContent) {
      // 特定の内容を含む広告を一括削除
      const contentAdImages = db.exec("SELECT image_url FROM ads WHERE content LIKE ? AND image_url IS NOT NULL AND image_url <> ''", [`%${deleteByContent}%`]);
      const contentAdImageUrls = contentAdImages.length > 0 ? contentAdImages[0].values.map((v: any) => String(v[0])) : [];
      const result = db.exec('SELECT COUNT(*) FROM ads WHERE content LIKE ?', [`%${deleteByContent}%`]);
      const count = result[0]?.values[0]?.[0] || 0;
      
      db.run('DELETE FROM ads WHERE content LIKE ?', [`%${deleteByContent}%`]);
      await saveDb();
      for (const url of contentAdImageUrls) await deleteUploadIfUnused(db, url);
      await logAdminActivity("ADS_DELETE_BY_CONTENT", "ads", undefined, `content LIKE %${deleteByContent}% : ${count}件`);

      return NextResponse.json({ success: true, deleted: count, message: `${count}件の広告を削除しました` });
    }
    
    if (!adId) {
      return NextResponse.json({ error: '広告IDが必要です' }, { status: 400 });
    }

    const adIdNum = parseStrictId(adId);
    if (adIdNum === null) {
      return NextResponse.json({ error: '広告IDが不正です' }, { status: 400 });
    }

    // db.getRowsModified() は db.export()（saveDb）で 0 にリセットされるため、
    // 削除の成否は事前の存在確認で判定する。
    const exists = db.exec('SELECT id, image_url FROM ads WHERE id = ?', [adIdNum]);
    if (exists.length === 0 || exists[0].values.length === 0) {
      return NextResponse.json({ error: '指定された広告が見つかりません' }, { status: 404 });
    }

    const adImageUrl =
      exists[0].values[0][1] ? String(exists[0].values[0][1]) : null;

    db.run('DELETE FROM ads WHERE id = ?', [adIdNum]);
    await saveDb();
    if (adImageUrl) await deleteUploadIfUnused(db, adImageUrl);
    await logAdminActivity("ADS_DELETE", "ad", adIdNum, `広告 id=${adIdNum} を削除`);

    return NextResponse.json({ success: true, deleted: 1, message: '広告を削除しました' });
  } catch (error) {
    console.error('Error deleting ad:', error);
    return NextResponse.json({ error: 'Failed to delete ad' }, { status: 500 });
  }
}
