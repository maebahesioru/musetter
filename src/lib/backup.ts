import fs from 'fs';
import path from 'path';

// 復元予約: 実行中の sql.js インメモリDBはファイルコピーでは差し替えられないため、
// 復元は次回起動時に getDb() が DBファイルを読んだ直後に適用する予約として扱う。
// プロセス再起動で消えないよう、マーカーを data/backups/.pending-restore に永続化する。
const PENDING_RESTORE_MARKER = path.join(process.cwd(), 'data', 'backups', '.pending-restore');

export function getPendingRestoreFileName(): string | null {
  try {
    const v = fs.readFileSync(PENDING_RESTORE_MARKER, 'utf8').trim();
    return /^[A-Za-z0-9._-]+$/.test(v) && v.endsWith('.db') ? v : null;
  } catch {
    return null;
  }
}

export function clearPendingRestore(): void {
  try { fs.unlinkSync(PENDING_RESTORE_MARKER); } catch {}
}

function writePendingRestore(fileName: string): void {
  fs.mkdirSync(path.join(process.cwd(), 'data', 'backups'), { recursive: true });
  fs.writeFileSync(PENDING_RESTORE_MARKER, fileName);
}


const DATA_DIR = path.join(process.cwd(), 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_FILE = path.join(DATA_DIR, 'app.db');
const MAX_BACKUPS = 10; // 保持するバックアップの最大数

// バックアップディレクトリを作成
function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

// タイムスタンプ付きのバックアップファイル名を生成
function getBackupFileName(): string {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `app_${timestamp}.db`;
}

// 古いバックアップを削除（MAX_BACKUPSを超えた分）
function cleanOldBackups() {
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith('app_') && f.endsWith('.db'))
    .map(f => ({
      name: f,
      path: path.join(BACKUP_DIR, f),
      time: fs.statSync(path.join(BACKUP_DIR, f)).mtime.getTime()
    }))
    .sort((a, b) => b.time - a.time); // 新しい順

  // MAX_BACKUPSを超えた古いファイルを削除
  if (files.length > MAX_BACKUPS) {
    const toDelete = files.slice(MAX_BACKUPS);
    for (const file of toDelete) {
      fs.unlinkSync(file.path);
      console.log(`[Backup] Deleted old backup: ${file.name}`);
    }
  }
}

// バックアップを作成
export function createBackup(): { success: boolean; fileName?: string; error?: string } {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return { success: false, error: 'Database file not found' };
    }

    ensureBackupDir();
    
    const backupFileName = getBackupFileName();
    const backupPath = path.join(BACKUP_DIR, backupFileName);
    
    fs.copyFileSync(DB_FILE, backupPath);
    console.log(`[Backup] Created: ${backupFileName}`);
    
    cleanOldBackups();
    
    return { success: true, fileName: backupFileName };
  } catch (error) {
    console.error('[Backup] Error:', error);
    return { success: false, error: String(error) };
  }
}

// バックアップ一覧を取得
export function listBackups(): { name: string; date: Date; size: number }[] {
  try {
    ensureBackupDir();
    
    return fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('app_') && f.endsWith('.db'))
      .map(f => {
        const filePath = path.join(BACKUP_DIR, f);
        const stats = fs.statSync(filePath);
        return {
          name: f,
          date: stats.mtime,
          size: stats.size
        };
      })
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  } catch {
    return [];
  }
}

// バックアップから復元
export function restoreBackup(fileName: string): { success: boolean; error?: string; scheduled?: boolean } {
  try {
    // パストラバーサル防止: ファイル名のみ許可し、BACKUP_DIR 配下に限定する
    const safeName = path.basename(fileName);
    if (safeName !== fileName || !/^[A-Za-z0-9._-]+$/.test(safeName) || !safeName.endsWith('.db')) {
      return { success: false, error: 'Invalid backup file name' };
    }
    const backupPath = path.join(BACKUP_DIR, safeName);
    if (!path.resolve(backupPath).startsWith(path.resolve(BACKUP_DIR) + path.sep)) {
      return { success: false, error: 'Invalid backup file name' };
    }
    
    if (!fs.existsSync(backupPath)) {
      return { success: false, error: 'Backup file not found' };
    }

    // 実行中プロセスのインメモリDBはファイルコピーでは差し替わらず、次の saveDb で
    // 復元結果が上書きされてしまう。ここでは即時コピーせず復元を予約し、
    // 次回起動時（getDb のファイル読込直後）に適用する。
    writePendingRestore(safeName);
    console.log('[Backup] Restore scheduled for next restart: ' + safeName);
    return { success: true, scheduled: true };
    
    // 復元前に現在のDBをバックアップ
    if (fs.existsSync(DB_FILE)) {
      const preRestoreBackup = `pre_restore_${getBackupFileName()}`;
      fs.copyFileSync(DB_FILE, path.join(BACKUP_DIR, preRestoreBackup));
      console.log(`[Backup] Pre-restore backup: ${preRestoreBackup}`);
    }
    
    fs.copyFileSync(backupPath, DB_FILE);
    console.log(`[Backup] Restored from: ${fileName}`);
    
    return { success: true };
  } catch (error) {
    console.error('[Backup] Restore error:', error);
    return { success: false, error: String(error) };
  }
}

// 自動バックアップのインターバル（ミリ秒）
let backupInterval: NodeJS.Timeout | null = null;

// 自動バックアップを開始（デフォルト: 1時間ごと）

// 自動バックアップを停止
