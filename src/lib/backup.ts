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

// 自動バックアップのインターバル（ミリ秒）
let backupInterval: NodeJS.Timeout | null = null;

// 自動バックアップを開始（デフォルト: 1時間ごと）

// 自動バックアップを停止
