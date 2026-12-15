// グローバルな投稿作成ロック
// ミラー投稿と通常投稿の両方で使用して、ID競合を防止
// Mutex方式でレースコンディションを完全に防止

interface LockEntry {
  promise: Promise<void>;
  resolve: () => void;
}

// 待機キュー
const lockQueue: LockEntry[] = [];
let isLocked = false;

/**
 * 投稿作成のグローバルロックを取得
 * このロックはミラー投稿と通常投稿の両方で共有される
 * @returns ロック解放関数
 */
export async function acquirePostCreationLock(): Promise<() => void> {
  // ロックが取得されている場合は待機キューに追加
  if (isLocked) {
    let resolveWait: () => void;
    const waitPromise = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    lockQueue.push({ promise: waitPromise, resolve: resolveWait! });
    await waitPromise;
  }
  
  // ロックを取得
  isLocked = true;
  
  // ロック解放関数を返す
  return () => {
    // 待機キューに次の処理があれば起動
    const next = lockQueue.shift();
    if (next) {
      // 次の処理を起動（ロックは維持したまま）
      next.resolve();
    } else {
      // 待機キューが空ならロックを解放
      isLocked = false;
    }
  };
}

// 任意のキー単位で処理を直列化するロック
// 同一キーの処理は到着順に実行され、返り値の解放関数で次へ進む
const keyedLockQueues = new Map<string, Promise<void>>();

/**
 * コイン報酬の正規ロックキー（人間UI経路・AI経路共通）。
 * 受取人単位で直列化する。種別ごとに分けると、1回の処理で複数種別を
 * 付与する経路（投稿+投票作成、いいね+節目ボーナス、フォロー双方）が
 * 片方だけしか守れず、経路間でキーも食い違うため、種別は含めない。
 * 注意: このロック保持中に reward* / grant を呼ぶと再入できず止まる。
 */
export function rewardLockKey(userId: number): string {
  return `reward:${userId}`;
}

export async function acquireKeyedLock(key: string): Promise<() => void> {
  const previous = keyedLockQueues.get(key) ?? Promise.resolve();
  let resolveNext!: () => void;
  const next = new Promise<void>((resolve) => {
    resolveNext = resolve;
  });
  keyedLockQueues.set(key, next);

  await previous;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    resolveNext();
    if (keyedLockQueues.get(key) === next) {
      keyedLockQueues.delete(key);
    }
  };
}
