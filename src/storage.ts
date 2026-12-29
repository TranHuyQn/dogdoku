import AsyncStorage from '@react-native-async-storage/async-storage';

export interface LevelRecord {
  stars: number;
  timeSec: number;
  score: number;
  bones: number;
}

export interface Progress {
  unlockedLevel: number;
  completed: Record<string, LevelRecord>;
  hints: number;
  daily: {
    lastCompletedKey: string | null;
    streak: number;
    bestStreak: number;
    completedKeys: string[];
  };
  stats: {
    played: number;
    won: number;
    totalTimeSec: number;
    bonesCollected: number;
    bestScore: number;
  };
  settings: { sound: boolean; haptics: boolean; autoX: boolean };
  monetization: { premium: boolean; removeAds: boolean };
}

export const DEFAULT_PROGRESS: Progress = {
  unlockedLevel: 1,
  completed: {},
  hints: 5,
  daily: { lastCompletedKey: null, streak: 0, bestStreak: 0, completedKeys: [] },
  stats: { played: 0, won: 0, totalTimeSec: 0, bonesCollected: 0, bestScore: 0 },
  // Tự X mặc định TẮT (đợt 1): người chơi học gạch X thủ công/vuốt trước,
  // tiện ích mở khóa ở màn AUTO_X_UNLOCK_LEVEL. Dữ liệu cũ giữ nguyên:
  // loadProgress vẫn đọc settings.autoX đã lưu, App chỉ áp dụng khi đã mở khóa.
  settings: { sound: true, haptics: true, autoX: false },
  monetization: { premium: false, removeAds: false },
};

const KEY = 'dogdoku.progress.v1';

export async function loadProgress(): Promise<Progress> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return structuredCloneSafe(DEFAULT_PROGRESS);
    const parsed = JSON.parse(raw) as Partial<Progress>;
    return {
      ...structuredCloneSafe(DEFAULT_PROGRESS),
      ...parsed,
      daily: { ...DEFAULT_PROGRESS.daily, ...(parsed.daily ?? {}) },
      stats: { ...DEFAULT_PROGRESS.stats, ...(parsed.stats ?? {}) },
      settings: { ...DEFAULT_PROGRESS.settings, ...(parsed.settings ?? {}) },
      monetization: { ...DEFAULT_PROGRESS.monetization, ...(parsed.monetization ?? {}) },
    };
  } catch {
    return structuredCloneSafe(DEFAULT_PROGRESS);
  }
}

export async function saveProgress(p: Progress): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Offline-first: a failed write must never break gameplay.
  }
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Streak milestone gifts (light-touch retention, per phase-1 lessons). */
export function streakGift(streak: number): number {
  if (streak === 4) return 2; // +2 hints on day 4
  if (streak === 7) return 5; // +5 hints on day 7
  if (streak > 7 && streak % 7 === 0) return 5;
  return 0;
}

/** Mốc mở khóa tiện ích "Tự đánh dấu X" (đợt 1, mục 6). */
export const AUTO_X_UNLOCK_LEVEL = 15;

/**
 * Đã mở khóa Tự X chưa: tới màn 15 (unlockedLevel >= 15) hoặc đã qua màn 14.
 * Người chơi cũ đã qua mốc này được tính là đã mở, tiến trình không mất.
 */
export function isAutoXUnlocked(p: Pick<Progress, 'unlockedLevel' | 'completed'>): boolean {
  return (
    p.unlockedLevel >= AUTO_X_UNLOCK_LEVEL ||
    p.completed[String(AUTO_X_UNLOCK_LEVEL - 1)] !== undefined
  );
}
