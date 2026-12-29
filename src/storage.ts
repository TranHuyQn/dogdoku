import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSpecialLevel } from './game/puzzle';

export interface LevelRecord {
  stars: number;
  timeSec: number;
  score: number;
  bones: number;
}

/** Kho lượt công cụ (đợt 2 mục 5 + 7): gợi ý/chỉ chỗ dùng chung `hints`. */
export type ToolKind = 'hint' | 'mouse' | 'heal';

export interface ToolInventory {
  mouse: number;
  heal: number;
}

/** Trần kho lượt: quà ngày/streak/quảng cáo không tích vô hạn. */
export const TOOL_CAPS: Record<ToolKind, number> = { hint: 20, mouse: 9, heal: 9 };

/** Một ngày daily đã chơi (đợt 3 mục 10): lịch sử thắng/thua gần đây. */
export interface DailyRecord {
  result: 'won' | 'lost';
  size: number;
  score: number;
  timeSec: number;
}

export interface Progress {
  unlockedLevel: number;
  completed: Record<string, LevelRecord>;
  /** Lượt gợi ý logic + chỉ chỗ dùng chung. */
  hints: number;
  /** Lượt chuột kiểm tra / hồi tim (đợt 2 mục 7). */
  tools: ToolInventory;
  daily: {
    lastCompletedKey: string | null;
    streak: number;
    bestStreak: number;
    completedKeys: string[];
    /** Lịch sử daily theo ngày yyyy-mm-dd (đợt 3 mục 10). */
    history: Record<string, DailyRecord>;
    /**
     * Đóng băng streak (đợt 3 mục 10): 1 lần/tháng, tự động dùng khi lỡ đúng
     * 1 ngày. `usedMonthKey` là tháng (yyyy-mm) của ngày được đóng băng.
     */
    freeze: { usedMonthKey: string | null; frozenKeys: string[] };
  };
  /** Chuỗi thắng liên tiếp (đợt 3 mục 14): màn mới/daily/bàn đặc biệt. */
  winStreak: { current: number; best: number };
  /** Độ khó động minh bạch (đợt 3 mục 9). */
  dynamic: {
    /** Thua liên tiếp ở màn biên (frontier); >= 2 thì màn kế được giảm nhẹ. */
    consecutiveLosses: number;
    /** Ngày mở app gần nhất (yyyy-mm-dd) để phát hiện quay lại sau >= 3 ngày. */
    lastActiveKey: string | null;
    /** Bàn khởi động dễ hơn đang chờ dùng ở màn biên. */
    warmupPending: boolean;
    warmupDays: number;
  };
  /** Bàn Xương Vàng đặc biệt đã bỏ qua (không chặn campaign, mục 9). */
  special: { skipped: Record<string, boolean> };
  /** Bộ sưu tập tranh chó theo mảnh (đợt 3 mục 14): 9 tranh × 4 mảnh. */
  collection: { pieces: number; eventPieceMonthKey: string | null };
  stats: {
    played: number;
    won: number;
    totalTimeSec: number;
    bonesCollected: number;
    bestScore: number;
  };
  settings: {
    /** Legacy toggle âm thanh chung (trước đợt 2); giữ để migration. */
    sound: boolean;
    /** Nhạc nền riêng (đợt 2 mục 4). */
    music: boolean;
    /** Hiệu ứng riêng (đợt 2 mục 4). */
    sfx: boolean;
    haptics: boolean;
    autoX: boolean;
  };
  monetization: {
    premium: boolean;
    removeAds: boolean;
    /** Ngày gần nhất đã nhận quà công cụ Premium (yyyy-mm-dd). */
    premiumGiftKey: string | null;
  };
}

export const DEFAULT_PROGRESS: Progress = {
  unlockedLevel: 1,
  completed: {},
  hints: 5,
  // Người chơi cũ (chưa có trường tools) nhận sẵn 2 + 2 lượt khi migration.
  tools: { mouse: 2, heal: 2 },
  daily: {
    lastCompletedKey: null,
    streak: 0,
    bestStreak: 0,
    completedKeys: [],
    history: {},
    freeze: { usedMonthKey: null, frozenKeys: [] },
  },
  winStreak: { current: 0, best: 0 },
  dynamic: {
    consecutiveLosses: 0,
    lastActiveKey: null,
    warmupPending: false,
    warmupDays: 0,
  },
  special: { skipped: {} },
  collection: { pieces: 0, eventPieceMonthKey: null },
  stats: { played: 0, won: 0, totalTimeSec: 0, bonesCollected: 0, bestScore: 0 },
  // Tự X mặc định TẮT (đợt 1): người chơi học gạch X thủ công/vuốt trước,
  // tiện ích mở khóa ở màn AUTO_X_UNLOCK_LEVEL. Dữ liệu cũ giữ nguyên:
  // loadProgress vẫn đọc settings.autoX đã lưu, App chỉ áp dụng khi đã mở khóa.
  settings: { sound: true, music: true, sfx: true, haptics: true, autoX: false },
  monetization: { premium: false, removeAds: false, premiumGiftKey: null },
};

const KEY = 'dogdoku.progress.v1';

export async function loadProgress(): Promise<Progress> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return structuredCloneSafe(DEFAULT_PROGRESS);
    const parsed = JSON.parse(raw) as Partial<Progress>;
    const settings = { ...DEFAULT_PROGRESS.settings, ...(parsed.settings ?? {}) };
    // Migration toggle âm thanh cũ (đợt 2 mục 4): dữ liệu trước đợt 2 chỉ có
    // `sound` — nhạc và hiệu ứng thừa hưởng đúng trạng thái cũ đó.
    if (parsed.settings && parsed.settings.music === undefined) {
      settings.music = settings.sound;
    }
    if (parsed.settings && parsed.settings.sfx === undefined) {
      settings.sfx = settings.sound;
    }
    const daily = {
      ...structuredCloneSafe(DEFAULT_PROGRESS.daily),
      ...(parsed.daily ?? {}),
      history: { ...(parsed.daily?.history ?? {}) },
      freeze: {
        ...DEFAULT_PROGRESS.daily.freeze,
        ...(parsed.daily?.freeze ?? {}),
        frozenKeys: [...(parsed.daily?.freeze?.frozenKeys ?? [])],
      },
    };
    // Migration bộ sưu tập (đợt 3 mục 14): người chơi cũ nhận mảnh tương ứng
    // thành tích đã có — mỗi daily đã thắng và mỗi bàn đặc biệt đã qua 1 mảnh.
    let collection = {
      ...DEFAULT_PROGRESS.collection,
      ...(parsed.collection ?? {}),
    };
    if (parsed.collection === undefined) {
      const specialWon = Object.keys(parsed.completed ?? {}).filter((k) =>
        isSpecialLevel(Number(k)),
      ).length;
      collection = {
        pieces: Math.min(36, daily.completedKeys.length + specialWon),
        eventPieceMonthKey: null,
      };
    }
    return {
      ...structuredCloneSafe(DEFAULT_PROGRESS),
      ...parsed,
      tools: { ...DEFAULT_PROGRESS.tools, ...(parsed.tools ?? {}) },
      daily,
      winStreak: { ...DEFAULT_PROGRESS.winStreak, ...(parsed.winStreak ?? {}) },
      dynamic: { ...DEFAULT_PROGRESS.dynamic, ...(parsed.dynamic ?? {}) },
      special: {
        skipped: { ...(parsed.special?.skipped ?? {}) },
      },
      collection,
      stats: { ...DEFAULT_PROGRESS.stats, ...(parsed.stats ?? {}) },
      settings,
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

/** Cộng lượt công cụ vào kho, tôn trọng trần. Trả về số lượt thật đã cộng. */
export function grantTool(p: Progress, kind: ToolKind, amount: number): number {
  if (kind === 'hint') {
    const before = p.hints;
    p.hints = Math.min(TOOL_CAPS.hint, p.hints + amount);
    return p.hints - before;
  }
  const before = p.tools[kind];
  p.tools[kind] = Math.min(TOOL_CAPS[kind], p.tools[kind] + amount);
  return p.tools[kind] - before;
}

/** Trừ 1 lượt công cụ; false nếu kho đã hết. */
export function consumeTool(p: Progress, kind: ToolKind): boolean {
  if (kind === 'hint') {
    if (p.hints <= 0) return false;
    p.hints -= 1;
    return true;
  }
  if (p.tools[kind] <= 0) return false;
  p.tools[kind] -= 1;
  return true;
}

/**
 * Quà streak daily (mục 7: kho lượt kiếm qua streak). Ngày 4: +2 gợi ý
 * +1 chuột; ngày 7 và mỗi 7 ngày sau: +5 gợi ý +1 chuột +1 hồi tim.
 */
export function streakGift(streak: number): Partial<Record<ToolKind, number>> {
  if (streak === 4) return { hint: 2, mouse: 1 };
  if (streak >= 7 && streak % 7 === 0) return { hint: 5, mouse: 1, heal: 1 };
  return {};
}

/**
 * Quà công cụ hằng ngày của Premium (đợt 2 mục 12): +1 gợi ý, +1 chuột,
 * +1 hồi tim mỗi ngày mở app, có trần kho. Trả về quà đã cấp (rỗng nếu
 * hôm nay đã nhận hoặc không phải Premium). Sửa trực tiếp trên bản sao
 * progress được truyền vào.
 */
export function claimPremiumDailyGift(
  p: Progress,
  todayKey: string,
): Partial<Record<ToolKind, number>> {
  if (!p.monetization.premium) return {};
  if (p.monetization.premiumGiftKey === todayKey) return {};
  p.monetization.premiumGiftKey = todayKey;
  const granted: Partial<Record<ToolKind, number>> = {};
  (['hint', 'mouse', 'heal'] as ToolKind[]).forEach((kind) => {
    const n = grantTool(p, kind, 1);
    if (n > 0) granted[kind] = n;
  });
  return granted;
}

/** Mốc mở khóa tiện ích "Tự đánh dấu X" (đợt 1, mục 6). */
export const AUTO_X_UNLOCK_LEVEL = 15;

/** Mốc mở khóa công cụ (đợt 2, mục 7). */
export const DRAFT_UNLOCK_LEVEL = 11;
export const MOUSE_UNLOCK_LEVEL = 21;
export const HEAL_UNLOCK_LEVEL = 31;

function reachedLevel(
  p: Pick<Progress, 'unlockedLevel' | 'completed'>,
  level: number,
): boolean {
  return p.unlockedLevel >= level || p.completed[String(level - 1)] !== undefined;
}

/**
 * Đã mở khóa Tự X chưa: tới màn 15 (unlockedLevel >= 15) hoặc đã qua màn 14.
 * Người chơi cũ đã qua mốc này được tính là đã mở, tiến trình không mất.
 */
export function isAutoXUnlocked(p: Pick<Progress, 'unlockedLevel' | 'completed'>): boolean {
  return reachedLevel(p, AUTO_X_UNLOCK_LEVEL);
}

/** Công cụ mốc: người cũ đã qua mốc tính là đã mở (mục 7). */
export function isDraftUnlocked(p: Pick<Progress, 'unlockedLevel' | 'completed'>): boolean {
  return reachedLevel(p, DRAFT_UNLOCK_LEVEL);
}
export function isMouseUnlocked(p: Pick<Progress, 'unlockedLevel' | 'completed'>): boolean {
  return reachedLevel(p, MOUSE_UNLOCK_LEVEL);
}
export function isHealUnlocked(p: Pick<Progress, 'unlockedLevel' | 'completed'>): boolean {
  return reachedLevel(p, HEAL_UNLOCK_LEVEL);
}
