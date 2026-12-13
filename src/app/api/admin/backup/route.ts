import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { createBackup, listBackups, restoreBackup } from '@/lib/backup';
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { logAdminActivity } from "@/lib/adminActivityLog";

// バックアップ一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const backups = listBackups();
    return NextResponse.json({ backups });
  } catch (error) {
    console.error('List backups error:', error);
    return NextResponse.json({ error: 'Failed to list backups' }, { status: 500 });
  }
}

// バックアップ作成
export async function POST(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const result = createBackup();
    if (result.success) {
      await logAdminActivity("BACKUP_CREATE", "backup", undefined, result.fileName);
      return NextResponse.json({ success: true, fileName: result.fileName });
    }
    return NextResponse.json({ error: result.error }, { status: 500 });
  } catch (error) {
    console.error('Create backup error:', error);
    return NextResponse.json({ error: 'Failed to create backup' }, { status: 500 });
  }
}

// バックアップから復元
export async function PUT(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const { fileName } = await readJsonSafe(request);
    
    if (!fileName || typeof fileName !== 'string') {
      return NextResponse.json({ error: 'fileName is required' }, { status: 400 });
    }
    
    const result = restoreBackup(fileName);
    if (result.success) {
      await logAdminActivity("BACKUP_RESTORE", "backup", undefined, fileName);
      if (result.scheduled) {
        return NextResponse.json({ success: true, scheduled: true, requiresRestart: true, message: "Restore scheduled. Restart the server to apply: " + fileName });
      }
      return NextResponse.json({ success: true, message: `Restored from ${fileName}` });
    }
    const clientError = result.error === 'Invalid backup file name' || result.error === 'Backup file not found';
    return NextResponse.json({ error: result.error }, { status: clientError ? 400 : 500 });
  } catch (error) {
    console.error('Restore backup error:', error);
    return NextResponse.json({ error: 'Failed to restore backup' }, { status: 500 });
  }
}
