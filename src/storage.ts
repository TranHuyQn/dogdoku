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
  settings: { sound: true, haptics: true, autoX: true },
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
